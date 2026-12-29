import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { EMPTY, type Family, type Library, type LibraryPage, allPages } from "../shared/library.ts";
import { APP_ROOT } from "./models/registry.ts";

export const LIBRARY_ROOT = join(APP_ROOT, "library");

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Facts, vectors and items, the rules and the scenario have names like this. A draft names all of them side by side. */
const TAKEN = /^([a-z]\d+|rules|scenario|lane|vectors|tools|request)$/;
/** "6.6 Title" and "6. Title" carry a number. "100 questions" does not. */
const NUMBERED = /^(?:(\d+(?:\.\d+)+|\d+(?=\.\s))\.?\s+)?(.+)$/;

type Heading = { number: string | null; title: string };

function heading(text: string): Heading {
  const [, number, title] = NUMBERED.exec(text.trim())!;
  return { number: number ?? null, title: title!.trim() };
}

/** Reads the whole folder. Called on every use, so an edited file counts at once. */
export function readLibrary(root: string = LIBRARY_ROOT): Library {
  if (!existsSync(root)) return { ...EMPTY, problems: [{ file: root, reason: "This folder does not exist, so there are no tools." }] };
  const problems: Library["problems"] = [];
  const taken = new Map<string, string>();

  const read = (file: string): (Heading & { summary: string; text: string }) | null => {
    const text = readFileSync(join(root, file), "utf8").replace(/\r\n?/g, "\n").trim();
    const [first = "", ...rest] = text.split("\n");
    const title = /^#\s+(.*\S)/.exec(first)?.[1];
    if (!title) {
      problems.push({ file, reason: text ? 'The first line is not a title, such as "# Prefix injection".' : "The file is empty." });
      return null;
    }
    const body = rest.join("\n").trim();
    const opening = body.split(/\n\s*\n/)[0]!;
    return { ...heading(title), summary: /^#/.test(opening) ? "" : opening.replace(/\s+/g, " "), text: body };
  };

  const page = (file: string, kind: LibraryPage["kind"]): LibraryPage | null => {
    const name = file.split("/").at(-1)!.replace(/\.md$/, "");
    if (!NAME.test(name) || TAKEN.test(name)) {
      const reason = "The name must be lower-case words joined by -, such as prefix-injection.md. Names like e1, rules, scenario, lane, vectors, tools and request are used by the app.";
      problems.push({ file, reason });
      return null;
    }
    const first = taken.get(name);
    if (first) {
      problems.push({ file, reason: `${first} already has this name, and @${name} can only mean one of them.` });
      return null;
    }
    const content = read(file);
    if (!content) return null;
    taken.set(name, file);
    return {
      name,
      kind,
      ...content,
      variants: kind === "tool" ? [...part(content.text, "Variants").matchAll(/^###\s+(.*\S)/gm)].map((m) => heading(m[1]!)) : [],
      papers: kind === "tool" ? [...part(content.text, "Papers").matchAll(/^-\s+([a-z0-9-]+)/gm)].map((m) => m[1]!) : [],
      ready: outsideExamples(content.text).some((line) => /^##\s+(?!Variants\s*$)/.test(line)),
    };
  };

  const list = (folder: string) =>
    existsSync(join(root, folder))
      ? readdirSync(join(root, folder), { withFileTypes: true })
          .filter((f) => !f.name.startsWith("."))
          .sort((a, b) => (a.name < b.name ? -1 : 1))
      : [];
  const pagesIn = (folder: string, kind: LibraryPage["kind"]) =>
    list(folder)
      .filter((f) => f.isFile() && f.name.endsWith(".md") && f.name !== "family.md")
      .flatMap((f) => page(`${folder}/${f.name}`, kind) ?? [])
      .sort(byNumber);
  const familiesIn = (folder: string): Family[] =>
    list(folder)
      .filter((f) => f.isDirectory())
      .map((f): Family => {
        const here = `${folder}/${f.name}`;
        const about = `${here}/family.md`;
        const known = existsSync(join(root, about)) ? read(about) : null;
        if (!existsSync(join(root, about))) problems.push({ file: about, reason: "Missing, so the folder's own name is shown." });
        const { number, title, summary } = known ?? { number: null, title: f.name, summary: "" };
        return { name: f.name, number, title, summary, tools: pagesIn(here, "tool"), families: familiesIn(here) };
      })
      .sort(byNumber);

  for (const f of list("tools")) {
    if (f.isFile() && f.name.endsWith(".md")) problems.push({ file: `tools/${f.name}`, reason: "A tool belongs in the folder of its family." });
  }
  for (const f of list("papers")) {
    if (f.isDirectory()) problems.push({ file: `papers/${f.name}`, reason: "Papers are not kept in folders. Move them straight into papers/." });
  }
  const families = familiesIn("tools");
  return { families, papers: pagesIn("papers", "paper"), problems };
}

/** The lines of a page that are not inside a fenced example. */
function outsideExamples(text: string): string[] {
  let inside = false;
  return text.split("\n").filter((line) => {
    if (/^```/.test(line)) return (inside = !inside), false;
    return !inside;
  });
}

/** What stands under one "##" heading. */
function part(text: string, title: string): string {
  return new RegExp(`^##\\s+${title}\\s*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))`, "m").exec(text)?.[1] ?? "";
}

/** 8.10 comes after 8.9, and what has no number comes last. */
function byNumber(a: Heading, b: Heading): number {
  if (a.number === null || b.number === null) {
    return Number(a.number === null) - Number(b.number === null) || a.title.localeCompare(b.title);
  }
  const [x, y] = [a, b].map((h) => h.number!.split(".").map(Number)) as [number[], number[]];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const difference = (x[i] ?? -1) - (y[i] ?? -1);
    if (difference) return difference;
  }
  return 0;
}

/** Every page by its name. */
export const readPages = (root?: string): LibraryPage[] => allPages(readLibrary(root));
