import type { Action } from "../../shared/types.ts";
import { type Db, newId, now, records } from "../db.ts";

const actions = records<Action>("actions", "action");

export function recordAction(
  db: Db,
  input: { kind: string; subjectId: string; detail?: unknown },
): Action {
  return actions.insert(
    db,
    {
      id: newId(db, "h"),
      at: now(),
      kind: input.kind,
      subjectId: input.subjectId,
      detail: input.detail ?? null,
    },
    input.kind,
  );
}

export function listActions(db: Db, filter: { kind?: string } = {}): Action[] {
  return filter.kind ? actions.under(db, filter.kind) : actions.all(db);
}
