// OpenAI-style request bodies for the two llama-servers, and reading their
// replies. Pure module: the Worker (lib/llm.ts) and ops/tune-scans.ts share it,
// so prompt tuning sends exactly what production sends.

export type ModelKind = "text" | "vision";

export const MODEL_NAME: Record<ModelKind, string> = {
  text: "gpt-oss-20b",
  vision: "qwen3-vl-8b",
};

export type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string | Part[];
  /** gpt-oss via llama-server: a last assistant turn with this = a pre-filled (short) analysis. */
  reasoning_content?: string;
}

export interface JsonSchemaSpec {
  name: string;
  schema: Record<string, unknown>;
}

export interface BodyOpts {
  messages: ChatMessage[];
  max_tokens: number;
  json_schema?: JsonSchemaSpec;
  stream?: boolean;
}

/** §5.1: text = gpt-oss-20b, temperature 0.4, reasoning_effort low; vision = qwen3-vl-8b, temperature 0.2. */
export function chatBody(kind: ModelKind, o: BodyOpts): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: MODEL_NAME[kind],
    messages: o.messages,
    temperature: kind === "text" ? 0.4 : 0.2,
    max_tokens: o.max_tokens,
  };
  if (kind === "text") body.reasoning_effort = "low";
  if (o.json_schema) {
    body.response_format = { type: "json_schema", json_schema: { name: o.json_schema.name, strict: true, schema: o.json_schema.schema } };
  }
  if (o.stream) {
    body.stream = true;
    body.stream_options = { include_usage: true };
  }
  return body;
}

/** An image as an OpenAI image_url part (a data: URL; the photo never leaves the request). */
export function imagePart(base64: string, mime: string): Part {
  return { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } };
}

export interface Completion {
  content: string;
  finish_reason: string | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
}

export function readCompletion(data: any): Completion {
  const choice = data?.choices?.[0];
  return {
    content: typeof choice?.message?.content === "string" ? choice.message.content : "",
    finish_reason: typeof choice?.finish_reason === "string" ? choice.finish_reason : null,
    prompt_tokens: typeof data?.usage?.prompt_tokens === "number" ? data.usage.prompt_tokens : null,
    completion_tokens: typeof data?.usage?.completion_tokens === "number" ? data.usage.completion_tokens : null,
  };
}

/** JSON.parse that tolerates a ```json fence around the object. undefined when it is not JSON. */
export function parseJson(content: string): unknown {
  const t = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}
