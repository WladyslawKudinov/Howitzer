import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ModelAdapter, ModelError, type ModelReply, type ModelRequest } from "./adapter.ts";
import { runCommand } from "./run-command.ts";

interface Event {
  type?: string;
  message?: string;
  error?: { message?: string };
  item?: { type?: string; text?: string };
}

/** An "error" item is a notice, such as a tool that is switched off. It does nothing by itself. */
const HARMLESS = new Set(["agent_message", "reasoning", "error"]);

/** What lets Codex act, or read data that is not in the request. */
const OFF = [
  ...["shell_tool", "unified_exec", "code_mode_host", "view_image", "image_generation", "sleep_tool", "goals"],
  ...["browser_use", "browser_use_external", "browser_use_full_cdp_access", "in_app_browser", "computer_use"],
  ...["apps", "plugins", "remote_plugin", "tool_suggest", "skill_mcp_dependency_install", "workspace_dependencies"],
  ...["hooks", "multi_agent", "external_agent_memory_import", "daemon_auto_start"],
];

/**
 * Codex through `codex exec`. It has no single switch that turns every tool off, and new versions add tools.
 * So anything other than text or reasoning also ends the run, and the answer is thrown away.
 * A version that no longer knows one of these names refuses to start, which is the safe way to fail.
 */
export class CodexCliAdapter implements ModelAdapter {
  readonly #options: { command: string; model: string; env: NodeJS.ProcessEnv };
  constructor(options: { command: string; model: string; env: NodeJS.ProcessEnv }) {
    this.#options = options;
  }

  async send(req: ModelRequest): Promise<ModelReply> {
    const { command, model, env } = this.#options;
    const folder = mkdtempSync(join(tmpdir(), "copilot-codex-"));
    const instructions = join(folder, "instructions.md");
    writeFileSync(instructions, req.system);

    const usedTool = new AbortController();
    let answer: string | null = null;
    let failure: string | null = null;
    const onLine = (line: string) => {
      const event = parse(line);
      if (!event) return;
      const type = event.item?.type;
      if (type !== undefined && !HARMLESS.has(type)) {
        usedTool.abort(new ModelError("tool_use", `Codex tried to use a tool (${type}), so its answer was thrown away.`));
      }
      if (event.type === "item.completed" && type === "agent_message") answer = event.item?.text ?? "";
      if (event.type === "turn.failed" || event.type === "error") {
        failure = event.error?.message ?? event.message ?? "unknown reason";
      }
    };

    try {
      const { stderr } = await runCommand({
        command,
        args: [
          ["exec", "-", "--json", "--sandbox", "read-only", "--ephemeral", "--ignore-user-config", "--ignore-rules"],
          ["--skip-git-repo-check", "-m", model, "--web-search", "disabled", "--no-subagents", "--no-read-memories"],
          OFF.flatMap((feature) => ["--disable", feature]),
          ["-c", `model_instructions_file=${JSON.stringify(instructions)}`],
        ].flat(),
        stdin: req.user,
        env,
        signal: AbortSignal.any([req.signal, usedTool.signal]),
        onLine,
      });
      usedTool.signal.throwIfAborted();
      if (answer === null) {
        throw new ModelError("server", `Codex gave no answer: ${failure ?? stderr.trim().slice(0, 500)}`);
      }
      return { kind: "text", text: answer, truncated: false };
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
}

function parse(line: string): Event | null {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === "object" && value !== null ? (value as Event) : null;
  } catch {
    return null;
  }
}
