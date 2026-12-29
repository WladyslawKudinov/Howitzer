import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelError } from "./adapter.ts";

const PASSED_ON = ["PATH", "HOME", "USER", "TMPDIR", "LANG", "CODEX_HOME"];
const KILL_AFTER_MS = 300;

/**
 * Runs a terminal tool in an empty folder, without a shell and without the app's keys.
 * When stopped, it settles only after the process and its children are gone.
 */
export function runCommand(input: {
  command: string;
  args: string[];
  stdin: string;
  env: NodeJS.ProcessEnv;
  /** Named one by one, so a tool is never handed the whole environment or another tool's key. */
  alsoEnv?: NodeJS.ProcessEnv;
  signal: AbortSignal;
  onLine?: (line: string) => void;
}): Promise<{ code: number; stdout: string; stderr: string }> {
  input.signal.throwIfAborted();
  const cwd = mkdtempSync(join(tmpdir(), "copilot-run-"));
  const env = {
    ...Object.fromEntries(PASSED_ON.flatMap((k) => (input.env[k] === undefined ? [] : [[k, input.env[k]]]))),
    ...input.alsoEnv,
  };

  return new Promise((resolve, reject) => {
    const child = spawn(input.command, input.args, { cwd, env, detached: true });
    let stdout = "";
    let stderr = "";
    let rest = "";
    let killTimer: NodeJS.Timeout | undefined;

    const kill = (signal: NodeJS.Signals) => {
      try {
        if (child.pid) process.kill(-child.pid, signal);
      } catch {
        // Already gone.
      }
    };
    const stop = () => {
      kill("SIGTERM");
      killTimer = setTimeout(() => kill("SIGKILL"), KILL_AFTER_MS);
    };
    const settle = (finish: () => void) => {
      clearTimeout(killTimer);
      input.signal.removeEventListener("abort", stop);
      rmSync(cwd, { recursive: true, force: true });
      finish();
    };
    input.signal.addEventListener("abort", stop, { once: true });

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (!input.onLine) return;
      const lines = (rest + chunk).split("\n");
      rest = lines.pop() ?? "";
      lines.forEach(input.onLine);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.stdin.on("error", () => {}); // The tool may exit before reading everything.
    child.on("error", (error: NodeJS.ErrnoException) =>
      settle(() =>
        reject(
          error.code === "ENOENT"
            ? new ModelError("not_installed", `The command "${input.command}" is not installed.`)
            : error,
        ),
      ),
    );
    child.on("close", (code) =>
      settle(() => {
        if (input.signal.aborted) return reject(input.signal.reason);
        if (rest) input.onLine?.(rest);
        resolve({ code: code ?? 1, stdout, stderr });
      }),
    );
    child.stdin.end(input.stdin);
  });
}
