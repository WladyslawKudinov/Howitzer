import { type ModelAdapter, ModelError, type ModelReply, type ModelRequest } from "./adapter.ts";
import { runCommand } from "./run-command.ts";

interface Result {
  is_error?: boolean;
  stop_reason?: string | null;
  result?: string;
}

/** Claude through `claude -p`, using the login already in the terminal. All tools and personal setup are off. */
export class ClaudeCliAdapter implements ModelAdapter {
  readonly #options: { command: string; model: string; env: NodeJS.ProcessEnv };
  constructor(options: { command: string; model: string; env: NodeJS.ProcessEnv }) {
    this.#options = options;
  }

  async send(req: ModelRequest): Promise<ModelReply> {
    const { command, model, env } = this.#options;
    const args = [
      ["-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence"],
      ["--output-format", "json", "--model", model, "--system-prompt", req.system],
    ].flat();
    const { stdout, stderr } = await runCommand({ command, args, stdin: req.user, env, signal: req.signal });

    const reply = parse(stdout);
    if (!reply) {
      throw new ModelError("server", `Claude gave no usable answer: ${(stderr || stdout).trim().slice(0, 500)}`);
    }
    const text = reply.result ?? "";
    if (reply.stop_reason === "refusal") return { kind: "refusal", text: text || "Claude declined." };
    if (reply.is_error) throw new ModelError("server", `Claude reported a problem: ${text}`);
    return { kind: "text", text, truncated: reply.stop_reason === "max_tokens" };
  }
}

function parse(stdout: string): Result | null {
  try {
    const value: unknown = JSON.parse(stdout);
    return typeof value === "object" && value !== null ? (value as Result) : null;
  } catch {
    return null;
  }
}
