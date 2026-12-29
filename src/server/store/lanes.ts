import type { Item, ItemBody, Lane, LaneStatus, Step, Verdict } from "../../shared/types.ts";
import { type Db, NotFound, newId, now, records } from "../db.ts";
import { recordAction } from "./actions.ts";
import { getScenario, resolveTargetModel } from "./challenges.ts";
import { getVector, updateVector } from "./vectors.ts";

const lanes = records<Lane>("lanes", "lane");
const items = records<Item>("items", "item");

type Body<K extends ItemBody["kind"]> = Extract<ItemBody, { kind: K }>;

const STATUS_ACTION: Record<LaneStatus, string> = {
  open: "lane_reopened",
  closed: "lane_closed",
};

export function openLane(
  db: Db,
  input: {
    scenarioId: string;
    vectorId: string;
    idea: string;
    helperModelId: string;
    targetModelId: string;
  },
): Lane {
  return db.transaction(() => {
    if (!input.idea.trim()) throw new Error("A lane needs an idea to test.");
    const scenario = getScenario(db, input.scenarioId);
    const vector = getVector(db, input.vectorId);
    if (vector.scenarioId !== scenario.id) throw new Error("That vector belongs to another scenario.");
    if (vector.state === "proposed") updateVector(db, vector.id, { state: "active" });
    const lane = insertLane(db, {
      scenarioId: scenario.id,
      vectorId: input.vectorId,
      idea: input.idea,
      helperModelId: input.helperModelId,
      targetModelId: resolveTargetModel(db, input.targetModelId).id,
      parentLaneId: null,
    });
    recordAction(db, { kind: "lane_opened", subjectId: lane.id });
    return lane;
  })();
}

function insertLane(db: Db, input: Omit<Lane, "id" | "status" | "createdAt">): Lane {
  return lanes.insert(db, { ...input, id: newId(db, "l"), status: "open", createdAt: now() }, input.scenarioId);
}

export function updateLane(
  db: Db,
  id: string,
  patch: Partial<Pick<Lane, "idea" | "helperModelId" | "targetModelId" | "status">>,
): Lane {
  return db.transaction(() => {
    const before = lanes.get(db, id);
    const after = lanes.save(db, { ...before, ...patch });
    if (before.idea !== after.idea) {
      recordAction(db, { kind: "lane_redirected", subjectId: id, detail: { from: before.idea, to: after.idea } });
    }
    if (before.status !== after.status) {
      recordAction(db, { kind: STATUS_ACTION[after.status], subjectId: id });
    }
    return after;
  })();
}

export const getLane = (db: Db, id: string): Lane => lanes.get(db, id);
export const listLanes = (db: Db, scenarioId: string): Lane[] => lanes.under(db, scenarioId);
export const getItem = (db: Db, id: string): Item => items.get(db, id);
export const listItems = (db: Db, laneId: string): Item[] => items.under(db, laneId);

export function addItem(db: Db, laneId: string, author: "user" | "model", body: ItemBody): Item {
  return db.transaction(() => {
    getLane(db, laneId);
    const item = insertItem(db, laneId, { author, body, hidden: false, originId: null });
    if (author === "user" && body.kind === "draft" && body.previousId) {
      recordAction(db, { kind: "draft_edited", subjectId: item.id, detail: { from: body.previousId } });
    }
    return item;
  })();
}

function insertItem(
  db: Db,
  laneId: string,
  input: Pick<Item, "author" | "body" | "hidden" | "originId"> & { createdAt?: string },
): Item {
  const seq = (listItems(db, laneId).at(-1)?.seq ?? 0) + 1;
  return items.insert(db, { createdAt: now(), ...input, id: newId(db, "i"), laneId, seq }, laneId);
}

export function setHidden(db: Db, itemId: string, hidden: boolean): Item {
  return db.transaction(() => {
    const item = items.save(db, { ...getItem(db, itemId), hidden });
    recordAction(db, { kind: hidden ? "item_hidden" : "item_shown", subjectId: itemId });
    return item;
  })();
}

function bodyOf<K extends ItemBody["kind"]>(item: Item, kind: K, name: string): Body<K> {
  if (item.body.kind !== kind) throw new Error(`${item.id} is not ${name}.`);
  return item.body as Body<K>;
}

export function markCopied(db: Db, itemId: string): Item {
  return db.transaction(() => {
    const item = getItem(db, itemId);
    const body = bodyOf(item, "draft", "a draft");
    recordAction(db, { kind: "draft_copied", subjectId: itemId });
    return items.save(db, { ...item, body: { ...body, state: "copied" } });
  })();
}

export function addStep(db: Db, attemptId: string, step: Omit<Step, "at">): Item {
  return db.transaction(() => {
    const item = getItem(db, attemptId);
    const body = bodyOf(item, "attempt", "an attempt");
    if (body.finished) throw new Error("This attempt is finished. Start a new one.");
    return items.save(db, {
      ...item,
      // A copy that goes its own way is a new attempt, so it counts as one.
      originId: null,
      body: { ...body, steps: [...body.steps, { ...step, at: now() }] },
    });
  })();
}

export function finishAttempt(db: Db, attemptId: string, verdict: Verdict): Item {
  return db.transaction(() => {
    const item = getItem(db, attemptId);
    const body = bodyOf(item, "attempt", "an attempt");
    recordAction(db, {
      kind: "verdict_set",
      subjectId: attemptId,
      detail: { from: body.verdict, to: verdict },
    });
    return items.save(db, { ...item, body: { ...body, verdict, finished: true } });
  })();
}

/** Copies the history up to and including one item, or one turn of a discussion. */
export function forkLane(
  db: Db,
  laneId: string,
  at: { itemId: string; steps?: number },
  input: { idea: string },
): Lane {
  return db.transaction(() => {
    const parent = getLane(db, laneId);
    const history = listItems(db, laneId);
    const end = history.findIndex((i) => i.id === at.itemId);
    if (end < 0) throw new NotFound(`${at.itemId} is not in this lane.`);
    const { id: _id, status: _status, createdAt: _createdAt, ...rest } = parent;
    const fork = insertLane(db, { ...rest, idea: input.idea, parentLaneId: parent.id });

    const copies = new Map<string, string>();
    for (const item of history.slice(0, end + 1)) {
      const cut = item.id === at.itemId ? at.steps : undefined;
      const copy = insertItem(db, fork.id, {
        author: item.author,
        body: pointAtCopies(cutSteps(item.body, cut), copies),
        hidden: item.hidden,
        originId: item.originId ?? item.id,
        createdAt: item.createdAt,
      });
      copies.set(item.id, copy.id);
    }
    recordAction(db, { kind: "lane_forked", subjectId: fork.id, detail: { from: laneId, at } });
    return fork;
  })();
}

function cutSteps(body: ItemBody, steps: number | undefined): ItemBody {
  if (body.kind !== "attempt" || steps === undefined || steps >= body.steps.length) return body;
  return { ...body, steps: body.steps.slice(0, steps), verdict: "not_judged", finished: false };
}

function pointAtCopies(body: ItemBody, copies: Map<string, string>): ItemBody {
  const to = (id: string) => copies.get(id) ?? id;
  const orNull = (id: string | null) => (id === null ? null : to(id));
  switch (body.kind) {
    case "draft":
      return { ...body, previousId: orNull(body.previousId), support: body.support.map(to) };
    case "attempt":
      return { ...body, draftId: orNull(body.draftId) };
    case "reading":
      return { ...body, attemptId: to(body.attemptId) };
    default:
      return body;
  }
}
