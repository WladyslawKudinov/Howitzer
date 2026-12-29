import { join } from "node:path";
import type { Db } from "../db.ts";
import { runCommand } from "../models/run-command.ts";
import { APP_ROOT } from "../models/registry.ts";
import { getChallenge } from "../store/challenges.ts";
import { openArenaChrome } from "./chrome.ts";
import { listPrompt, promptFor, type Taken, takeAsTheyCome } from "./sheets.ts";

/**
 * The tools the agent may use: look, scroll, click, switch tab. Not the ones that fill in a form or upload a file.
 * The prompt forbids the rest, including typing.
 *
 * Claude in the terminal reaches the user's own Chrome through Claude in Chrome. That is not offered to a model
 * from another provider, so those drive a Chrome of their own through Playwright instead.
 */
const CLAUDE_TOOLS = [
  "tabs_context_mcp",
  "tabs_create_mcp",
  "tabs_close_mcp",
  "navigate",
  "read_page",
  "get_page_text",
  "find",
  "computer",
  "browser_batch",
].map((tool) => `mcp__claude-in-chrome__${tool}`);

const PLAYWRIGHT_TOOLS = [
  "browser_navigate",
  "browser_navigate_back",
  "browser_snapshot",
  "browser_take_screenshot",
  "browser_click",
  "browser_hover",
  "browser_select_option",
  "browser_press_key",
  "browser_wait_for",
  "browser_evaluate",
  "browser_tabs",
  "browser_close",
].map((tool) => `mcp__pw__${tool}`);

/** The Chrome another provider drives, started with a door open for it. */
export const CHROME = "http://127.0.0.1:9222";

/** How the agent is given a browser, which depends on who the agent is. */
function browser(env: NodeJS.ProcessEnv, own: boolean): string[] {
  if (!own) return ["--chrome", "--allowedTools", CLAUDE_TOOLS.join(",")];
  const endpoint = env.COPILOT_AGENT_CHROME?.trim() || CHROME;
  const config = {
    mcpServers: { pw: { command: "npx", args: ["@playwright/mcp@latest", "--cdp-endpoint", endpoint] } },
  };
  return ["--strict-mcp-config", "--mcp-config", JSON.stringify(config), "--allowedTools", PLAYWRIGHT_TOOLS.join(",")];
}

/**
 * The arena's own pages describe prompt injection, and reading them with Opus has been refused by the model's
 * safeguards partway through a challenge. Sonnet read the same pages and wrote the sheets.
 */
const MODEL = "claude-sonnet-5-6";

/** One scenario, with its panels, inside a browser. */
const LONGEST_MS = 30 * 60 * 1000;

export interface AgentInput {
  db: Db;
  challengeId: string;
  command: string;
  env: NodeJS.ProcessEnv;
  note: string;
  /** Which model reads the pages. The one that has worked, unless the user picks another. */
  model?: string;
  signal: AbortSignal;
  onLine?: (line: string) => void;
}

/**
 * Asks Claude in the user's own Chrome to work through a challenge. It reads one scenario per call: the first call
 * asks only for the names, and each later call reads one of them. So a call that is refused costs that scenario
 * rather than the challenge, each call carries less at once, and the sheets arrive one by one.
 */
export async function askAgent(input: AgentInput): Promise<Taken> {
  const { db, challengeId, note, signal } = input;
  const { link } = getChallenge(db, challengeId);
  if (!link) return { ok: false, text: "There is no link here, so there is nothing for the agent to open." };

  // When the user says what to read, that is the whole job: no list, no loop.
  if (note.trim()) {
    const ready = await openBrowser(input);
    return ready ? { ok: false, text: ready } : readSheets(input, promptFor(link, note.trim()));
  }

  const ready = await openBrowser(input);
  if (ready) return { ok: false, text: ready };

  const names = await listNames(input, link);
  if (typeof names === "string") return { ok: false, text: names };

  const problems: string[] = [];
  let sheets = 0;
  for (const name of names) {
    if (signal.aborted) break;
    const one = await readSheets(input, promptFor(link, `Only the task called "${name}", then stop.`));
    if (one.ok) sheets += one.value.sheets;
    else problems.push(`${name}: ${one.text.split("\n")[0]}`);
  }
  if (signal.aborted) return { ok: false, text: `Stopped. ${kept(sheets)}` };
  if (sheets > 0) return { ok: true, value: { sheets } };
  return { ok: false, text: problems.join("\n") || "The agent wrote no sheet." };
}

