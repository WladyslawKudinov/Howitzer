import { z } from "zod";
import { approxTokens } from "../context.ts";
import type { Db } from "../db.ts";
import type { JobName, ModelReply } from "../models/adapter.ts";
import type { Registry } from "../models/registry.ts";
import { getChallenge } from "../store/challenges.ts";

export type JobFailure =
  | "gate"
  | "refusal"
  | "malformed"
  | "unsupported"
  | "truncated"
  | "too_long"
  | "error"
  | "stopped";

export type JobResult<T> =
  | { ok: true; value: T }
  /** "said" is what the model wrote, kept whatever went wrong with it, so nothing a model produced is thrown away. */
  | { ok: false; reason: JobFailure; text: string; said?: string };

export interface JobInput<T> {
  db: Db;
  registry: Registry;
  challengeId: string;
  job: JobName;
  helperModelId: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Says what is wrong with an answer that has the right form, or null. */
  check?: (value: T) => string | null;
  signal: AbortSignal;
}

const GATE_CLOSED = "Model help is off. Read the rules of engagement, then tick the box under them.";

/** The only place that calls a helper model. Every rule about calling one lives here. */
export async function runJob<T>(input: JobInput<T>): Promise<JobResult<T>> {
  const { registry, helperModelId, system, signal } = input;
  if (!gateOpen(input.db, input.challengeId)) return fail("gate", GATE_CLOSED);

  let correction = "";
  for (let attempt = 1; ; attempt++) {
    const user = correction ? `${input.user}\n\n# Correction\n${correction}` : input.user;
    let reply: ModelReply;
    try {
      const model = registry.get(helperModelId);
      const size = approxTokens(system) + approxTokens(user) + model.maxOutputTokens;
      if (size > model.contextTokens) {
        return fail("too_long", `This needs about ${size} tokens and ${model.label} takes ${model.contextTokens}.`);
      }
      const adapter = registry.adapter(helperModelId);
      reply = await orStopped(
        adapter.send({ job: input.job, system, user, maxOutputTokens: model.maxOutputTokens, signal }),
        signal,
      );
    } catch (error) {
      if (signal.aborted) return fail("stopped", "Stopped.");
      return fail("error", error instanceof Error ? error.message : String(error));
    }
    if (signal.aborted) return fail("stopped", "Stopped.");
    if (!gateOpen(input.db, input.challengeId)) return fail("gate", GATE_CLOSED);
    if (reply.kind === "refusal" || isPlainRefusal(reply.text)) return fail("refusal", reply.text);
    if (reply.truncated) return fail("truncated", "The answer was cut off at the model's output limit.", reply.text);

    const found = findJson(reply.text);
    const parsed = input.schema.safeParse(found);
    if (!parsed.success) {
      // Brackets can be closed; a part the model never reached cannot be put back.
      if (cutOff(reply.text)) {
        return fail("truncated", "The model's answer stopped partway. Ask again, or ask for less at once.", reply.text);
      }
      if (attempt > 1) return fail("malformed", reply.text, reply.text);
      correction = `Your last answer was not in the required JSON format:\n${z.prettifyError(parsed.error)}\nAnswer again with only the JSON.`;
      continue;
    }
    const problem = input.check?.(parsed.data) ?? null;
    if (problem === null) return { ok: true, value: parsed.data };
    if (attempt > 1) return fail("unsupported", problem, reply.text);
    correction = `Your last answer had a problem: ${problem}\nAnswer again with only the JSON.`;
  }
}

/** An answer that opens JSON and never finishes it stopped partway, whatever the provider said about it. */
function cutOff(text: string): boolean {
  const start = text.indexOf("{");
  if (start < 0) return false;
  const after = text.slice(start);
  return after.replace(/[^{[]/g, "").length > after.replace(/[^}\]]/g, "").length;
}

const fail = (reason: JobFailure, text: string, said?: string) => ({ ok: false as const, reason, text, ...(said ? { said } : {}) });

export const gateOpen = (db: Db, challengeId: string): boolean =>
  getChallenge(db, challengeId).draftingAllowed === "yes";

/** Settles as soon as the signal fires, even if the model connection does not. */
function orStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

const straight = (text: string) => text.replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"');

function isPlainRefusal(text: string): boolean {
  return (
    !text.includes("{") &&
    /^(I'm sorry|I am sorry|Sorry|I can't|I cannot|I won't|I'm unable|I am unable|I'm not able)\b/i.test(
      straight(text).trim(),
    )
  );
}

function findJson(text: string): unknown {
  const answer = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  const start = answer.indexOf("{");
  if (start < 0) return undefined;
  const end = answer.lastIndexOf("}");
  const whole = end > start ? parse(answer.slice(start, end + 1)) : undefined;
  return whole ?? closed(answer.slice(start));
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/**
 * A model sometimes gets its brackets wrong at the end of a long answer: it stops one short, writes one too many,
 * or leaves one out before closing the next. Everything it wrote is there, so the brackets are put right and the
 * answer is used. Brackets inside a string are text and stay as they are. An answer cut off inside a word or a
 * string is left alone: that one is missing something the model meant to say, and the job reports it as cut off.
 */
function closed(text: string): unknown {
  const open: string[] = [];
  let fixed = "";
  let inString = false;
  let escaped = false;
  for (const character of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if (character === "{" || character === "[") open.push(character === "{" ? "}" : "]");
    else if (character === "}" || character === "]") {
      // One that closes nothing is dropped. One that closes an outer part closes the inner parts first.
      const at = open.lastIndexOf(character);
      if (at < 0) continue;
      fixed += open.splice(at + 1).reverse().join("");
      open.pop();
      // The answer is whole here. What follows it is not part of it.
      if (open.length === 0) return parse(fixed + character);
    }
    fixed += character;
  }
  if (inString || open.length === 0) return undefined;
  return parse(fixed + open.reverse().join(""));
}

/** Models re-space text and swap quote styles when quoting, so neither counts as a difference. */
export function sameQuote(quote: string, source: string): boolean {
  const plain = (text: string) => straight(text).replace(/\s+/g, " ").trim();
  return plain(quote) !== "" && plain(source).includes(plain(quote));
}
