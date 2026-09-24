// The router (FULL-BUILD-SPEC §1.2): one History-API file, no library.
// - navigate(to) pushes a same-origin path and re-renders; /api, /api/* and
//   /status always go to the network (a full load), never through the app.
// - Clicks on same-origin <a href> are handled here unless they open elsewhere
//   (target, download, a modifier key) or only change the hash on this page.
// - After a navigation the page scrolls to the top, or to the #hash once the
//   element exists.
import { useEffect, useState } from "preact/hooks";

export type Loc = { path: string; search: string; hash: string };

const listeners = new Set<() => void>();

/** True for the paths the Worker answers itself (never the app's). */
export function isWorkerPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/") || path === "/status";
}

/** A same-origin path like "/app/you?x=1" (not "//evil", not "https://..."). */
export function isSafePath(p: unknown): p is string {
  return typeof p === "string" && p.startsWith("/") && !p.startsWith("//") && !p.startsWith("/\\");
}

export function here(): Loc {
  return { path: location.pathname, search: location.search, hash: location.hash };
}

function notify() {
  listeners.forEach((fn) => fn());
}

function scrollAfter(hash: string) {
  if (!hash) {
    window.scrollTo(0, 0);
    return;
  }
  const id = decodeURIComponent(hash.slice(1));
  let tries = 0;
  const look = () => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView();
    else if (++tries < 60) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

// How the current screen was reached (BH-07): by Back / Forward (a popstate), or,
// before any in-app navigation, by a full load that was a history step or a reload.
let viaHistory: boolean | null = null;

/** True when this screen came from history (Back, Forward, reload), not from a tap or a link. */
export function arrivedByHistory(): boolean {
  if (viaHistory !== null) return viaHistory;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.type === "back_forward" || nav?.type === "reload";
  } catch {
    return false;
  }
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  viaHistory = false;
  const url = new URL(to, location.href);
  if (url.origin !== location.origin || isWorkerPath(url.pathname)) {
    location.assign(url.href);
    return;
  }
  const next = url.pathname + url.search + url.hash;
  if (opts.replace) history.replaceState(null, "", next);
  else history.pushState(null, "", next);
  notify();
  scrollAfter(url.hash);
}

function onClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.("a");
  if (!a || !(a instanceof HTMLAnchorElement)) return;
  const raw = a.getAttribute("href");
  if (!raw || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || isWorkerPath(url.pathname)) return;
  // Only the hash changes on this page: let the browser scroll (smooth, CSS).
  if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
  e.preventDefault();
  navigate(url.pathname + url.search + url.hash);
}

let started = false;

/** Call once at start-up. */
export function startRouter() {
  if (started) return;
  started = true;
  window.addEventListener("popstate", () => {
    viaHistory = true;
    notify();
  });
  document.addEventListener("click", onClick);
}

/** The current location; re-renders on every navigation. */
export function useLoc(): Loc {
  const [loc, setLoc] = useState<Loc>(here);
  useEffect(() => {
    const fn = () => setLoc(here());
    listeners.add(fn);
    // A child's effect may navigate before this parent effect subscribes (effects
    // run children first): catch up with anything that changed since the render.
    const now = here();
    if (now.path !== loc.path || now.search !== loc.search || now.hash !== loc.hash) fn();
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return loc;
}

/** Sets the page title: "<Screen> · Confidence" (design spec §11). */
export function useTitle(screen: string | null) {
  useEffect(() => {
    document.title = screen ? `${screen} · Confidence` : "Confidence";
  }, [screen]);
}
