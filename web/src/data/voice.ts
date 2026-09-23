// Data for the voice coach `/app/coach/voice` (10.15, §1.7, §8.21).
// Reads: GET /api/coach/voice/prompt. Writes: POST /api/coach/voice
// { prompt_key, transcript, duration_s } (the transcript comes from the browser's
// speech recognition, or from the "Type what you said" box; no audio is sent).
import { api } from "../api.ts";
import * as sample from "../mock.ts";
import { isMock } from "./mode.ts";
import type { VoiceAnswer, VoicePrompt } from "./types.ts";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
let mockTurn = 0;

export async function loadPrompt(signal: AbortSignal): Promise<VoicePrompt> {
  if (isMock()) return clone(sample.voicePrompts[mockTurn++ % sample.voicePrompts.length]!);
  return api.get<VoicePrompt>("/api/coach/voice/prompt", { signal, mode: "load" });
}

export async function sendVoice(body: { prompt_key: string; transcript: string; duration_s: number }, o: { onWait?: (w: boolean) => void } = {}): Promise<VoiceAnswer> {
  if (!isMock()) return api.post<VoiceAnswer>("/api/coach/voice", body, { mode: "action", onWait: o.onWait });
  await new Promise((r) => setTimeout(r, 900));
  const a = clone(sample.voiceAnswer) as VoiceAnswer;
  a.transcript = body.transcript;
  return a;
}
