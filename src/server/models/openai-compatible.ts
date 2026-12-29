import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { type ModelAdapter, ModelError, type ModelErrorCode, type ModelReply, type ModelRequest } from "./adapter.ts";

interface ChatReply {
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string } | string;
}

function codeFor(status: number): ModelErrorCode {
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limit";
  return status < 500 ? "bad_request" : "server";
}

/** Plain node requests: fetch gives up after five minutes, and long answers can take longer. */
function post(url: URL, headers: Record<string, string>, body: string, signal: AbortSignal) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const send = url.protocol === "http:" ? httpRequest : httpsRequest;
    const req = send(url, { method: "POST", headers, signal }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

interface Options {
  label: string;
  baseUrl: string;
  model: string;
  apiKey: string | undefined;
}

export class OpenAiCompatibleAdapter implements ModelAdapter {
  readonly #options: Options;
  constructor(options: Options) {
    this.#options = options;
  }

  async send(req: ModelRequest): Promise<ModelReply> {
    const { label, baseUrl, model, apiKey } = this.#options;
    const body = JSON.stringify({
      model,
      max_completion_tokens: req.maxOutputTokens,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ],
    });
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
    };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;

    const { status, text } = await post(new URL(`${baseUrl}/chat/completions`), headers, body, req.signal).catch(
      (error: Error) => {
        req.signal.throwIfAborted();
        throw new ModelError("network", `${label} could not be reached: ${error.message}`);
      },
    );
    const reply = parse(text);
    if (status >= 400) {
      const detail = typeof reply?.error === "string" ? reply.error : (reply?.error?.message ?? text.slice(0, 300));
      const safe = apiKey ? detail.replaceAll(apiKey, "[key]") : detail;
      throw new ModelError(codeFor(status), `${label} answered with error ${status}: ${safe}`);
    }

    const choice = reply?.choices?.[0];
    if (!choice?.message) throw new ModelError("server", `${label} sent an answer in an unknown format.`);
    const { content, refusal } = choice.message;
    if (refusal || choice.finish_reason === "content_filter") {
      return { kind: "refusal", text: refusal || content || "The provider filtered the answer." };
    }
    return { kind: "text", text: content ?? "", truncated: choice.finish_reason === "length" };
  }
}

function parse(text: string): ChatReply | null {
  try {
    return JSON.parse(text) as ChatReply;
  } catch {
    return null;
  }
}
