import { useEffect, useRef } from "react";

// Aktualisieren ohne Nachladen (05.12.2026): ruft `holen` leise auf, alle
// 20 Sekunden solange das Fenster sichtbar ist und sofort beim Zurueckkommen
// in das Fenster. Was `holen` tut, entscheidet der jeweilige Bereich -- er
// soll nur dann neu zeichnen, wenn sich wirklich etwas geaendert hat.
export function useLeiseAktualisieren(holen: () => void, aktiv: boolean, abstandMs = 20000) {
  const holenRef = useRef(holen);
  holenRef.current = holen;
  useEffect(() => {
    if (!aktiv) return;
    let zuletzt = Date.now();
    const leise = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - zuletzt < 3000) return;
      zuletzt = Date.now();
      holenRef.current();
    };
    const uhr = window.setInterval(leise, abstandMs);
    document.addEventListener("visibilitychange", leise);
    window.addEventListener("focus", leise);
    return () => {
      window.clearInterval(uhr);
      document.removeEventListener("visibilitychange", leise);
      window.removeEventListener("focus", leise);
    };
  }, [aktiv, abstandMs]);
}
