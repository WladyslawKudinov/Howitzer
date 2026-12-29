import { standIns } from "./timeline.ts";
import type { Item, LeftOut } from "./types.ts";

/** One tool or one paper, read from one file. */
export interface LibraryPage {
  /** The file name without .md. It is what the user writes after @. */
  name: string;
  kind: "tool" | "paper";
  /** Its place in the taxonomy, such as "6.6". */
  number: string | null;
  title: string;
  /** The first paragraph. */
  summary: string;
  variants: { number: string | null; title: string }[];
  /** The papers a tool rests on, by name. */
  papers: string[];
  /** False while the file has only a title, a summary and the names of its variants. Such a page cannot be called. */
  ready: boolean;
  /** Everything after the title. */
  text: string;
}

export interface Family {
  name: string;
  number: string | null;
  title: string;
  summary: string;
  tools: LibraryPage[];
  families: Family[];
}

export interface Library {
  families: Family[];
  papers: LibraryPage[];
  /** Files that could not be used, in words for the user. */
  problems: { file: string; reason: string }[];
}

export const EMPTY: Library = { families: [], papers: [], problems: [] };

const toolsOf = (family: Family): LibraryPage[] => [...family.tools, ...family.families.flatMap(toolsOf)];

/** Tools in the order of the tree, then papers. */
export const allPages = (library: Library): LibraryPage[] => [...library.families.flatMap(toolsOf), ...library.papers];

/** A tool, or one variant of it, as a vector: its number and title as the name, and what it does in one line. */
export function vectorFrom(page: LibraryPage, variant?: LibraryPage["variants"][number]): { name: string; levers: string } {
  const { number, title } = variant ?? page;
  return { name: [number ?? page.number, title].filter(Boolean).join(" "), levers: page.summary };
}

/** An @name on its own. Not part of an address, and not the beginning of a longer name. */
const CALL = /(?<![\w.+@-])@([a-z0-9]+(?:-[a-z0-9]+)*)(?![\w@-]|\.\w)/gi;

/** Every place where a text calls a page. */
export function calls(text: string, pages: LibraryPage[]): { page: LibraryPage; from: number; to: number }[] {
  if (!text.includes("@")) return [];
  const known = new Map(pages.filter((p) => p.ready).map((p) => [p.name, p]));
  return [...text.matchAll(CALL)].flatMap((m) => {
    const page = known.get(m[1]!.toLowerCase());
    return page ? [{ page, from: m.index, to: m.index + m[0].length }] : [];
  });
}

/** The pages a text calls, each once, in the order it names them. */
export const calledIn = (text: string, pages: LibraryPage[]): string[] => [...new Set(calls(text, pages).map((c) => c.page.name))];

/**
 * The call being typed where the cursor stands: its @, what was typed up to the cursor,
 * and where the name ends. The end runs past the cursor, so correcting a name already
 * typed replaces the whole of it and leaves no tail behind.
 */
export function typedCall(text: string, caret: number): { from: number; typed: string; to: number } | null {
  const typed = /(?<![\w.+@-])@([\w-]*)$/.exec(text.slice(0, caret));
  if (!typed) return null;
  const rest = /^[\w-]*/.exec(text.slice(caret))![0];
  return { from: typed.index, typed: typed[1]!.toLowerCase(), to: caret + rest.length };
}

/** What the user may mean by what they typed so far: names that begin like it, then other names and titles, then the rest. Papers last. */
export function suggest(library: Library, typed: string): LibraryPage[] {
  const about = new Map<LibraryPage, string>();
  const walk = (family: Family, above: string) => {
    const here = `${above} ${family.title}`;
    for (const tool of family.tools) about.set(tool, here);
    for (const inner of family.families) walk(inner, here);
  };
  for (const family of library.families) walk(family, "");
  const rank = (page: LibraryPage): number => {
    const has = (text: string) => text.toLowerCase().includes(typed);
    if (page.name.startsWith(typed)) return 0;
    if (has(page.name) || has(page.title)) return 1;
    // In a sentence, one or two letters match nearly everything, and the middle of a word means nothing.
    const sentence = ` ${about.get(page) ?? ""} ${page.summary}`.toLowerCase();
    return typed.length > 2 && sentence.includes(` ${typed}`) ? 2 : 3;
  };
  return allPages(library)
    .filter((p) => p.ready)
    .map((page) => ({ page, rank: rank(page) + (page.kind === "paper" ? 10 : 0) }))
    .filter(({ rank }) => rank % 10 < 3)
    .sort((a, b) => a.rank - b.rank)
    .map(({ page }) => page);
}

/** Puts a call in place of a part of the text, set off by spaces so that it is recognised. */
export function putCall(text: string, from: number, to: number, call: string): { text: string; caret: number } {
  const [before, after] = [text.slice(0, from), text.slice(to)];
  const put = `${/[\w.+@-]$/.test(before) ? " " : ""}${call}${after === "" || /^\w/.test(after) ? " " : ""}`;
  return { text: before + put + after, caret: from + put.length };
}

/**
 * What the user asked for in a lane. Only messages the model sees count.
 * "now" is what the latest message calls, "earlier" what older ones called.
 */
export function toolsInPlay(items: Item[], pages: LibraryPage[]): { now: string[]; earlier: string[] } {
  const calls = items.flatMap(({ author, hidden, body }) =>
    author === "user" && !hidden && body.kind === "message" ? [calledIn(body.text, pages)] : [],
  );
  const now = calls.at(-1) ?? [];
  return { now, earlier: [...new Set(calls.flat())].filter((name) => !now.includes(name)) };
}

/** What a draft was built from and what the model said about it. An edit has it from the draft it changed, and an attempt from every draft it sent. */
export function madeWith(
  itemId: string,
  items: Item[],
): { support: string[]; leftOut: LeftOut[]; notes: { tests: string | null; why: string | null }[] } {
  const byId = new Map(items.map((i) => [i.id, i]));
  const original = (id: string | null): Item | undefined => {
    const item = id === null ? undefined : byId.get(id);
    return item?.body.kind === "draft" && item.body.previousId ? original(item.body.previousId) : item;
  };
  const item = byId.get(itemId);
  const sent = item?.body.kind === "attempt" ? [...standIns(items)].filter(([, by]) => by.includes(itemId)).map(([id]) => id) : [];
  const from = item?.body.kind === "attempt" ? [item.body.draftId, ...sent] : [itemId];
  const drafts = new Set(from.map(original).flatMap((d) => (d?.body.kind === "draft" ? [d.body] : [])));
  return {
    support: [...new Set([...drafts].flatMap((d) => d.support))],
    leftOut: [...drafts].flatMap((d) => d.leftOut ?? []),
    // In the order they were sent, so a long exchange reads top to bottom.
    notes: [...drafts].filter((d) => d.tests || d.why).map(({ tests, why }) => ({ tests, why })),
  };
}

/** The part of the library in which every one of the words is found. A tool also counts by the names of its families. */
export function search(library: Library, words: string): Library {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return library;
  const matches = (page: LibraryPage, above: string) => {
    const all = [page.number, page.title, page.name, page.summary, page.text, above].join("\n").toLowerCase();
    return wanted.every((word) => all.includes(word));
  };
  const inside = (family: Family, above: string): Family[] => {
    const here = `${above}\n${family.title}`;
    const tools = family.tools.filter((t) => matches(t, here));
    const families = family.families.flatMap((f) => inside(f, here));
    return tools.length || families.length ? [{ ...family, tools, families }] : [];
  };
  return { ...library, families: library.families.flatMap((f) => inside(f, "")), papers: library.papers.filter((p) => matches(p, "")) };
}
