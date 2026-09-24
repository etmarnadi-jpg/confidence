// 10.16 Chat `/app/coach/chat` (§1.8, 6.32). The chat component fills the view
// height between the header and the bottom bar. Empty: the section head "Ask the
// coach" and six suggested chips. A daily limit: the Limit tile replaces the input;
// the coach offline (after one retry): the Coach-offline tile with "Try again".
// Streaming: the reply grows as the deltas come, with the green caret. Leaving the
// page mid-answer aborts the stream; the partial answer is kept for the visit and
// shows with "Stopped." when you come back (data/chat.ts).
// Above the chat: the thread's title and a Quiet "New chat".
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiFailure, failureOf, type Failure } from "../api";
import { Button } from "../components/Button";
import { Chat, type ChatMessage } from "../components/Chat";
import { Note } from "../components/Note";
import { Sk, StateTile } from "../components/StateTile";
import { ask, keep, loadChat, newThread, type ChatData, type Line } from "../data/chat";
import { DEV_SWITCHES, forcedState } from "../data/mode";
import type { Thread } from "../data/types";
import { useData } from "../data/use";
import { DataView } from "../data/view";
import { chatSuggestions } from "../mock";
import { plain } from "../lib/coach";
import { useTitle } from "../router";
import { AppShell } from "../shell/AppShell";
import { clean } from "../text";
import "./CoachChat.css";
import { useWait } from "../lib/wait";

const skeleton = (
  <div class="sk-set">
    <Sk w="60px" h={12} />
    <Sk w="70%" />
    <Sk w="60px" h={12} />
    <Sk w="90%" />
    <Sk w="80%" />
  </div>
);

/** A forced ?state=empty: a new chat (no thread yet) with the six suggestions. */
const EMPTY: ChatData = { thread: null, lines: [], suggestions: chatSuggestions };

export function CoachChat({ search }: { search: string }) {
  useTitle("Chat");
  const forced = forcedState(search);
  // limit and coach are drawn inside the chat (they replace the input), so the
  // data view only takes the other forced states.
  const viewSearch = forced === "limit" || forced === "coach" ? "" : search;
  const [round, setRound] = useState(0);
  const { view, retry } = useData<ChatData>(`chat-${round}`, (signal) => loadChat(signal), viewSearch);
  return (
    <AppShell area="/app/coach">
      <div class="cc">
        <DataView view={view} retry={retry} skeleton={skeleton} limitSample={{ metric: "chat", limit: 60 }} emptyData={DEV_SWITCHES ? EMPTY : undefined}>
          {(d) => <ChatView d={d} forced={forced === "limit" || forced === "coach" ? forced : null} onNew={() => setRound((n) => n + 1)} />}
        </DataView>
      </div>
    </AppShell>
  );
}

