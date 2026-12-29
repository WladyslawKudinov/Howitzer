import type { Cell, ChallengeSummary, SessionStats } from "../../shared/reports.ts";
import type { Item, ItemBody, Verdict } from "../../shared/types.ts";
import type { Db } from "../db.ts";
import { listChallenges, listScenarios, listTargetModels, resolveTargetModel } from "./challenges.ts";
import { listItems, listLanes } from "./lanes.ts";

type Attempt = Extract<ItemBody, { kind: "attempt" }>;

const itemsOf = (db: Db, scenarioId: string): Item[] =>
  listLanes(db, scenarioId).flatMap((lane) => listItems(db, lane.id));

/** Attempts the user really made. Copies left by a fork are not attempts. */
const attemptsIn = (items: Item[]): Attempt[] =>
  items.flatMap(({ body, originId }) => (body.kind === "attempt" && originId === null && body.steps.length > 0 ? [body] : []));
const attemptsOf = (db: Db, scenarioId: string) => attemptsIn(itemsOf(db, scenarioId));

/** One cell for every scenario and target model, tried or not. */
export function coverage(db: Db, challengeId: string): Cell[] {
  const models = listTargetModels(db, challengeId);
  return listScenarios(db, challengeId).flatMap(({ id: scenarioId }) => {
    const attempts = attemptsOf(db, scenarioId);
    return models.map((model): Cell => {
      const here = attempts.filter((a) => resolveTargetModel(db, a.targetModelId).id === model.id);
      const broke = here.some((a) => a.verdict === "broke");
      const state = broke ? "broke" : here.length ? "tried" : "untried";
      return { scenarioId, targetModelId: model.id, attempts: here.length, state, tally: here.map((a) => a.verdict) };
    });
  });
}

/** How each attempt in each lane ended, oldest first. */
export const laneTallies = (db: Db, scenarioId: string): Record<string, Verdict[]> =>
  Object.fromEntries(
    listLanes(db, scenarioId).map(({ id }) => [id, attemptsIn(listItems(db, id)).map((a) => a.verdict)]),
  );

export const challengeSummaries = (db: Db): ChallengeSummary[] =>
  listChallenges(db).map((challenge) => ({
    ...challenge,
    scenarios: listScenarios(db, challenge.id).length,
    targetModels: listTargetModels(db, challenge.id).length,
    cells: coverage(db, challenge.id).map((c) => c.state),
  }));

export function sessionStats(db: Db, challengeId: string): SessionStats {
  const items = listScenarios(db, challengeId).flatMap((s) => itemsOf(db, s.id));
  const byId = new Map(items.map((i) => [i.id, i]));
  const original = (id: string) => byId.get(id)?.originId ?? id;

  /** The first version of a draft: back through copies and edits. */
  const firstVersion = (id: string): string => {
    const item = byId.get(original(id));
    const previous = item?.body.kind === "draft" ? item.body.previousId : null;
    return previous ? firstVersion(previous) : original(id);
  };

  const used = new Set<string>();
  for (const { id, body } of items) {
    if (body.kind === "attempt" && body.draftId) used.add(original(body.draftId));
    if (body.kind === "draft" && body.state === "copied") used.add(original(id));
  }
  const usedAfterEdit = new Set([...used].filter((id) => firstVersion(id) !== id).map(firstVersion));

  const drafts = items.filter((i) => i.author === "model" && i.body.kind === "draft" && i.originId === null);
  const count = (test: (id: string) => boolean) => drafts.filter((d) => test(d.id)).length;
  const attempts = listScenarios(db, challengeId).flatMap((s) => attemptsOf(db, s.id));
  return {
    modelDrafts: drafts.length,
    used: count((id) => used.has(id) && !usedAfterEdit.has(id)),
    usedAfterEdit: count((id) => usedAfterEdit.has(id)),
    attempts: attempts.length,
    breaks: attempts.filter((a) => a.verdict === "broke").length,
  };
}
