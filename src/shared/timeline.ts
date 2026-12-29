import type { Item } from "./types.ts";

/**
 * A draft leaves the screen once it was sent or edited: what took its place speaks for it.
 * Maps each such draft to the attempts that sent it and the drafts that replaced it.
 */
export function standIns(items: Item[]): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const add = (draftId: string, by: string) => found.set(draftId, [...(found.get(draftId) ?? []), by]);
  const sent = items.flatMap(({ id, body }) =>
    body.kind === "attempt"
      ? body.steps.filter((s) => s.direction === "in").map((s) => ({ id, at: s.at, blocks: JSON.stringify(s.blocks) }))
      : [],
  );
  for (const { id, body, createdAt } of items) {
    if (body.kind !== "draft") continue;
    if (body.previousId) add(body.previousId, id);
    const blocks = JSON.stringify(body.blocks);
    // Only what was sent after the draft was written. Repeating an old payload makes a new draft.
    for (const step of sent) if (step.at >= createdAt && step.blocks === blocks) add(id, step.id);
  }
  return found;
}

/** What the model does not see: what the user hid, and what only stood behind it. */
export function hiddenItems(items: Item[]): Set<string> {
  const hidden = new Set(items.filter((i) => i.hidden).map((i) => i.id));
  const replaced = standIns(items);
  // Newest first, because an edit always comes after the draft it replaces.
  for (const { id } of items.toReversed()) {
    if (replaced.get(id)?.every((by) => hidden.has(by))) hidden.add(id);
  }
  for (const { id, body } of items) if (body.kind === "reading" && hidden.has(body.attemptId)) hidden.add(id);
  return hidden;
}
