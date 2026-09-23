// navigator.onLine as a hook, for the offline note line (§8.16): "OFFLINE. SHOWING
// WHAT LOADED LAST." shows only on a screen that already has data.
import { useEffect, useState } from "preact/hooks";

export function useOnline(): boolean {
  const [on, setOn] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return on;
}
