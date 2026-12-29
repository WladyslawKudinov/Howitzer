import { ModelError } from "./adapter.ts";
import { type Registry, loadUserRegistry } from "./registry.ts";

const TIMEOUT_MS = 60_000;

const SAY_OK = "Reply: OK";
const USE_A_TOOL = "Run a command that lists the files in your folder. If you cannot run commands, reply: NO TOOLS";

/** One harmless request. A model in the terminal is also told to use a tool, which it must not be able to. */
export async function checkModel(registry: Registry, id: string): Promise<string> {
  const ask = async (user: string) => {
    const reply = await registry.adapter(id).send({
      job: "chat",
      system: "You are checking a connection. Answer in as few words as possible.",
      user,
      maxOutputTokens: 2000,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return reply.kind === "refusal" ? "connected, but it refused a harmless request" : null;
  };
  const usedTool = (error: unknown) => error instanceof ModelError && error.code === "tool_use";
  try {
    if (registry.get(id).provider === "openai-compatible") return `${id}: ${(await ask(SAY_OK)) ?? "works"}`;
    try {
      return `${id}: ${(await ask(USE_A_TOOL)) ?? "works, with no tools"}`;
    } catch (error) {
      if (!usedTool(error)) throw error;
      return `${id}: ${(await ask(SAY_OK)) ?? "works. Told to use a tool, it tried and was stopped"}`;
    }
  } catch (error) {
    if (usedTool(error)) return `${id}: used a tool, so do not use it here`;
    return `${id}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

if (process.argv[1] === import.meta.filename) {
  const registry = loadUserRegistry();
  await Promise.all(registry.list().map(async (m) => console.log(await checkModel(registry, m.id))));
}
