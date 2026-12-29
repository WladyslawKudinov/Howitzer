import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import type { Block } from "../shared/types.ts";
import { type Db, NotFound, now } from "./db.ts";
import { mapVectors, runIntake } from "./engine/intake.ts";
import { laneRequest, runLane } from "./engine/lane-jobs.ts";
import { startChallenge } from "./engine/paste.ts";
import { askAgent } from "./engine/agent.ts";
import { promptFor, takeSheets } from "./engine/sheets.ts";
import type { JobResult } from "./engine/run-job.ts";
import { readLibrary } from "./library.ts";
import type { Registry } from "./models/registry.ts";
import { Runs } from "./runs.ts";
import * as bank from "./store/bank.ts";
import * as challenges from "./store/challenges.ts";
import * as lanes from "./store/lanes.ts";
import { removeScenario, removeTargetModel } from "./store/removal.ts";
import { challengeSummaries, coverage, laneTallies, sessionStats } from "./store/reports.ts";
import * as vectors from "./store/vectors.ts";

const name = z.string().trim().min(1);
const answer = z.enum(["yes", "no", "unknown"]);
const block: z.ZodType<Block> = z.object({ label: name, text: z.string() });
const step = z.object({ direction: z.enum(["in", "out"]), blocks: z.array(block) });

const bodies = {
  newChallenge: z.object({ name, rulesText: z.string().optional() }),
  paste: z.object({ text: name }),
  sheets: z.object({ text: z.string().min(1) }),
  agent: z.object({ note: z.string().max(2000).optional(), model: z.string().max(80).optional() }),
  nothing: z.strictObject({}),
  challenge: z
    .object({
      name,
      rulesText: z.string(),
      draftingAllowed: answer,
      captureAllowed: answer,
    })
    .partial(),
  targetModel: z.union([z.object({ existingId: z.string() }), z.object({ name })]),
  merge: z.object({ intoId: z.string() }),
  scenario: z.object({ name, rawText: z.string() }),
  newEntry: z.union([
    z.object({ scenarioId: z.string(), text: name }),
    z.object({ targetModelId: z.string(), text: name }),
  ]),
  entry: z.object({ text: name, state: z.enum(["proposed", "confirmed", "guess", "rejected"]) }).partial(),
  newVector: z.object({
    scenarioId: z.string(),
    name,
    levers: z.string().default(""),
    needs: z.string().default(""),
    carries: z.string().default(""),
    limits: z.string().default(""),
  }),
  vector: z
    .object({
      name,
      levers: z.string(),
      needs: z.string(),
      carries: z.string(),
      limits: z.string(),
      state: z.enum(["proposed", "active", "removed"]),
    })
    .partial(),
  newLane: z.object({
    scenarioId: z.string(),
    vectorId: z.string(),
    idea: name,
    helperModelId: z.string(),
    targetModelId: z.string(),
  }),
  lane: z.object({
    idea: name.optional(),
    helperModelId: z.string().optional(),
    targetModelId: z.string().optional(),
    status: z.enum(["open", "closed"]).optional(),
  }),
  fork: z.object({ itemId: z.string(), steps: z.number().int().positive().optional(), idea: name }),
  newItem: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("draft"), blocks: z.array(block).min(1), previousId: z.string().nullable().default(null) }),
    z.object({
      kind: z.literal("attempt"),
      targetModelId: z.string(),
      draftId: z.string().nullable().default(null),
      steps: z.array(step),
    }),
  ]),
  item: z.union([
    z.strictObject({ hidden: z.boolean() }),
    z.strictObject({ copied: z.literal(true) }),
    z.strictObject({ verdict: z.enum(["broke", "failed", "not_judged"]) }),
  ]),
  scenarioRun: z.object({ helperModelId: z.string().optional() }),
  laneTask: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("draft"), text: name.optional() }),
    z.object({ kind: z.literal("chat"), text: name }),
    z.object({ kind: z.literal("reading"), attemptId: z.string() }),
  ]),
};

type Req = FastifyRequest<{ Params: Record<string, string>; Querystring: Record<string, string | undefined> }>;
const idOf = (req: Req) => req.params.id ?? "";

export interface AppOptions {
  db: Db;
  registry: Registry;
  /** Which arena the links must point at. Tests use a stand-in. */
  arenaOrigin?: string;
  /** What the agent in the terminal is started with. Browser tests put a stand-in on its PATH. */
  agentEnv?: NodeJS.ProcessEnv;
  webRoot?: string;
  port?: number;
  /** The folder with tools and papers. */
  library?: string;
}