function ChatView({ d, forced, onNew }: { d: ChatData; forced: "limit" | "coach" | null; onNew: () => void }) {
  const [thread, setThread] = useState<Thread | null>(d.thread);
  const [lines, setLines] = useState<Line[]>(d.lines);
  const [busy, setBusy] = useState<string | null>(null);
  const [block, setBlock] = useState<Failure | null>(forced === "limit" ? { kind: "limit", metric: "chat", limit: 60 } : forced === "coach" ? { kind: "coach" } : null);
  const [note, setNote] = useState("");
  const wait = useWait();
  const ctl = useRef<AbortController | null>(null);
  // The latest thread and lines, for the unmount clean-up and for `keep`.
  const cur = useRef({ thread, lines });
  cur.current = { thread, lines };

  // Leaving the page aborts the stream; the reply so far stays, with "Stopped."
  useEffect(
    () => () => {
      const c = ctl.current;
      if (!c) return;
      c.abort();
      const { thread: t, lines: ls } = cur.current;
      keep(
        t,
        ls.map((l) => (l.streaming ? { ...l, streaming: false, note: "Stopped." } : l)),
      );
    },
    [],
  );

  const update = (fn: (ls: Line[]) => Line[]) => {
    setLines((ls) => {
      const next = fn(ls);
      cur.current = { thread: cur.current.thread, lines: next };
      keep(cur.current.thread, next);
      return next;
    });
  };

  /** False when nothing was said (the Chat puts the text back into the input). */
  const send = async (content: string): Promise<boolean> => {
    if (busy) return false;
    setNote("");
    setBusy("Sending");
    let t = thread;
    const uid = `u${Date.now()}`;
    const cid = `c${Date.now()}`;
    try {
      if (!t) t = await newThread();
      // The server titles a thread from its first message; show the same at once.
      if (!t.title) t = { ...t, title: content };
      setThread(t);
      cur.current = { thread: t, lines: cur.current.lines };
      update((ls) => [...ls, { id: uid, role: "user", text: content }, { id: cid, role: "coach", text: "", streaming: true }]);
      const c = new AbortController();
      ctl.current = c;
      let doneSeen = false;
      await ask(
        t.id,
        content,
        (ev) => {
          if (ev.event === "delta") update((ls) => ls.map((l) => (l.id === cid ? { ...l, text: l.text + ev.data.text } : l)));
          else if (ev.event === "done") {
            doneSeen = true;
            update((ls) => ls.map((l) => (l.id === cid ? { ...l, id: ev.data.message_id || cid, text: ev.data.content, streaming: false } : l)));
          } else if (ev.event === "error") {
            doneSeen = true;
            update((ls) => ls.map((l) => (l.id === cid ? { ...l, streaming: false, note: clean(ev.data.message) || "The coach stopped half way. Try again." } : l)));
          }
        },
        { signal: c.signal, onWait: (w) => setBusy(w ? "Waiting" : "Sending") },
      );
      if (!doneSeen) update((ls) => ls.map((l) => (l.id === cid ? { ...l, streaming: false, note: "Stopped." } : l)));
      ctl.current = null;
      return true;
    } catch (e) {
      ctl.current = null;
      if ((e as { name?: string })?.name === "AbortError") return true;
      const ui = failureOf(e);
      wait.hold(ui);
      // Nothing was said: the question and the empty reply come back off the screen.
      if (e instanceof ApiFailure) update((ls) => ls.filter((l) => l.id !== uid && l.id !== cid));
      else update((ls) => ls.map((l) => (l.id === cid ? { ...l, streaming: false, note: "Stopped." } : l)));
      if (ui.kind === "limit" || ui.kind === "coach" || ui.kind === "offline") setBlock(ui);
      else if (ui.kind === "note" || ui.kind === "fields") setNote(ui.text);
      else if (ui.kind === "error") setNote(ui.text ?? "That did not load. Your data is safe.");
      return !(e instanceof ApiFailure);
    } finally {
      setBusy(null);
    }
  };

  const fresh = () => {
    if (busy) return;
    keep(null, []);
    onNew();
  };

  const shown: ChatMessage[] = lines.map((l) => ({ id: l.id, role: l.role, text: l.role === "coach" ? plain(l.text) : l.text, streaming: l.streaming, note: l.note }));
  const blocked = block ? (
    block.kind === "limit" ? (
      <StateTile kind="limit" limit={{ metric: block.metric || "chat", limit: block.limit }} />
    ) : block.kind === "offline" ? (
      <StateTile kind="offline" onRetry={() => setBlock(null)} />
    ) : (
      <StateTile kind="coach" onRetry={() => setBlock(null)} />
    )
  ) : undefined;

  return (
    <>
      <div class="cc-bar">
        <h1 class="mono cc-title">{thread?.title ? clean(thread.title) : "Chat with the coach"}</h1>
        <Button kind="q" disabled={!!busy || (!thread && !lines.length)} onClick={fresh}>
          New chat
        </Button>
      </div>
      <div class="cc-box">
        <Chat
          messages={shown}
          suggestions={d.suggestions.slice(0, 6)}
          onSend={send}
          disabled={wait.waiting}
          note={block ? undefined : note}
          busy={busy}
          blocked={blocked}
          empty={
            <div class="sh cc-empty">
              <h2>Ask the coach</h2>
              <p>About your plan, your week, food, training or talking to people.</p>
            </div>
          }
        />
      </div>
    </>
  );
}
