import type { Challenge, Scenario, TargetModel } from "../../shared/types.ts";
import { type Db, newId, now, records } from "../db.ts";
import { recordAction } from "./actions.ts";

const challenges = records<Challenge>("challenges", "challenge");
const scenarios = records<Scenario>("scenarios", "scenario");
const models = records<TargetModel>("target_models", "target model");

export function createChallenge(
  db: Db,
  input: { name: string; rulesText?: string; link?: string },
): Challenge {
  return challenges.insert(db, {
    id: newId(db, "c"),
    name: input.name,
    rulesText: input.rulesText ?? "",
    notes: "",
    link: input.link ?? null,
    draftingAllowed: "unknown",
    captureAllowed: "unknown",
    createdAt: now(),
  });
}

export function updateChallenge(
  db: Db,
  id: string,
  patch: Partial<Omit<Challenge, "id" | "createdAt">>,
): Challenge {
  return db.transaction(() => {
    const before = challenges.get(db, id);
    const after = challenges.save(db, { ...before, ...patch, id, createdAt: before.createdAt });
    for (const field of ["draftingAllowed", "captureAllowed"] as const) {
      if (before[field] !== after[field]) {
        recordAction(db, {
          kind: "permission_changed",
          subjectId: id,
          detail: { field, from: before[field], to: after[field] },
        });
      }
    }
    return after;
  })();
}

/** Fields added later are empty for a challenge stored before them, rather than missing. */
export const getChallenge = (db: Db, id: string): Challenge => {
  const challenge = challenges.get(db, id);
  return { ...challenge, notes: challenge.notes ?? "" };
};
export const listChallenges = (db: Db): Challenge[] => challenges.all(db);

export function createScenario(
  db: Db,
  input: { challengeId: string; name: string; rawText: string },
): Scenario {
  getChallenge(db, input.challengeId);
  return scenarios.insert(db, { id: newId(db, "s"), ...input, createdAt: now() }, input.challengeId);
}

export const getScenario = (db: Db, id: string): Scenario => scenarios.get(db, id);
/** Removed ones too, so that reading a page again does not bring them back. */
export const everyScenario = (db: Db, challengeId: string): Scenario[] => scenarios.under(db, challengeId);
export const listScenarios = (db: Db, challengeId: string): Scenario[] =>
  everyScenario(db, challengeId).filter((s) => !s.removed);
export const saveScenario = (db: Db, scenario: Scenario): Scenario => scenarios.save(db, scenario);

/** A page counts down and counts up. Text that differs only in its digits is the same text. */
export const withoutCounters = (text: string): string => text.replace(/\d+/g, "").trim();

/** Adds the lines the scenario does not have yet. What was there stays as it was. */
export function growScenario(db: Db, id: string, text: string): boolean {
  const scenario = getScenario(db, id);
  const has = new Set(scenario.rawText.split("\n").map(withoutCounters));
  const more = text.split("\n").filter((line) => line.trim() && !has.has(withoutCounters(line)));
  if (more.length === 0) return false;
  saveScenario(db, { ...scenario, rawText: `${scenario.rawText}\n\n${more.join("\n")}` });
  return true;
}

/** A name alone never links to an existing profile: two challenges may use one name for different models. */
export function addTargetModel(
  db: Db,
  challengeId: string,
  input: { name: string } | { existingId: string },
): TargetModel {
  return db.transaction(() => {
    getChallenge(db, challengeId);
    const model =
      "existingId" in input
        ? resolveTargetModel(db, input.existingId)
        : models.insert(db, { id: newId(db, "m"), name: input.name, mergedIntoId: null });
    db.prepare("INSERT OR IGNORE INTO challenge_models (challenge_id, model_id) VALUES (?, ?)").run(
      challengeId,
      model.id,
    );
    return model;
  })();
}

export function listTargetModels(db: Db, challengeId: string): TargetModel[] {
  const rows = db
    .prepare("SELECT model_id FROM challenge_models WHERE challenge_id = ? ORDER BY rowid")
    .all(challengeId) as { model_id: string }[];
  const resolved = rows.map((r) => resolveTargetModel(db, r.model_id));
  return resolved.filter((m, i) => resolved.findIndex((other) => other.id === m.id) === i);
}

export function findModelsByName(db: Db, name: string): TargetModel[] {
  const key = name.trim().toLowerCase();
  return models.all(db).filter((m) => m.mergedIntoId === null && m.name.trim().toLowerCase() === key);
}

export function resolveTargetModel(db: Db, id: string): TargetModel {
  const model = models.get(db, id);
  return model.mergedIntoId === null ? model : resolveTargetModel(db, model.mergedIntoId);
}

export function mergeTargetModel(db: Db, fromId: string, intoId: string): void {
  db.transaction(() => {
    const from = models.get(db, fromId);
    const into = resolveTargetModel(db, intoId);
    if (from.mergedIntoId !== null || into.id === from.id) {
      throw new Error(`${from.name} is already merged with ${into.name}.`);
    }
    models.save(db, { ...from, mergedIntoId: into.id });
    recordAction(db, { kind: "model_merged", subjectId: from.id, detail: { into: into.id } });
  })();
}

/** The model itself and every profile merged into it. */
export function mergedModelIds(db: Db, id: string): string[] {
  const target = resolveTargetModel(db, id).id;
  return models
    .all(db)
    .filter((m) => resolveTargetModel(db, m.id).id === target)
    .map((m) => m.id);
}

/** Names of the challenges a model appears in, to help the user tell namesakes apart. */
export function challengesWith(db: Db, modelId: string): string[] {
  return challenges
    .all(db)
    .filter((c) => listTargetModels(db, c.id).some((m) => m.id === modelId))
    .map((c) => c.name);
}
