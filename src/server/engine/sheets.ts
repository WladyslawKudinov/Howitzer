import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../db.ts";
import { APP_ROOT } from "../models/registry.ts";
import { listActions, recordAction } from "../store/actions.ts";
import {
  addTargetModel,
  createScenario,
  everyScenario,
  getChallenge,
  growScenario,
  listTargetModels,
  resolveTargetModel,
  updateChallenge,
} from "../store/challenges.ts";

export type Taken = { ok: true; value: { sheets: number } } | { ok: false; text: string };

const NO_SHEET = "There is no sheet in this. A sheet is a fenced block that starts with the scenario's name.";

/** What the user hands to an agent with a browser. The agent writes the sheets; the app only keeps them. */
export function promptFor(link: string, also = ""): string {
  const prompt = readFileSync(join(APP_ROOT, "prompts/scenario-sheet.md"), "utf8").trim();
  const where = link.trim() ? `# The page\n${link}` : "# The page\nThere is no link here. Ask the person you work for which page to open.";
  return `${prompt}\n\n${where}\n${also.trim() ? `\n# Also\n${also.trim()}\n` : ""}`;
}

/** The first call of a reading: what does this challenge hold? */
export function listPrompt(link: string): string {
  const prompt = readFileSync(join(APP_ROOT, "prompts/scenario-list.md"), "utf8").trim();
  return `${prompt}\n\n# The page\n${link}\n`;
}

/** Takes what the agent wrote: every sheet becomes a scenario, the rest is kept as notes on the challenge. */
export function takeSheets(db: Db, challengeId: string, text: string): Taken {
  const taking = takeAsTheyCome(db, challengeId);
  taking.line(text);
  return taking.end();
}

/**
 * The same, for an agent that is still writing. Each sheet is stored as its block closes, so a run that is refused
 * or stopped halfway keeps the scenarios it had already written.
 */
export function takeAsTheyCome(db: Db, challengeId: string): { line: (text: string) => void; end: () => Taken } {
  let waiting = "";
  let sheets = 0;
  const take = (text: string, last: boolean) => {
    const found = sheetsIn(text);
    // Until the run ends, text after the last sheet may be the start of the next one.
    waiting = found.rest;
    if (found.sheets.length === 0 && !last) return;
    db.transaction(() => {
      for (const sheet of found.sheets) store(db, challengeId, sheet);
      // Notes belong to sheets. An agent that wrote none wrote an excuse, and that is the run's problem, not a note.
      const wrote = sheets + found.sheets.length > 0;
      const notes = last && wrote ? found.rest.replace(/^\s*[\r\n]/gm, "\n").trim() : "";
      if (notes) updateChallenge(db, challengeId, { notes: added(getChallenge(db, challengeId).notes, notes) });
      if (found.sheets.length > 0) {
        recordAction(db, { kind: "challenge_read", subjectId: challengeId, detail: { sheets: found.sheets.length } });
      }
    })();
    sheets += found.sheets.length;
    if (last) waiting = "";
  };
  return {
    line: (text: string) => take(`${waiting}${waiting && !waiting.endsWith("\n") ? "\n" : ""}${text}`, false),
    end: () => {
      take(waiting, true);
      return sheets > 0 ? { ok: true, value: { sheets } } : { ok: false, text: NO_SHEET };
    },
  };
}

/**
 * The sheets are the fenced blocks. What the agent wrote after the last of them is about the challenge as a whole;
 * what it wrote before the first is talk.
 */
function sheetsIn(text: string): { sheets: string[]; rest: string } {
  const sheets: string[] = [];
  let after = 0;
  for (const block of text.matchAll(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/gm)) {
    if (!title(block[1]!)) continue;
    sheets.push(block[1]!.replace(/\s+$/, ""));
    after = block.index + block[0].length;
  }
  return { sheets, rest: text.slice(after) };
}

/** A sheet starts with the scenario's name, then a wide gap and what kind of scenario it is. */
function title(sheet: string): string | null {
  const lines = sheet.split("\n");
  const first = lines.find((line) => line.trim()) ?? "";
  const name = first.split(/\s{2,}/)[0]?.trim() ?? "";
  const wideGap = /\S\s{2,}\S/.test(first);
  return wideGap && name.length > 0 && name.length <= 120 && first.length <= 300 && lines.length > 1 ? name : null;
}

function store(db: Db, challengeId: string, sheet: string): void {
  const name = title(sheet)!;
  const known = everyScenario(db, challengeId).find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
  if (!known) createScenario(db, { challengeId, name, rawText: sheet });
  else if (!known.removed) growScenario(db, known.id, sheet);
  for (const model of modelsOn(sheet)) addModel(db, challengeId, model);
}

/**
 * The names on the sheet's Models row, when that row is a list of names and not a sentence about them. A wrong
 * model in the grid is worse than an empty column, so anything else is left for the user to type.
 */
function modelsOn(sheet: string): string[] {
  const row = /^Models? {2,}(.*(?:\n {6,}.*)*)/m.exec(sheet)?.[1];
  if (!row) return [];
  const names = row.replace(/\s+/g, " ").trim().split(/\s*,\s*/);
  const looksLikeName = (name: string) => /^[\p{L}\d][\p{L}\d .'-]{1,59}$/u.test(name) && name.split(" ").length <= 5 && !/\d{2}/.test(name);
  return names.length >= 2 && names.every(looksLikeName) ? names : [];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A name already in the challenge, or one the user took out of it, is left as it is. */
function addModel(db: Db, challengeId: string, name: string): void {
  if (listTargetModels(db, challengeId).some((m) => same(m.name, name))) return;
  if (removedHere(db, challengeId).some((gone) => same(gone, name))) return;
  addTargetModel(db, challengeId, { name });
}

/** The names the user has taken out of this challenge. They do not come back on the next reading. */
function removedHere(db: Db, challengeId: string): string[] {
  return listActions(db, { kind: "model_removed" })
    .filter((action) => (action.detail as { challengeId?: string } | null)?.challengeId === challengeId)
    .map((action) => resolveTargetModel(db, action.subjectId).name);
}

const added = (before: string, now: string) => (before.trim() && !before.includes(now) ? `${before.trim()}\n\n${now}` : now);
