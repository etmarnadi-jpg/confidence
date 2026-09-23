// Data for the coach chat `/app/coach/chat` (10.16, §1.8).
// Reads: GET /api/coach/threads (the latest thread), GET .../:id/messages,
// GET /api/coach/suggestions. Writes: POST /api/coach/threads, POST
// /api/coach/threads/:id/messages (an event stream: delta… done).
//
// What the screen showed is also kept in memory for the visit (`kept`), so a reply
// cut off by leaving the page is still there, with "Stopped.", when you come back.
import { api, stream, type StreamEvent } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { Thread, ThreadMessage } from "./types.ts";

export type Line = { id: string; role: "user" | "coach"; text: string; streaming?: boolean; note?: string };
export type ChatData = { thread: Thread | null; lines: Line[]; suggestions: string[] };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function toLines(items: ThreadMessage[]): Line[] {
  return items.map((m) => ({ id: m.id, role: m.role === "user" ? "user" : "coach", text: m.content }));
}

// ------------------------------------------------------------------ the visit's copy

let kept: { thread: Thread | null; lines: Line[] } | null = null;

/** Keeps what the screen shows (a stopped reply included) for this visit. */
export function keep(thread: Thread | null, lines: Line[]) {
  kept = { thread, lines: lines.map((l) => ({ ...l })) };
}
export function forget() {
  kept = null;
}

// ------------------------------------------------------------------ mock store

let mockThreads: Array<{ thread: Thread; messages: ThreadMessage[] }> | null = null;
let seq = 0;
function mt() {
  if (!mockThreads) mockThreads = [{ thread: clone(sample.chatThread), messages: clone(sample.chatMessages) }];
  return mockThreads;
}

// ------------------------------------------------------------------ load

/** The latest thread and its messages; what this visit showed wins (a stopped reply). */
export async function loadChat(signal: AbortSignal): Promise<ChatData> {
  const o = { signal, mode: "load" as const };
  let suggestions: string[];
  let thread: Thread | null;
  let items: ThreadMessage[] = [];
  if (isMock()) {
    suggestions = clone(sample.chatSuggestions);
    const t = mt()[0] ?? null;
    thread = t ? clone(t.thread) : null;
    items = t ? clone(t.messages) : [];
  } else {
    const [s, threads] = await Promise.all([api.get<{ items: string[] }>("/api/coach/suggestions", o), api.get<{ items: Thread[] }>("/api/coach/threads?limit=1", o)]);
    suggestions = s.items;
    thread = threads.items[0] ?? null;
    if (thread) items = (await api.get<{ items: ThreadMessage[] }>(`/api/coach/threads/${thread.id}/messages?limit=200`, o)).items;
  }
  if (kept && (kept.thread?.id ?? null) === (thread?.id ?? null)) return { thread, lines: kept.lines.map((l) => ({ ...l })), suggestions };
  if (kept && !kept.thread && kept.lines.length === 0) return { thread: null, lines: [], suggestions };
  return { thread, lines: toLines(items), suggestions };
}

export async function newThread(): Promise<Thread> {
  if (!isMock()) return (await api.post<{ thread: Thread }>("/api/coach/threads", {}, { mode: "action" })).thread;
  const thread: Thread = { id: `t-new${++seq}`, title: null, last_message_at: null, created_at: new Date().toISOString() };
  mt().unshift({ thread, messages: [] });
  return clone(thread);
}

/**
 * Sends one message and streams the answer (§1.8). Throws ApiFailure when the
 * answer is not a 200 event stream, AbortError when `signal` aborts.
 */
export async function ask(threadId: string, content: string, onEvent: (e: StreamEvent) => void, o: { signal: AbortSignal; onWait?: (w: boolean) => void }): Promise<void> {
  if (!isMock()) {
    await stream(`/api/coach/threads/${threadId}/messages`, { content }, onEvent, { signal: o.signal, onWait: o.onWait });
    return;
  }
  const t = mt().find((x) => x.thread.id === threadId);
  const now = new Date().toISOString();
  t?.messages.push({ id: `mu${++seq}`, role: "user", content, tokens: null, created_at: now });
  if (t && !t.thread.title) t.thread.title = content.slice(0, 60);
  const words = sample.chatReply.split(/(?<= )/);
  let text = "";
  for (let i = 0; i < words.length; i += 3) {
    await new Promise<void>((res, rej) => {
      const tm = setTimeout(res, 120);
      o.signal.addEventListener("abort", () => {
        clearTimeout(tm);
        rej(new DOMException("Aborted", "AbortError"));
      });
    });
    const piece = words.slice(i, i + 3).join("");
    text += piece;
    onEvent({ event: "delta", data: { text: piece } });
  }
  const id = `ma${++seq}`;
  t?.messages.push({ id, role: "assistant", content: text, tokens: 40, created_at: new Date().toISOString() });
  onEvent({ event: "done", data: { content: text, message_id: id, user_message_id: `mu${seq}`, thread_id: threadId } });
}
