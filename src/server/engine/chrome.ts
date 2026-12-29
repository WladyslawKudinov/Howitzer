import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

/** Where Chrome usually is on a Mac. */
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const HOW_LONG_MS = 20_000;
const LOOK_AGAIN_MS = 250;

export interface ChromeInput {
  /** The address the agent will attach to, such as http://127.0.0.1:9222. */
  endpoint: string;
  /** A folder of its own, so this browser keeps its own sign-ins and never touches the user's. */
  profile: string;
  command?: string;
  env: NodeJS.ProcessEnv;
  waitMs?: number;
}

/**
 * The browser the agent drives when it is not Claude's own. It is a Chrome like any other, with a profile of its
 * own and a door open on one port, so the user signs into the arena there once and it stays signed in.
 * Returns null when it is ready, or what went wrong in one line.
 */
export async function openArenaChrome(input: ChromeInput): Promise<string | null> {
  if (await answers(input.endpoint)) return null;

  const port = new URL(input.endpoint).port || "9222";
  const command = input.command ?? CHROME;
  try {
    mkdirSync(input.profile, { recursive: true });
    const child = spawn(
      command,
      [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${input.profile}`,
        "--no-first-run",
        "--no-default-browser-check",
        "about:blank",
      ],
      { detached: true, stdio: "ignore", env: input.env },
    );
    child.unref();
    const failed = new Promise<string>((resolve) => child.once("error", (error: Error) => resolve(error.message)));
    const started = waitFor(input.endpoint, input.waitMs ?? HOW_LONG_MS);
    const problem = await Promise.race([failed, started]);
    return problem;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function waitFor(endpoint: string, waitMs: number): Promise<string | null> {
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    if (await answers(endpoint)) return null;
    await new Promise((r) => setTimeout(r, LOOK_AGAIN_MS));
  }
  return `The browser for the agent did not answer at ${endpoint}. Open it yourself, or look at what Chrome did.`;
}

async function answers(endpoint: string): Promise<boolean> {
  try {
    const res = await fetch(`${endpoint}/json/version`, { signal: AbortSignal.timeout(1_500) });
    return res.ok;
  } catch {
    return false;
  }
}
