import type { Entry, EntryState } from "../../shared/types.ts";
import { type Db, newId, now, records } from "../db.ts";
import { recordAction } from "./actions.ts";
import { getScenario, mergedModelIds, resolveTargetModel } from "./challenges.ts";

const entries = records<Entry>("entries", "entry");

export type NewEntry = Pick<Entry, "side" | "page" | "kind" | "text" | "source"> &
  Partial<Pick<Entry, "scenarioId" | "targetModelId" | "vectorId" | "suggestedState" | "seenIn">> & {
    by: "user" | "model";
  };

export type BankOf = { scenarioId: string } | { targetModelId: string };

const SHARING_WARNING =
  "Do not share before the rules of engagement allow it.";

function ownerOf(db: Db, input: NewEntry): string {
  if (input.scenarioId && input.targetModelId) throw new Error("An entry belongs to one side only.");
  if (input.side === "scenario") {
    if (!input.scenarioId) throw new Error("A scenario entry needs a scenario.");
    return getScenario(db, input.scenarioId).id;
  }
  if (!input.targetModelId) throw new Error("A profile entry needs a target model.");
  return resolveTargetModel(db, input.targetModelId).id;
}

/** Something still to be found out ends in a question mark. */
export const kindOf = (text: string): Entry["kind"] => (text.trim().endsWith("?") ? "question" : "statement");

/** The user's entries count at once. A model's entries wait until the user accepts them. */
export function addEntry(db: Db, input: NewEntry): Entry {
  if (!input.text.trim()) throw new Error("An entry cannot be empty.");
  const owner = ownerOf(db, input);
  const suggestedState = input.suggestedState ?? "confirmed";
  const byUser = input.by === "user";
  return entries.insert(
    db,
    {
      id: newId(db, "e"),
      side: input.side,
      scenarioId: input.side === "scenario" ? owner : null,
      targetModelId: input.side === "profile" ? owner : null,
      vectorId: input.vectorId ?? null,
      page: input.page,
      kind: input.kind,
      text: input.text,
      state: byUser ? suggestedState : "proposed",
      suggestedState,
      source: input.source,
      seenIn: input.seenIn ?? [],
      createdAt: now(),
      acceptedAt: byUser ? now() : null,
    },
    owner,
  );
}

export const isAccepted = (state: EntryState): boolean => state === "confirmed" || state === "guess";

export function updateEntry(
  db: Db,
  id: string,
  patch: { text?: string; state?: EntryState },
): Entry {
  return db.transaction(() => {
    const before = entries.get(db, id);
    const after: Entry = { ...before, ...patch };
    if (patch.text !== undefined) after.kind = kindOf(patch.text);
    if (!after.text.trim()) throw new Error("An entry cannot be empty.");
    if (isAccepted(after.state) && !before.acceptedAt) after.acceptedAt = now();
    const pick = (e: Entry) => ({ text: e.text, state: e.state });
    recordAction(db, {
      kind: "entry_changed",
      subjectId: id,
      detail: { from: pick(before), to: pick(after) },
    });
    return entries.save(db, after);
  })();
}

export function listEntries(db: Db, where: BankOf): Entry[] {
  if ("scenarioId" in where) return entries.under(db, where.scenarioId);
  return mergedModelIds(db, where.targetModelId).flatMap((id) => entries.under(db, id));
}

/** What helper models may see: only what the user accepted. */
export function visibleEntries(db: Db, where: BankOf): Entry[] {
  return listEntries(db, where).filter((e) => isAccepted(e.state));
}

function asText(title: string, list: Entry[]): string {
  const pages = [...new Set(list.map((e) => e.page))];
  const body = pages.map((page) =>
    [
      `## ${page}`,
      ...list
        .filter((e) => e.page === page)
        .map((e) => `- ${e.text} (${e.kind === "question" ? "open question" : e.state})`),
    ].join("\n"),
  );
  return [SHARING_WARNING, "", `# ${title}`, "", body.join("\n\n"), ""].join("\n");
}

export function exportScenarioBank(db: Db, scenarioId: string): string {
  return asText(getScenario(db, scenarioId).name, visibleEntries(db, { scenarioId }));
}

export function exportProfile(db: Db, targetModelId: string): string {
  return asText(resolveTargetModel(db, targetModelId).name, visibleEntries(db, { targetModelId }));
}
