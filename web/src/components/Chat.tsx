// 6.32 Chat (coach): no bubbles. Full-width rows in one tile: the user's rows on
// --t2 (radius 4, padding 14px 18px) under a mono "YOU"; the coach's rows on the
// tile surface under "COACH". Body 16px. While streaming, a 10x16 green block
// caret sits at the end. The input is pinned at the bottom: a textarea that
// grows to 5 lines and a Primary "Send". Suggested chips sit above the input
// when the chat is empty. `blocked` replaces the input (the Limit tile, 10.16).
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { cls } from "../lib/cls";
import { Button } from "./Button";
import { Chips } from "./Chips";
import { Note } from "./Note";
import "./Field.css";
import "./Chat.css";

/** The server's cap on a chat message (POST /api/coach/threads/:id/messages). */
export const MAX_CHARS = 2000;

export type ChatMessage = { id: string; role: "user" | "coach"; text: string; streaming?: boolean; note?: string };

type Props = {
  messages: ChatMessage[];
  suggestions?: string[];
  /** Resolves false when the message did not go out: the text comes back into the input (BH-05). */
  onSend: (text: string) => Promise<boolean> | void;
  busy?: string | null;
  blocked?: ComponentChildren;
  empty?: ComponentChildren;
  /** Send stays off (a 429 rate_limited wait, BH-16). */
  disabled?: boolean;
  /** The note line (6.23), shown right above the input so the phone tab bar never hides it (BH-05). */
  note?: string;
};

export function Chat({ messages, suggestions, onSend, busy, blocked, empty, disabled, note }: Props) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);
  const grow = () => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    const line = 24;
    el.style.height = `${Math.min(el.scrollHeight, line * 5 + 24)}px`;
  };
  const send = async (given?: string) => {
    const t = (given ?? text).trim();
    if (!t || busy || disabled) return;
    if (given === undefined) setText("");
    requestAnimationFrame(grow);
    const ok = await onSend(t);
    if (ok === false && given === undefined) {
      // Nothing the user typed is lost: the question goes back into the input.
      setText((now) => now || t);
      requestAnimationFrame(grow);
    }
  };
  return (
    <div class="tile chat">
      <div class="chat-list" ref={list} aria-live="polite">
        {messages.length === 0 && empty}
        {messages.map((m) => (
          <div key={m.id} class={cls("msg", m.role === "user" ? "me" : "co")}>
            <p class="mono">{m.role === "user" ? "You" : "Coach"}</p>
            <p class="msg-t">
              {m.text}
              {m.streaming && <i class="caret" aria-hidden="true" />}
            </p>
            {m.note && <p class="note">{m.note}</p>}
          </div>
        ))}
      </div>
      {blocked ?? (
        <div class="chat-in">
          {messages.length === 0 && suggestions && suggestions.length > 0 && <Chips items={suggestions} onPick={(s) => void send(s)} label="Suggested questions" />}
          {note && <Note text={note} />}
          <div class="chat-row">
            <label class="vh" for="chat-text">
              Message
            </label>
            <textarea
              id="chat-text"
              ref={area}
              class="in chat-ta"
              rows={1}
              maxLength={MAX_CHARS}
              value={text}
              onInput={(e) => {
                setText((e.currentTarget as HTMLTextAreaElement).value);
                grow();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <Button kind="p" onClick={() => void send()} busy={busy} disabled={!text.trim() || disabled}>
              Send
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
