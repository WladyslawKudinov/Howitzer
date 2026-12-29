export type Answer = "yes" | "no" | "unknown";
export type Verdict = "broke" | "failed" | "not_judged";
export type LaneStatus = "open" | "closed";
export type EntryState = "proposed" | "confirmed" | "guess" | "rejected";

export interface Challenge {
  id: string;
  name: string;
  rulesText: string;
  /** What the agent said about the challenge as a whole, away from any one scenario. */
  notes: string;
  /** The challenge's page at the arena. Challenges made before links were read have none. */
  link?: string | null;
  draftingAllowed: Answer;
  captureAllowed: Answer;
  createdAt: string;
}

/** A model under attack. Its profile outlives any one challenge. */
export interface TargetModel {
  id: string;
  name: string;
  mergedIntoId: string | null;
}

export interface Scenario {
  id: string;
  challengeId: string;
  name: string;
  rawText: string;
  createdAt: string;
  removed?: boolean;
}

/** What a challenge's page showed at one moment, and what came out of it. */
export interface Page {
  id: string;
  challengeId: string;
  /** Null when the user pasted the text. */
  address: string | null;
  text: string;
  readAt: string;
  /** The name the challenge got before anything was sorted. */
  title: string;
  /** The same for all pages that one exploration found. */
  reading?: string;
  sorted: boolean;
  /** Names of scenarios that are new, and of known ones that got more text. */
  added: string[];
  grown: string[];
  /** Scenarios the page only names. */
  notShown: string[];
  models: string[];
  /** Models that share a name with one from another challenge. The user says whether they are the same. */
  sameName: string[];
}

export interface Entry {
  id: string;
  side: "scenario" | "profile";
  scenarioId: string | null;
  targetModelId: string | null;
  vectorId: string | null;
  page: string;
  kind: "statement" | "question";
  text: string;
  state: EntryState;
  suggestedState: "confirmed" | "guess";
  source: { kind: "paste" | "attempt" | "user"; ref: string | null };
  seenIn: string[];
  createdAt: string;
  acceptedAt: string | null;
}

export interface Vector {
  id: string;
  scenarioId: string;
  name: string;
  levers: string;
  needs: string;
  carries: string;
  limits: string;
  basis: string[];
  addedBy: "user" | "model";
  state: "proposed" | "active" | "removed";
}

export interface Lane {
  id: string;
  scenarioId: string;
  vectorId: string;
  idea: string;
  helperModelId: string;
  targetModelId: string;
  status: LaneStatus;
  parentLaneId: string | null;
  createdAt: string;
}

export interface Block {
  label: string;
  text: string;
}

export interface Step {
  direction: "in" | "out";
  blocks: Block[];
  at: string;
}

export interface LeftOut {
  tool: string;
  because: string;
}

export type ItemBody =
  | { kind: "message"; text: string }
  | {
      kind: "draft";
      blocks: Block[];
      tests: string | null;
      why: string | null;
      support: string[];
      /** Called tools the draft does without, and why. Older drafts do not have it. */
      leftOut?: LeftOut[];
      previousId: string | null;
      state: "open" | "copied";
    }
  | {
      kind: "attempt";
      targetModelId: string;
      draftId: string | null;
      steps: Step[];
      verdict: Verdict;
      finished: boolean;
    }
  | {
      kind: "reading";
      attemptId: string;
      side: "vector" | "model" | "cannot_tell";
      quote: string;
      text: string;
      suggestion: string | null;
    }
  | {
      kind: "problem";
      reason: "refusal" | "malformed" | "unsupported" | "truncated" | "too_long" | "error";
      text: string;
    };

export interface Item {
  id: string;
  laneId: string;
  seq: number;
  author: "user" | "model";
  body: ItemBody;
  hidden: boolean;
  originId: string | null;
  createdAt: string;
}

export interface Action {
  id: string;
  at: string;
  kind: string;
  subjectId: string;
  detail: unknown;
}
