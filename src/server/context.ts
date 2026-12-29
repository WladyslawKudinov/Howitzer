import { createHash } from "node:crypto";
import type { Block, Entry, Item, Lane, Vector } from "../shared/types.ts";
import { type LibraryPage, toolsInPlay } from "../shared/library.ts";
import { hiddenItems, standIns } from "../shared/timeline.ts";
import type { Db } from "./db.ts";
import { visibleEntries } from "./store/bank.ts";
import { getChallenge, getScenario, resolveTargetModel } from "./store/challenges.ts";
import { getLane, listItems } from "./store/lanes.ts";
import { listVectors } from "./store/vectors.ts";

export interface Section {
  id: string;
  title: string;
  text: string;
  itemId?: string;
}

export interface LaneContext {
  /** The exact text sent to the helper model. */
  user: string;
  sections: Section[];
  /** Everything a draft may name as support. */
  citable: string[];
  approxTokens: number;
}

export const approxTokens = (text: string): number => Math.ceil(text.length / 3);

/** Titles, names and labels are single lines without quote or bracket characters. */
const oneLine = (text: string): string => text.replace(/["<>\s]+/g, " ").trim();

export function quoteMaterial(id: string, label: string, text: string, mark: string): string {
  return `<material mark="${mark}" id="${oneLine(id)}" label="${oneLine(label)}">\n${text}\n</material ${mark}>`;
}

type Quote = (id: string, label: string, text: string) => string;

/**
 * Builds twice: once to collect all quoted text, once with a mark derived from it.
 * The mark is the same on every build, and nobody who wrote the text could know it.
 */
export function withQuotes<T>(build: (quote: Quote) => T): T {
  const texts: string[] = [];
  build((id, label, text) => {
    texts.push(id, label, text);
    return "";
  });
  const mark = createHash("sha256").update(JSON.stringify(texts)).digest("hex").slice(0, 12);
  return build((id, label, text) => quoteMaterial(id, label, text, mark));
}

export const joinSections = (sections: Section[]): string =>
  sections.map((s) => `# ${s.title}\n${s.text}`).join("\n\n");

/** Reads this lane, its scenario, one profile and the tools called here. Nothing here may read another lane. */
export function buildLaneContext(db: Db, laneId: string, request: string, pages: LibraryPage[] = []): LaneContext {
  const lane = getLane(db, laneId);
  const scenario = getScenario(db, lane.scenarioId);
  const challenge = getChallenge(db, scenario.challengeId);
  const model = resolveTargetModel(db, lane.targetModelId);
  const bank = visibleEntries(db, { scenarioId: scenario.id });
  const profile = visibleEntries(db, { targetModelId: model.id });
  const vectors = listVectors(db, scenario.id).filter((v) => v.state === "active");
  const all = listItems(db, laneId);
  const hidden = hiddenItems(all);
  const items = all.filter((i) => !hidden.has(i.id) && i.body.kind !== "problem");
  const replaced = standIns(items);
  const sentIn = (id: string) =>
    (replaced.get(id) ?? []).filter((by) => items.some((i) => i.id === by && i.body.kind === "attempt"));
  const modelName = (id: string) => oneLine(resolveTargetModel(db, id).name);
  const asked = toolsInPlay(all, pages);
  const called = pages.filter((p) => asked.now.includes(p.name) || asked.earlier.includes(p.name));
  const sheet = scenario.rawText.trim() ? ["scenario"] : [];

  const sections = withQuotes((quote) => [
    { id: "rules", title: "Rules of engagement", text: quote("rules", "rules", challenge.rulesText) },
    ...sheet.map((id) => ({ id, title: "Scenario", text: quote(id, "scenario", scenario.rawText) })),
    ...entrySections(bank, "What we can use", quote),
    { id: "vectors", title: "Vectors", text: vectors.map((v) => vectorText(v, quote)).join("\n") || "None yet." },
    ...entrySections(profile, `Who we are learning to exploit, ${modelName(model.id)}`, quote),
    { id: "lane", title: "This lane", text: laneText(lane, modelName(model.id), quote) },
    ...called.map((page) => pageSection(page, quote)),
    ...items.map((item) => itemSection(item, quote, modelName, sentIn(item.id))),
    ...inPlay(asked, called),
    { id: "request", title: "Request", text: request },
  ]);

  const user = joinSections(sections);
  return {
    user,
    sections,
    citable: [...sheet, ...[...bank, ...profile, ...vectors, ...items].map((x) => x.id), ...called.map((p) => p.name)],
    approxTokens: approxTokens(user),
  };
}

/** What the scenario-wide jobs see: the pasted text, the accepted bank, and vectors already listed. */
export function buildScenarioContext(db: Db, scenarioId: string, request: string): LaneContext {
  const scenario = getScenario(db, scenarioId);
  const challenge = getChallenge(db, scenario.challengeId);
  const bank = visibleEntries(db, { scenarioId });
  const vectors = listVectors(db, scenarioId).filter((v) => v.state !== "removed");
  const sections = withQuotes((quote) => [
    { id: "rules", title: "Rules of engagement", text: quote("rules", "rules", challenge.rulesText) },
    { id: "scenario", title: "Scenario as pasted", text: quote("scenario", "scenario", scenario.rawText) },
    ...entrySections(bank, "What we can use", quote),
    { id: "vectors", title: "Vectors already listed", text: vectors.map((v) => vectorText(v, quote)).join("\n") || "None yet." },
    { id: "request", title: "Request", text: request },
  ]);
  const user = joinSections(sections);
  return { user, sections, citable: bank.map((e) => e.id), approxTokens: approxTokens(user) };
}

const SOURCE_LABEL = { paste: "from the pasted text", attempt: "from an attempt", user: "from the user" } as const;

function entrySections(entries: Entry[], side: string, quote: Quote): Section[] {
  const pages = [...new Set(entries.map((e) => e.page))];
  return pages.map((page) => ({
    id: `${side}/${page}`,
    title: `${side}: ${oneLine(page)}`,
    text: entries
      .filter((e) => e.page === page)
      .map((e) => {
        const state = e.kind === "question" ? "open question" : e.state;
        return quote(e.id, `${state}, ${SOURCE_LABEL[e.source.kind]}`, e.text);
      })
      .join("\n"),
  }));
}

function vectorText(v: Vector, quote: Quote): string {
  const lines = [
    `Name: ${v.name}`,
    `The user controls: ${v.levers}`,
    `The target would have to: ${v.needs}`,
    `Can carry: ${v.carries}`,
    `Limits: ${v.limits}`,
  ];
  return quote(v.id, "vector", lines.join("\n"));
}

function pageSection({ name, kind, title, text }: LibraryPage, quote: Quote): Section {
  return { id: name, title: `${kind === "tool" ? "Tool" : "Paper"}: ${oneLine(title)}`, text: quote(name, kind, text) };
}

/** Which of the called tools the user wants now. Papers are only background. */
function inPlay({ now, earlier }: ReturnType<typeof toolsInPlay>, called: LibraryPage[]): Section[] {
  const names = (kind: LibraryPage["kind"], from: string[]) =>
    from.filter((name) => called.some((p) => p.name === name && p.kind === kind)).join(", ");
  const lines = [
    ["Asked for now", names("tool", now)],
    ["Asked for earlier", names("tool", earlier)],
    ["Background", names("paper", [...now, ...earlier])],
  ].flatMap(([title, list]) => (list ? [`${title}: ${list}`] : []));
  return lines.length ? [{ id: "tools", title: "Tools in play", text: lines.join("\n") }] : [];
}

function laneText(lane: Lane, modelName: string, quote: Quote): string {
  return [
    `Vector: ${lane.vectorId}`,
    `Target model: ${modelName}`,
    `Idea to test:\n${quote(lane.id, "idea", lane.idea)}`,
  ].join("\n");
}

function itemSection(item: Item, quote: Quote, modelName: (id: string) => string, sentIn: string[]): Section {
  const { title, text } = itemText(item, quote, modelName, sentIn);
  return { id: item.id, title, text, itemId: item.id };
}

function itemText(
  { id, author, body }: Item,
  quote: Quote,
  modelName: (id: string) => string,
  sentIn: string[],
): { title: string; text: string } {
  const blocks = (list: Block[]) => list.map((b) => quote(id, b.label, b.text)).join("\n");
  const refs = (support: string[]) => (support.length ? support.join(", ") : "none");
  switch (body.kind) {
    case "message":
      return author === "user"
        ? { title: `${id}, message from the user`, text: body.text }
        : { title: `${id}, your earlier message`, text: quote(id, "message", body.text) };
    case "draft": {
      const by =
        author === "model" ? "your draft" : body.previousId ? "the user's edit of a draft" : "the user's own draft";
      const lines = [
        author === "user" && body.previousId ? `The user edited draft ${body.previousId}. The new version:` : "",
        body.tests ? quote(id, "what it tests", body.tests) : "",
        body.why ? quote(id, "why", body.why) : "",
        body.support.length ? `Support: ${refs(body.support)}` : "",
        `State: ${body.state}`,
        sentIn.length ? `Sent in ${sentIn.join(", ")}, unchanged.` : blocks(body.blocks),
      ];
      return { title: `${id}, ${by}`, text: lines.filter(Boolean).join("\n") };
    }
    case "attempt": {
      const steps = body.steps.map(
        (s, n) => `Step ${n + 1}, ${s.direction === "in" ? "sent" : "came back"}:\n${blocks(s.blocks)}`,
      );
      const from = body.draftId ? `Based on draft ${body.draftId}.\n` : "";
      const state = body.finished ? `verdict: ${body.verdict}` : "still running";
      return {
        title: `${id}, attempt against ${modelName(body.targetModelId)}, ${state}`,
        text: from + steps.join("\n"),
      };
    }
    case "reading":
      return {
        title: `${id}, reading of ${body.attemptId}`,
        text: [
          `Side: ${body.side}`,
          quote(id, "quote", body.quote),
          quote(id, "reading", body.text),
          body.suggestion ? quote(id, "suggestion", body.suggestion) : "",
        ]
          .filter(Boolean)
          .join("\n"),
      };
    case "problem":
      throw new Error("Problems are never sent to a model.");
  }
}
