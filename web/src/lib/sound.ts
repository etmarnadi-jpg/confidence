// Sounds (FULL-BUILD-SPEC §1.10, design spec 6.17 and §7): one shared
// AudioContext, made and resumed on the first tap anywhere in the page (iOS keeps
// audio suspended until a user gesture), and two short Web Audio tones: "done"
// when a task is ticked, "level" on a level-up. Silent when `profile.muted`.
// No audio files, nothing fetched.

export type Tone = "done" | "level";

type Ctx = {
  state: string;
  currentTime: number;
  destination: unknown;
  resume: () => Promise<void>;
  createOscillator: () => { type: string; frequency: { setValueAtTime: (v: number, t: number) => void }; connect: (n: unknown) => unknown; start: (t: number) => void; stop: (t: number) => void };
  createGain: () => { gain: { setValueAtTime: (v: number, t: number) => void; exponentialRampToValueAtTime: (v: number, t: number) => void }; connect: (n: unknown) => unknown };
};

/** What the module needs from the page; replaced in unit tests. */
export const soundHooks = {
  make: (): Ctx | null => {
    const w = typeof window === "undefined" ? null : (window as unknown as { AudioContext?: new () => Ctx; webkitAudioContext?: new () => Ctx });
    const C = w?.AudioContext ?? w?.webkitAudioContext;
    return C ? new C() : null;
  },
};

let ctx: Ctx | null = null;
let muted = false;
let listening = false;

/** The notes of each tone: [frequency Hz, start s, length s]. */
export const TONES: Record<Tone, Array<[number, number, number]>> = {
  done: [
    [880, 0, 0.09],
    [1318.5, 0.07, 0.14],
  ],
  level: [
    [523.25, 0, 0.12],
    [659.25, 0.1, 0.12],
    [783.99, 0.2, 0.12],
    [1046.5, 0.3, 0.3],
  ],
};

export function setMuted(m: boolean) {
  muted = m;
}

export function isMuted(): boolean {
  return muted;
}

function context(): Ctx | null {
  if (!ctx) {
    try {
      ctx = soundHooks.make();
    } catch {
      ctx = null;
    }
  }
  return ctx;
}

/** Makes and resumes the shared context inside a user gesture. */
export function unlock() {
  const c = context();
  if (c && c.state === "suspended") c.resume().catch(() => undefined);
}

/** Resumes the context on the first tap or key press (called once at start-up). */
export function listenForFirstTap() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  const once = () => {
    unlock();
    document.removeEventListener("pointerdown", once, true);
    document.removeEventListener("keydown", once, true);
  };
  document.addEventListener("pointerdown", once, true);
  document.addEventListener("keydown", once, true);
}

/** Plays a tone unless muted. Returns true when it played. */
export function play(tone: Tone): boolean {
  if (muted) return false;
  const c = context();
  if (!c) return false;
  if (c.state === "suspended") c.resume().catch(() => undefined);
  const t0 = c.currentTime + 0.01;
  for (const [f, at, len] of TONES[tone]) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f, t0 + at);
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(0.18, t0 + at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + len + 0.02);
  }
  return true;
}

/** Test only: forget the context. */
export function resetSound() {
  ctx = null;
  muted = false;
}
