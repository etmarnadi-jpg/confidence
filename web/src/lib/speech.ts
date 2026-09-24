// Voice in the browser (FULL-BUILD-SPEC §1.7). The transcript comes from the
// browser's SpeechRecognition (or webkitSpeechRecognition); the level bar reads the
// microphone through a local AnalyserNode. No audio leaves the page through the app:
// only the text is sent. The caller falls back to a typed transcript when the API
// is missing, the microphone is denied, recognition errors, or the browser is offline.

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecCtor = new () => Rec;

function recCtor(): RecCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** True when this browser can turn speech into text. */
export function canListen(): boolean {
  return !!recCtor();
}

export type ListenProblem = "blocked" | "failed";

export type Listener = {
  /** Stops listening; resolves with everything heard (final and interim). */
  stop: () => Promise<string>;
  /** Stops without waiting for the text. */
  cancel: () => void;
};

type Opts = {
  /** 0–100, about 20 times a second, while the microphone is open. */
  onLevel?: (pct: number) => void;
  /** The text so far, as it is heard. */
  onText?: (text: string) => void;
  /** Recognition could not go on: the caller shows the typed box, with the words heard so far (BH-17). */
  onProblem: (p: ListenProblem, heard: string) => void;
};

/** Restarts after the browser ends recognition on its own, at most this many times per take. */
const MAX_RESTARTS = 40;

/**
 * Starts listening. Call it inside the tap handler (the permission prompt needs
 * the user's gesture). Throws nothing: problems come through `onProblem`.
 */
export function listen(o: Opts): Listener {
  const Ctor = recCtor();
  let finals = "";
  let interim = "";
  let ended = false;
  let endWait: (() => void) | null = null;
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let raf = 0;
  let done = false;
  let restarts = 0;
  const heard = () => `${finals} ${interim}`.replace(/\s+/g, " ").trim();

  const closeMic = () => {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    void audio?.close().catch(() => undefined);
    audio = null;
  };

  const problem = (p: ListenProblem) => {
    if (done) return;
    done = true;
    closeMic();
    o.onProblem(p, heard());
  };

  if (!Ctor || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    queueMicrotask(() => problem("failed"));
    return { stop: async () => "", cancel: () => undefined };
  }

  const rec = new Ctor();
  rec.lang = (typeof navigator !== "undefined" && navigator.language) || "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = (e) => {
    interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]!;
      const t = r[0]?.transcript ?? "";
      if (r.isFinal) finals += (finals && !finals.endsWith(" ") ? " " : "") + t.trim();
      else interim += t;
    }
    o.onText?.(`${finals} ${interim}`.trim());
  };
  rec.onerror = (e) => {
    if (e.error === "no-speech" || e.error === "aborted") return;
    problem(e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : "failed");
  };
  rec.onend = () => {
    // BH-18: phones end continuous recognition after a pause. Unless the user pressed
    // Stop (or it failed), start again and keep the words so far.
    if (!done && restarts < MAX_RESTARTS) {
      restarts++;
      if (interim.trim()) finals += (finals && !finals.endsWith(" ") ? " " : "") + interim.trim();
      interim = "";
      try {
        rec.start();
        return;
      } catch {
        problem("failed");
      }
    }
    ended = true;
    endWait?.();
  };

  // The level bar: a local analyser on the microphone, if the browser allows it.
  if (o.onLevel && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (done) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        audio = new AC();
        const an = audio.createAnalyser();
        an.fftSize = 512;
        audio.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        let last = 0;
        const tick = (t: number) => {
          if (!audio) return;
          if (t - last > 50) {
            last = t;
            an.getByteTimeDomainData(buf);
            let sum = 0;
            for (const v of buf) sum += ((v - 128) / 128) ** 2;
            o.onLevel?.(Math.min(100, Math.round(Math.sqrt(sum / buf.length) * 300)));
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch((e: { name?: string }) => {
        if (e?.name === "NotAllowedError" || e?.name === "SecurityError") problem("blocked");
      });
  }

  try {
    rec.start();
  } catch {
    queueMicrotask(() => problem("failed"));
  }

  return {
    stop: async () => {
      done = true;
      closeMic();
      if (!ended) {
        await new Promise<void>((res) => {
          endWait = res;
          try {
            rec.stop();
          } catch {
            res();
          }
          setTimeout(res, 2500);
        });
      }
      return heard();
    },
    cancel: () => {
      done = true;
      closeMic();
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    },
  };
}
