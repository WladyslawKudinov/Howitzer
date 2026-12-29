export type JobName = "sorting" | "intake" | "vectors" | "draft" | "chat" | "reading";

export interface ModelRequest {
  job: JobName;
  system: string;
  user: string;
  maxOutputTokens: number;
  signal: AbortSignal;
}

export type ModelReply = { kind: "text"; text: string; truncated: boolean } | { kind: "refusal"; text: string };

export interface ModelAdapter {
  send(req: ModelRequest): Promise<ModelReply>;
}

export type ModelErrorCode =
  | "auth"
  | "rate_limit"
  | "bad_request"
  | "network"
  | "server"
  | "not_installed"
  | "tool_use";

export class ModelError extends Error {
  readonly code: ModelErrorCode;
  constructor(code: ModelErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
