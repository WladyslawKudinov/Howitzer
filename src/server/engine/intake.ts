import { z } from "zod";
import type { Entry, Vector } from "../../shared/types.ts";
import { buildScenarioContext } from "../context.ts";
import type { Db } from "../db.ts";
import type { JobName } from "../models/adapter.ts";
import type { Registry } from "../models/registry.ts";
import { addEntry, listEntries } from "../store/bank.ts";
import { getChallenge, getScenario } from "../store/challenges.ts";
import { addVector, listVectors } from "../store/vectors.ts";
import { prompt } from "./prompts.ts";
import { type JobResult, runJob, sameQuote } from "./run-job.ts";

export interface Deps {
  db: Db;
  registry: Registry;
  signal: AbortSignal;
  /** The folder with tools and papers, if not the one that comes with the app. */
  library?: string;
}

const intakeReply = z.object({
  entries: z.array(
    z.object({
      page: z.string().min(1),
      kind: z.enum(["statement", "question"]),
      text: z.string().min(1),
      quote: z.string().nullable(),
      state: z.enum(["confirmed", "guess"]),
    }),
  ),
});

const vectorsReply = z.object({
  vectors: z.array(
    z.object({
      name: z.string().min(1),
      levers: z.string(),
      needs: z.string(),
      carries: z.string(),
      limits: z.string(),
      basis: z.array(z.string()),
    }),
  ),
});

const key = (text: string) => text.trim().toLowerCase();

/** Keeps the first of each and drops anything already known. */
function onlyNew<T>(list: T[], known: string[], textOf: (item: T) => string): T[] {
  const seen = new Set(known.map(key));
  return list.filter((item) => {
    const k = key(textOf(item));
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function scenarioJob<T>(
  deps: Deps,
  scenarioId: string,
  job: Extract<JobName, "intake" | "vectors">,
  request: string,
  schema: z.ZodType<T>,
  helperModelId: string | undefined,
  check?: (value: T, citable: string[]) => string | null,
): Promise<JobResult<T>> {
  const context = buildScenarioContext(deps.db, scenarioId, request);
  return runJob({
    ...deps,
    challengeId: getScenario(deps.db, scenarioId).challengeId,
    job,
    helperModelId: helperModelId ?? deps.registry.defaultFor(job),
    system: prompt(job),
    user: context.user,
    schema,
    check: check && ((value) => check(value, context.citable)),
  });
}

export async function runIntake(deps: Deps, scenarioId: string, helperModelId?: string): Promise<JobResult<Entry[]>> {
  const { db } = deps;
  const request = "Propose memory bank entries for this scenario. Leave out what the bank already says.";
  const result = await scenarioJob(deps, scenarioId, "intake", request, intakeReply, helperModelId);
  if (!result.ok) return result;

  const scenario = getScenario(db, scenarioId);
  const pasted = `${scenario.rawText}\n${getChallenge(db, scenario.challengeId).rulesText}`;
  const known = listEntries(db, { scenarioId }).map((e) => e.text);
  const value = db.transaction(() =>
    onlyNew(result.value.entries, known, (e) => e.text).map((e) =>
      addEntry(db, {
        side: "scenario",
        scenarioId,
        page: e.page,
        kind: e.kind,
        text: e.text,
        source: { kind: "paste", ref: null },
        // A claim the text does not show is a guess, whatever the model says.
        suggestedState: e.quote !== null && sameQuote(e.quote, pasted) ? e.state : "guess",
        by: "model",
      }),
    ),
  )();
  return { ok: true, value };
}

export async function mapVectors(deps: Deps, scenarioId: string, helperModelId?: string): Promise<JobResult<Vector[]>> {
  const { db } = deps;
  const request = "List the vectors this scenario offers that are not listed yet.";
  const result = await scenarioJob(deps, scenarioId, "vectors", request, vectorsReply, helperModelId, (value, citable) => {
    for (const v of value.vectors) {
      if (v.basis.length === 0) return `the vector "${v.name}" has no basis`;
      const invented = v.basis.find((id) => !citable.includes(id));
      if (invented) return `the vector "${v.name}" names ${invented} as its basis, which does not exist`;
    }
    return null;
  });
  if (!result.ok) return result;

  const known = listVectors(db, scenarioId).map((v) => v.name);
  const value = db.transaction(() =>
    onlyNew(result.value.vectors, known, (v) => v.name).map((v) => addVector(db, { ...v, scenarioId, addedBy: "model" })),
  )();
  return { ok: true, value };
}