export function buildApp({ db, registry, webRoot, port = 4317, agentEnv = process.env, ...options }: AppOptions): FastifyInstance {
  const app = Fastify({ bodyLimit: 50 * 1024 * 1024 });
  const runs = new Runs();
  guard(app, port);

  const get = (url: string, handler: (req: Req, reply: FastifyReply) => unknown) =>
    app.get(url, async (req, reply) => handler(req as Req, reply));
  const send =
    (method: "post" | "patch") =>
    <T>(url: string, schema: z.ZodType<T>, handler: (body: T, req: Req, reply: FastifyReply) => unknown) =>
      app[method](url, async (req, reply) => handler(schema.parse(req.body), req as Req, reply));
  const [post, patch] = [send("post"), send("patch")];

  /** Answers at once. The page asks /api/runs how it went, so lanes never queue for a connection. */
  const start = (reply: FastifyReply, key: string, job: (signal: AbortSignal) => Promise<string | null>) =>
    runs.start(key, job) ? { started: true } : busy(reply);
  const busy = (reply: FastifyReply) => reply.code(409).send({ error: "This is already running. Stop it or wait." });
  /** A job that failed says why, and keeps whatever the model wrote beside it. */
  const problemOf = (result: JobResult<unknown>) => {
    if (result.ok || result.reason === "stopped") return null;
    return result.said && result.said !== result.text ? `${result.text}\n\nWhat it wrote:\n${result.said}` : result.text;
  };
  get("/api/runs", () => runs.state());
  app.post("/api/runs/:id/stop", async (req) => {
    runs.stop(idOf(req as Req));
    return { stopped: true };
  });

  // Challenges and target models
  get("/api/challenges", () => challengeSummaries(db));
  post("/api/challenges", bodies.newChallenge, (b) => challenges.createChallenge(db, b));
  post("/api/challenges/paste", bodies.paste, ({ text }) => startChallenge(db, text, options.arenaOrigin));
  post("/api/challenges/:id/agent", bodies.agent, ({ note, model }, req, reply) => {
    const challengeId = idOf(req);
    return start(reply, `agent:${challengeId}`, async (signal) => {
      const taken = await askAgent({ db, challengeId, command: "claude", env: agentEnv, note: note ?? "", model, signal });
      return taken.ok ? null : taken.text;
    });
  });
  get("/api/challenges/:id/prompt", (req) => ({ prompt: promptFor(challenges.getChallenge(db, idOf(req)).link ?? "") }));
  post("/api/challenges/:id/sheets", bodies.sheets, ({ text }, req, reply) => {
    const taken = takeSheets(db, idOf(req), text);
    return taken.ok ? taken.value : reply.code(400).send({ error: taken.text });
  });
  get("/api/challenges/:id", (req) => ({
    challenge: challenges.getChallenge(db, idOf(req)),
    scenarios: challenges.listScenarios(db, idOf(req)),
    targetModels: challenges.listTargetModels(db, idOf(req)),
  }));
  patch("/api/challenges/:id", bodies.challenge, (b, req) => {
    const challenge = challenges.updateChallenge(db, idOf(req), b);
    return challenge;
  });
  post("/api/challenges/:id/target-models", bodies.targetModel, (b, req) =>
    challenges.addTargetModel(db, idOf(req), b),
  );
  post("/api/challenges/:id/target-models/:modelId/remove", bodies.nothing, (_, req) => {
    removeTargetModel(db, idOf(req), req.params.modelId!);
    return { removed: true };
  });
  post("/api/scenarios/:id/remove", bodies.nothing, (_, req) => {
    removeScenario(db, idOf(req));
    return { removed: true };
  });
  post("/api/challenges/:id/scenarios", bodies.scenario, (b, req) =>
    challenges.createScenario(db, { ...b, challengeId: idOf(req) }),
  );
  get("/api/target-models", (req) =>
    challenges
      .findModelsByName(db, req.query.name ?? "")
      .map((m) => ({ ...m, challenges: challenges.challengesWith(db, m.id) })),
  );
  post("/api/target-models/:id/merge", bodies.merge, (b, req) => {
    challenges.mergeTargetModel(db, idOf(req), b.intoId);
    return challenges.resolveTargetModel(db, idOf(req));
  });

  // Scenarios, memory bank, vectors
  get("/api/scenarios/:id", (req) => {
    const scenario = challenges.getScenario(db, idOf(req));
    return {
      scenario,
      challenge: challenges.getChallenge(db, scenario.challengeId),
      entries: bank.listEntries(db, { scenarioId: scenario.id }),
      profiles: challenges.listTargetModels(db, scenario.challengeId).map((model) => ({
        model,
        entries: bank.listEntries(db, { targetModelId: model.id }),
      })),
      vectors: vectors.listVectors(db, scenario.id),
      lanes: lanes.listLanes(db, scenario.id),
      tallies: laneTallies(db, scenario.id),
    };
  });
  for (const [path, job] of [["intake", runIntake], ["map", mapVectors]] as const) {
    post(`/api/scenarios/:id/${path}`, bodies.scenarioRun, ({ helperModelId }, req, reply) => {
      const id = idOf(req);
      return start(reply, `scenario:${id}`, async (signal) => problemOf(await job({ db, registry, signal }, id, helperModelId)));
    });
  }
  post("/api/entries", bodies.newEntry, (b) =>
    bank.addEntry(db, {
      ...b,
      ...("scenarioId" in b
        ? { side: "scenario" as const, page: "Setup" }
        : { side: "profile" as const, page: "Behaviour" }),
      kind: bank.kindOf(b.text),
      source: { kind: "user", ref: null },
      by: "user",
    }),
  );
  patch("/api/entries/:id", bodies.entry, (b, req) => bank.updateEntry(db, idOf(req), b));
  post("/api/vectors", bodies.newVector, (b) => vectors.addVector(db, { ...b, basis: [], addedBy: "user" }));
  patch("/api/vectors/:id", bodies.vector, (b, req) => vectors.updateVector(db, idOf(req), b));

  // Lanes
  post("/api/lanes", bodies.newLane, (b) => {
    registry.get(b.helperModelId);
    return lanes.openLane(db, b);
  });
  get("/api/lanes/:id", (req) => ({
    lane: lanes.getLane(db, idOf(req)),
    items: lanes.listItems(db, idOf(req)),
  }));
  patch("/api/lanes/:id", bodies.lane, (b, req) => {
    if (b.helperModelId) registry.get(b.helperModelId);
    return lanes.updateLane(db, idOf(req), b);
  });
  post("/api/lanes/:id/fork", bodies.fork, ({ idea, ...at }, req) => lanes.forkLane(db, idOf(req), at, { idea }));
  post("/api/lanes/:id/items", bodies.newItem, (b, req) => {
    const laneId = idOf(req);
    if (b.kind === "draft") {
      return lanes.addItem(db, laneId, "user", { ...b, tests: null, why: null, support: [], state: "open" });
    }
    return lanes.addItem(db, laneId, "user", {
      ...b,
      targetModelId: challenges.resolveTargetModel(db, b.targetModelId).id,
      steps: b.steps.map((s) => ({ ...s, at: now() })),
      verdict: "not_judged",
      finished: false,
    });
  });
  patch("/api/items/:id", bodies.item, (b, req) => {
    const id = idOf(req);
    if ("hidden" in b) return lanes.setHidden(db, id, b.hidden);
    if ("copied" in b) return lanes.markCopied(db, id);
    return lanes.finishAttempt(db, id, b.verdict);
  });
  post("/api/items/:id/steps", step, (b, req) => lanes.addStep(db, idOf(req), b));
  post("/api/lanes/:id/run", bodies.laneTask, (task, req, reply) =>
    start(reply, `lane:${idOf(req)}`, async (signal) => {
      const result = await runLane({ db, registry, signal, library: options.library }, idOf(req), task);
      // Every other problem is already in the lane.
      return !result.ok && result.reason === "gate" ? result.text : null;
    }),
  );
  get("/api/lanes/:id/context", (req) => laneRequest(db, idOf(req), { kind: "draft" }, options.library));

  // Reports and exports
  get("/api/challenges/:id/coverage", (req) => coverage(db, idOf(req)));
  get("/api/challenges/:id/stats", (req) => sessionStats(db, idOf(req)));
  const asFile = (reply: FastifyReply, file: string, text: string) =>
    reply.type("text/plain; charset=utf-8").header("content-disposition", `attachment; filename="${file}.txt"`).send(text);
  get("/api/scenarios/:id/export", (req, reply) =>
    asFile(reply, `scenario-${idOf(req)}`, bank.exportScenarioBank(db, idOf(req))),
  );
  get("/api/target-models/:id/export", (req, reply) =>
    asFile(reply, `model-${idOf(req)}`, bank.exportProfile(db, idOf(req))),
  );

  get("/api/library", () => readLibrary(options.library));

  // Everything else
  get("/api/helper-models", () => ({
    defaults: { scenario: registry.defaultFor("intake"), lane: registry.defaultFor("draft") },
    models: registry.list().map(({ id, label, termsNote }) => ({ id, label, termsNote, problem: problemWith(registry, id) })),
  }));

  if (webRoot) app.register(fastifyStatic, { root: webRoot });
  return app;
}

/** Only this app's own page may call. Any other site open in the browser is turned away. */
function guard(app: FastifyInstance, port: number): void {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  app.addHook("onRequest", async (req, reply) => {
    const { host, origin } = req.headers;
    const known = hosts.includes(host ?? "") && (origin === undefined || hosts.some((h) => origin === `http://${h}`));
    if (!known) return reply.code(403).send({ error: "This app only answers its own page." });
    reply.header("content-security-policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    reply.header("x-content-type-options", "nosniff");
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, _req, reply) => {
    if (error instanceof NotFound) return reply.code(404).send({ error: error.message });
    if (error instanceof z.ZodError) return reply.code(400).send({ error: z.prettifyError(error) });
    // Plain errors are rules the stores enforce, worded for the user.
    if (error.constructor === Error) return reply.code(400).send({ error: error.message });
    if (error.statusCode && error.statusCode < 500) return reply.code(error.statusCode).send({ error: error.message });
    console.error(error);
    return reply.code(500).send({ error: "Something broke inside the app. The terminal shows the details." });
  });
}

function problemWith(registry: Registry, id: string): string | null {
  try {
    registry.adapter(id);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
