import { useEffect, useMemo, useRef } from "react";

const RAIL_GRADIENTS = [
  "linear-gradient(160deg,#3a3140,#221d29)",
  "linear-gradient(160deg,#2f3a3a,#1b2222)",
  "linear-gradient(160deg,#3a3128,#241f1a)",
  "linear-gradient(160deg,#2c3140,#1a1d29)",
  "linear-gradient(160deg,#3a2c37,#231b23)",
  "linear-gradient(160deg,#2e3a34,#1a221f)",
];

// Fixed, purely decorative set of real reel thumbnail images — not tied to
// Discovery, Collections, or any other live data. Just here so the hero
// rails visually read as "real reels" instead of abstract gradient tiles.
// Mirrored into our own Storage (hero-rail-images bucket) instead of
// linking provider CDN URLs directly, since those expire (TikTok in hours,
// Instagram in a couple of days) — these public Storage URLs don't.
// Auch von den Karten im leeren Hub genutzt (03.12.2026).
export const RAIL_IMAGES = [
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-0.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-1.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-2.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-3.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-4.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-5.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-6.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-7.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-8.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-9.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-10.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-11.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-12.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-13.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-14.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-15.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-16.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-17.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-18.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-19.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-20.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-21.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-22.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-23.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-24.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-25.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-26.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-27.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-28.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-29.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-30.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-32.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-33.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-34.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-35.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-36.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-37.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-38.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-39.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-40.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-41.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-42.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-43.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-44.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-45.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-46.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-47.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-48.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-49.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-50.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-51.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-52.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-53.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-54.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-55.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-56.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-57.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-58.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-59.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-60.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-61.jpg",
  "https://vbnilccvnygeedkdfbvd.supabase.co/storage/v1/object/public/hero-rail-images/rail-62.jpg",
];

// Bahnen ohne Ruckeln (03.12.2026). Vorher gab es drei Stoerungen:
//  1. Die zweite Haelfte jeder Bahn zeigte ANDERE Bilder als die erste --
//     beim Zuruecksetzen der Schleife sprangen die Bilder sichtbar um.
//  2. Der Abstand zwischen den Kacheln liess die Schleife um einen halben
//     Abstand springen.
//  3. Beim Wechsel zurueck in den Hub fing jede Bahn wieder von vorne an,
//     weil ein ausgeblendeter Reiter seine CSS-Animation verliert.
// Jetzt: jede Bahn wiederholt exakt dieselbe zufaellige Bildfolge, jede
// Kachel traegt ihren Abstand selbst, und die Bewegung laeuft ueber die
// Animationsschnittstelle des Browsers -- die laeuft auch weiter, waehrend
// der Hub ausgeblendet ist, also geht es beim Zurueckkommen nahtlos weiter.
const KACHELN_JE_BAHN = 9;

function mischen<T>(liste: T[]): T[] {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function Column({
  bilder,
  verlaeufe,
  duration,
  reverse,
}: {
  bilder: string[];
  verlaeufe: string[];
  duration: number;
  reverse?: boolean;
}) {
  const spurRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const spur = spurRef.current;
    if (!spur || typeof spur.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const lauf = spur.animate(
      [{ transform: "translate3d(0,0,0)" }, { transform: "translate3d(0,-50%,0)" }],
      { duration: duration * 1000, iterations: Infinity, easing: "linear", direction: reverse ? "reverse" : "normal" }
    );
    // Zufaelliger Einstieg, damit nicht alle Bahnen gleich beginnen.
    lauf.currentTime = Math.random() * duration * 1000;
    // Im Hintergrund-Tab anhalten, beim Zurueckkommen an derselben Stelle weiter.
    const sichtbarkeit = () => (document.hidden ? lauf.pause() : lauf.play());
    document.addEventListener("visibilitychange", sichtbarkeit);
    return () => {
      document.removeEventListener("visibilitychange", sichtbarkeit);
      lauf.cancel();
    };
  }, [duration, reverse]);

  // Zweimal exakt dieselbe Folge -- dann ist -50% genau eine Folge, ohne Sprung.
  const folge = [...bilder, ...bilder];

  return (
    <div className="relative w-11 h-full overflow-hidden">
      <div ref={spurRef} className="absolute inset-x-0 top-0 flex flex-col will-change-transform">
        {folge.map((src, i) => (
          <div key={i} className="pb-3 shrink-0">
            <div
              className="w-11 aspect-[9/16] rounded-lg border border-white/[0.06] overflow-hidden"
              style={{ background: verlaeufe[i % verlaeufe.length] }}
            >
              <img
                src={src}
                alt=""
                decoding="async"
                draggable={false}
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Purely decorative, ambient motion flanking the hero — masked so it fades
 * both toward the outer screen edge and toward the center search column.
 * Never intercepts pointer events; hidden below the desktop breakpoint.
 */
export function HeroReelRails() {
  const maskStyle = {
    WebkitMaskImage:
      "radial-gradient(ellipse 70% 60% at 50% 50%, black 30%, transparent 85%)",
    maskImage: "radial-gradient(ellipse 70% 60% at 50% 50%, black 30%, transparent 85%)",
  };

  // Einmal je Hub-Besuch zufaellig gemischt und auf die sechs Bahnen
  // verteilt -- keine Bahn zeigt ein Bild doppelt, keine zwei Bahnen dasselbe.
  const bahnen = useMemo(() => {
    const alle = mischen(RAIL_IMAGES);
    const verlaeufe = mischen(RAIL_GRADIENTS);
    return Array.from({ length: 6 }, (_, b) => ({
      bilder: Array.from({ length: KACHELN_JE_BAHN }, (_, k) => alle[(b * KACHELN_JE_BAHN + k) % alle.length]),
      verlaeufe: [...verlaeufe.slice(b % verlaeufe.length), ...verlaeufe.slice(0, b % verlaeufe.length)],
    }));
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 hidden lg:block" aria-hidden>
      <div
        className="absolute left-2 xl:left-6 2xl:left-10 top-0 bottom-0 flex items-center gap-3 xl:gap-4 opacity-[0.55]"
        style={maskStyle}
      >
        <Column {...bahnen[0]} duration={36} />
        <Column {...bahnen[1]} duration={44} reverse />
        <div className="hidden 2xl:block">
          <Column {...bahnen[2]} duration={38} />
        </div>
      </div>
      <div
        className="absolute right-2 xl:right-6 2xl:right-10 top-0 bottom-0 flex items-center gap-3 xl:gap-4 opacity-[0.55]"
        style={maskStyle}
      >
        <div className="hidden 2xl:block">
          <Column {...bahnen[3]} duration={42} reverse />
        </div>
        <Column {...bahnen[4]} duration={40} reverse />
        <Column {...bahnen[5]} duration={32} />
      </div>
    </div>
  );
}
