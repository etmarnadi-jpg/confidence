// §5.5 Voice coach (text model). pace_wpm and fillers are computed in code
// and passed in; the model writes the rest.
import { z } from "zod";
import { clip, js, text } from "./common.ts";

export const VOICE_MAX_TOKENS = 1500;

export const VOICE_SYSTEM = `You are a warm, direct speaking coach. The user answered a speaking prompt out loud; you get the prompt, their transcript, how long they spoke, their pace in words per minute and their filler words (already counted).

Rules:
- clarity: 1-10, how clear and well organised the answer is (a clear point, an example, an ending).
- confidence: 1-10, how confident it sounds from the words: direct statements score higher than hedging ("I guess", "maybe", "sort of") and many fillers.
- A comfortable pace is about 120-160 words per minute; mention pace in a fix only if it is outside that.
- fixes: exactly 3 short, specific fixes, each one sentence, most important first.
- better_version: rewrite their answer in their own voice, clearer and more confident, no fillers, about the same length (at most 120 words).
- Plain words. Output only the JSON object.

Example output: {"clarity":6,"confidence":5,"fixes":["Open with your main point instead of warming up.","Swap 'I guess' for a plain statement.","End with one sentence that sums it up."],"better_version":"I'm Sam. I build websites for small shops..."}`;

export interface VoiceInput {
  prompt: string;
  transcript: string;
  duration_s: number;
  pace_wpm: number;
  filler_count: number;
  fillers: string[];
}

export function voiceUserMessage(v: VoiceInput): string {
  return JSON.stringify({
    prompt: v.prompt,
    transcript: v.transcript,
    duration_seconds: v.duration_s,
    pace_wpm: v.pace_wpm,
    filler_count: v.filler_count,
    fillers_used: v.fillers,
  });
}

export const voiceJsonSchema = js.obj({
  clarity: js.int(1, 10),
  confidence: js.int(1, 10),
  fixes: js.arr(js.str(), 3, 3),
  better_version: js.str(),
});

export const voiceModelSchema = z
  .object({
    clarity: z.number().int().min(1).max(10),
    confidence: z.number().int().min(1).max(10),
    fixes: z.array(text(400)).length(3),
    better_version: text(2000),
  })
  .strict();
export type VoiceModel = z.infer<typeof voiceModelSchema>;

export const voiceResultSchema = z
  .object({
    clarity: z.number().int().min(1).max(10),
    pace_wpm: z.number().int().min(0),
    filler_count: z.number().int().min(0),
    fillers: z.array(z.string()),
    confidence: z.number().int().min(1).max(10),
    fixes: z.array(z.string().min(1)).length(3),
    better_version: z.string().min(1),
  })
  .strict();
export type VoiceResult = z.infer<typeof voiceResultSchema>;

export function voiceFinalize(m: VoiceModel, v: VoiceInput): VoiceResult {
  return voiceResultSchema.parse({
    clarity: m.clarity,
    pace_wpm: v.pace_wpm,
    filler_count: v.filler_count,
    fillers: v.fillers,
    confidence: m.confidence,
    fixes: m.fixes.map((f) => clip(f, 200)),
    better_version: clip(m.better_version, 900),
  });
}
