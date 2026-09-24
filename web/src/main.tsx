import { render } from "preact";
import "./styles/tokens.css";
import "./styles/base.css";
import "./components/Tile.css";
import "./components/Mono.css";
import "./components/Button.css";
import { App } from "./App";
import { listenForFirstTap } from "./lib/sound";
import { startRouter } from "./router";

startRouter();
// Sounds (§1.10): the shared AudioContext is resumed on the first tap.
listenForFirstTap();
render(<App />, document.getElementById("app")!);

// The service worker (§1.9) only in a real build; the dev server has none.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  });
}
