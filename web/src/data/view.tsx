// DataView: draws a data view's state (§6.24, §8.6) in the place where its data
// goes, or the data itself when it is ready. A forced `?state=limit` uses the
// scan metric (10 of 10) as its sample.
import type { ComponentChildren } from "preact";
import { StateTile } from "../components/StateTile";
import type { Loaded } from "./use.ts";

type Props<T> = {
  view: Loaded<T>;
  retry: () => void;
  children: (data: T) => ComponentChildren;
  /** The Empty tile's copy; also used for a forced `?state=empty`. */
  empty?: { label: string; title: string; text: string; action?: ComponentChildren };
  /** What an empty answer looks like for this view. */
  isEmpty?: (data: T) => boolean;
  /** The real layout's --t2 blocks for Loading. */
  skeleton?: ComponentChildren;
  /** When the view has no Empty tile, how a forced `?state=empty` is drawn. */
  emptyData?: T;
  /** A 403 forbidden while loading shows the 404 screen (§1.4). */
  notFound?: ComponentChildren;
  /** Which daily limit a forced `?state=limit` shows (default: scans, 10 of 10). */
  limitSample?: { metric: string; limit: number };
};

export function DataView<T>({ view, retry, children, empty, isEmpty, skeleton, emptyData, notFound, limitSample }: Props<T>) {
  if (view.status === "loading") return <StateTile kind="loading" skeleton={skeleton} />;
  if (view.status === "ready") {
    if (empty && isEmpty?.(view.data)) return <StateTile kind="empty" empty={empty} />;
    return <>{children(view.data)}</>;
  }
  if (view.status === "forced") {
    const s = view.state;
    if (s === "empty") {
      if (empty) return <StateTile kind="empty" empty={empty} />;
      if (emptyData !== undefined) return <>{children(emptyData)}</>;
    }
    if (s === "loading") return <StateTile kind="loading" skeleton={skeleton} />;
    if (s === "limit") return <StateTile kind="limit" limit={limitSample ?? { metric: "scan", limit: 10 }} />;
    if (s === "offline") return <StateTile kind="offline" onRetry={retry} />;
    if (s === "coach") return <StateTile kind="coach" onRetry={retry} />;
    return <StateTile kind="error" onRetry={retry} />;
  }
  const ui = view.ui;
  if (ui.kind === "offline") return <StateTile kind="offline" onRetry={retry} />;
  if (ui.kind === "limit") return <StateTile kind="limit" limit={{ metric: ui.metric, limit: ui.limit }} />;
  if (ui.kind === "coach") return <StateTile kind="coach" onRetry={retry} />;
  if (ui.kind === "notfound" && notFound) return <>{notFound}</>;
  // signin / age / invite: the client is already on its way to that screen.
  if (ui.kind === "signin" || ui.kind === "age" || ui.kind === "invite") return <StateTile kind="loading" skeleton={skeleton} />;
  return <StateTile kind="error" onRetry={retry} text={ui.kind === "error" ? ui.text : undefined} />;
}
