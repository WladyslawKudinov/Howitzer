import type { Db } from "../db.ts";
import { recordAction } from "./actions.ts";
import { getScenario, listScenarios, mergedModelIds, resolveTargetModel, saveScenario } from "./challenges.ts";
import { listItems, listLanes } from "./lanes.ts";

/**
 * Takes a scenario off the list. Its text, its facts and its lanes stay in the database: a lane can only be closed,
 * never deleted, so refusing here would leave a scenario that could never be taken off the list again.
 */
export function removeScenario(db: Db, id: string): void {
  const scenario = getScenario(db, id);
  saveScenario(db, { ...scenario, removed: true });
  recordAction(db, { kind: "scenario_removed", subjectId: id });
}

/** Takes a target model out of one challenge. What is known about it stays. */
export function removeTargetModel(db: Db, challengeId: string, id: string): void {
  const model = resolveTargetModel(db, id);
  const names = mergedModelIds(db, id);
  const used = listScenarios(db, challengeId)
    .flatMap((s) => listLanes(db, s.id))
    .some(
      (lane) =>
        names.includes(lane.targetModelId) ||
        listItems(db, lane.id).some(({ body }) => body.kind === "attempt" && names.includes(body.targetModelId)),
    );
  if (used) throw new Error(`${model.name} has lanes, so it stays.`);
  const unlink = db.prepare("DELETE FROM challenge_models WHERE challenge_id = ? AND model_id = ?");
  db.transaction(() => {
    for (const name of names) unlink.run(challengeId, name);
    recordAction(db, { kind: "model_removed", subjectId: model.id, detail: { challengeId } });
  })();
}
