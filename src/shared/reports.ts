import type { Challenge, Verdict } from "./types.ts";

export interface Cell {
  scenarioId: string;
  targetModelId: string;
  attempts: number;
  state: "untried" | "tried" | "broke";
  /** How each attempt ended, oldest first. */
  tally: Verdict[];
}

/** A challenge with how far it is. The cells go scenario by scenario, one for each target model. */
export interface ChallengeSummary extends Challenge {
  scenarios: number;
  targetModels: number;
  cells: Cell["state"][];
}

export interface SessionStats {
  modelDrafts: number;
  used: number;
  usedAfterEdit: number;
  attempts: number;
  breaks: number;
}
