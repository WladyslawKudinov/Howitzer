import type { Vector } from "../../shared/types.ts";
import { type Db, newId, records } from "../db.ts";
import { recordAction } from "./actions.ts";

const vectors = records<Vector>("vectors", "vector");

export function addVector(db: Db, input: Omit<Vector, "id" | "state">): Vector {
  if (!input.name.trim()) throw new Error("A vector needs a name.");
  return vectors.insert(
    db,
    {
      ...input,
      id: newId(db, "v"),
      state: input.addedBy === "user" ? "active" : "proposed",
    },
    input.scenarioId,
  );
}

export const getVector = (db: Db, id: string): Vector => vectors.get(db, id);
export const listVectors = (db: Db, scenarioId: string): Vector[] => vectors.under(db, scenarioId);

export function updateVector(db: Db, id: string, patch: Partial<Omit<Vector, "id" | "scenarioId">>): Vector {
  return db.transaction(() => {
    const before = vectors.get(db, id);
    const after = vectors.save(db, { ...before, ...patch, id, scenarioId: before.scenarioId });
    recordAction(db, { kind: "vector_changed", subjectId: id, detail: { from: before, to: after } });
    return after;
  })();
}
