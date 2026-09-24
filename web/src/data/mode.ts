// The review switches (FULL-BUILD-SPEC §1.3, §8.6), TEST build only (8.34):
// - `?mock=1` makes every data function read src/mock.ts instead of the API; it
//   is kept in sessionStorage for the rest of the visit (`?mock=0` turns it off).
// - `?state=loading|empty|error|limit|offline|coach` shows that state tile in
//   place of every data view on the page (not kept).

/** 8.34 (BH-04): the switches exist only in the TEST build (VITE_DEV_ROUTES=1). In the live build
 * this is false and vite.config.ts swaps src/mock.ts for an empty module, so no sample row ships. */
export const DEV_SWITCHES: boolean = import.meta.env?.VITE_DEV_ROUTES === "1";

export type ForcedState = "loading" | "empty" | "error" | "limit" | "offline" | "coach";

export const STATES: ForcedState[] = ["loading", "empty", "error", "limit", "offline", "coach"];

function session(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** Reads ?mock= once per navigation and remembers it for the visit. */
export function readSwitches(search: string) {
  if (!DEV_SWITCHES) return;
  const p = new URLSearchParams(search);
  const m = p.get("mock");
  const s = session();
  if (!s) return;
  try {
    if (m === "1") s.setItem("mock", "1");
    else if (m === "0") s.removeItem("mock");
  } catch {
    /* storage blocked: the switch lasts for this page only */
  }
}

let pageMock = false;

export function isMock(search: string = typeof location === "undefined" ? "" : location.search): boolean {
  if (!DEV_SWITCHES) return false;
  if (new URLSearchParams(search).get("mock") === "1") pageMock = true;
  try {
    return pageMock || session()?.getItem("mock") === "1";
  } catch {
    return pageMock;
  }
}

export function forcedState(search: string = typeof location === "undefined" ? "" : location.search): ForcedState | null {
  if (!DEV_SWITCHES) return null;
  const s = new URLSearchParams(search).get("state");
  return STATES.includes(s as ForcedState) ? (s as ForcedState) : null;
}
