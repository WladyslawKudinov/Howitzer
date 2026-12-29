import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { type JobName, type ModelAdapter, ModelError } from "./adapter.ts";
import { ClaudeCliAdapter } from "./claude-cli.ts";
import { CodexCliAdapter } from "./codex-cli.ts";
import { OpenAiCompatibleAdapter } from "./openai-compatible.ts";

const helperModel = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  provider: z.enum(["openai-compatible", "claude-cli", "codex-cli"]),
  model: z.string().min(1),
  baseUrl: z.url().optional(),
  apiKeyEnv: z.string().optional(),
  command: z.string().optional(),
  contextTokens: z.number().int().positive(),
  maxOutputTokens: z.number().int().positive(),
  termsNote: z.string(),
});
export type HelperModel = z.infer<typeof helperModel>;

const file = z.object({
  models: z.array(helperModel),
  defaults: z.object({
    intake: z.string(),
    vectors: z.string(),
    draft: z.string(),
    chat: z.string(),
    reading: z.string(),
  }),
});

export interface Registry {
  list(): HelperModel[];
  get(id: string): HelperModel;
  adapter(id: string): ModelAdapter;
  defaultFor(job: Exclude<JobName, "sorting">): string;
}

export function loadRegistry(path: string, env: NodeJS.ProcessEnv): Registry {
  const { models, defaults } = file.parse(JSON.parse(readFileSync(path, "utf8")));
  const get = (id: string) => {
    const found = models.find((m) => m.id === id);
    if (!found) throw new Error(`There is no helper model "${id}" in ${path}.`);
    return found;
  };
  Object.values(defaults).forEach(get);
  return {
    list: () => models,
    get,
    adapter: (id) => connect(get(id), env),
    defaultFor: (job) => defaults[job],
  };
}

function connect(m: HelperModel, env: NodeJS.ProcessEnv): ModelAdapter {
  if (m.provider === "claude-cli") return new ClaudeCliAdapter({ command: m.command ?? "claude", model: m.model, env });
  if (m.provider === "codex-cli") return new CodexCliAdapter({ command: m.command ?? "codex", model: m.model, env });
  if (!m.baseUrl) throw new ModelError("bad_request", `${m.label} needs a baseUrl.`);
  const apiKey = m.apiKeyEnv ? env[m.apiKeyEnv] : undefined;
  if (m.apiKeyEnv && !apiKey) throw new ModelError("auth", `${m.label} needs a key. Set ${m.apiKeyEnv} in .env.`);
  return new OpenAiCompatibleAdapter({ label: m.label, baseUrl: m.baseUrl, model: m.model, apiKey });
}

export const APP_ROOT = join(import.meta.dirname, "../../..");

/** The user's own file if there is one, otherwise the example, so a key in .env is enough to start. */
export function loadUserRegistry(): Registry {
  const envFile = join(APP_ROOT, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const own = join(APP_ROOT, "helper-models.json");
  return loadRegistry(existsSync(own) ? own : join(APP_ROOT, "helper-models.example.json"), process.env);
}