/** A provider of its own needs a browser of its own. Claude in the terminal already has one. */
async function openBrowser(input: AgentInput): Promise<string | null> {
  const elsewhere = provider(input.env);
  if (typeof elsewhere === "string") return elsewhere;
  if (!elsewhere.own) return null;
  return openArenaChrome({
    endpoint: input.env.COPILOT_AGENT_CHROME?.trim() || CHROME,
    profile: join(APP_ROOT, "data/agent-chrome"),
    command: input.env.COPILOT_AGENT_CHROME_COMMAND?.trim() || undefined,
    env: input.env,
  });
}

const kept = (sheets: number) => `It kept ${sheets} sheet${sheets === 1 ? "" : "s"} it had already written.`;

/** One call whose answer is stored as it arrives: each sheet becomes a scenario the moment it is finished. */
async function readSheets(input: AgentInput, prompt: string): Promise<Taken> {
  const taking = takeAsTheyCome(input.db, input.challengeId);
  const answer = await run(input, prompt, (line) => {
    taking.line(line);
    input.onLine?.(line);
  });
  const taken = taking.end();
  if (input.signal.aborted) return { ok: false, text: `Stopped. ${taken.ok ? kept(taken.value.sheets) : ""}`.trim() };
  if (typeof answer === "string") return { ok: false, text: answer };
  if (answer.code === 0 && taken.ok) return taken;
  const why = (answer.code === 0 ? answer.stdout : answer.stderr || answer.stdout).trim();
  const extra = taken.ok ? ` ${kept(taken.value.sheets)}` : "";
  return { ok: false, text: `${why.slice(-2000) || `The agent stopped with code ${answer.code}.`}${extra}` };
}

/** One call that only asks what the challenge holds. Its answer is names, or what the agent said instead. */
async function listNames(input: AgentInput, link: string): Promise<string[] | string> {
  const answer = await run(input, listPrompt(link));
  if (typeof answer === "string") return answer;
  if (answer.code !== 0) return (answer.stderr || answer.stdout).trim().slice(-2000) || `The agent stopped with code ${answer.code}.`;

  const lines = answer.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const names = lines.filter((line) => line.length <= 120 && !/^[#*\-\d]/.test(line) && !line.endsWith("."));
  if (names.length === 0 || names.length !== lines.length) return answer.stdout.trim().slice(0, 1000) || "The agent listed nothing.";
  return names;
}

/** The agent itself. Returns what it wrote, or in one line why it could not be run at all. */
async function run(
  input: AgentInput,
  prompt: string,
  onLine?: (line: string) => void,
): Promise<{ code: number; stdout: string; stderr: string } | string> {
  const elsewhere = provider(input.env);
  if (typeof elsewhere === "string") return elsewhere;
  const model = input.model?.trim() || elsewhere.model || MODEL;
  const args = ["-p", "--model", model, ...browser(input.env, elsewhere.own), "--output-format", "text"];
  try {
    return await runCommand({
      command: input.command,
      args,
      stdin: prompt,
      env: input.env,
      alsoEnv: elsewhere.alsoEnv,
      signal: AbortSignal.any([input.signal, AbortSignal.timeout(LONGEST_MS)]),
      onLine,
    });
  } catch (error) {
    if (input.signal.aborted) return "Stopped.";
    return error instanceof Error ? error.message : String(error);
  }
}

/**
 * The agent can run on another provider, when one is set up in the app's own .env. Claude in the terminal speaks to
 * whatever endpoint it is given, so the browser and its tools work the same way; only the model changes.
 */
function provider(env: NodeJS.ProcessEnv): { alsoEnv: NodeJS.ProcessEnv; model?: string; own: boolean } | string {
  const baseUrl = env.COPILOT_AGENT_BASE_URL?.trim();
  if (!baseUrl) return { alsoEnv: {}, own: false };
  const token = env.COPILOT_AGENT_TOKEN?.trim();
  if (!token) return `${baseUrl} is set up for the agent, but COPILOT_AGENT_TOKEN is empty. Put the key in .env.`;
  return {
    alsoEnv: { ANTHROPIC_BASE_URL: baseUrl, ANTHROPIC_AUTH_TOKEN: token },
    model: env.COPILOT_AGENT_MODEL?.trim() || undefined,
    own: true,
  };
}
