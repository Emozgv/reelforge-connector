import type { Creator } from "../../types";

// Familie (01.12.2026): dieselben Chips wie die Zeitraum-Wahl im Dashboard
// (styles/familie.css, .chip). Nur das Aussehen ist neu.
export function CreatorFilterBar({
  creators,
  activeId,
  onSelect,
}: {
  creators: Creator[];
  activeId: string | "all";
  onSelect: (id: string | "all") => void;
}) {
  return (
    <div className="chips">
      <button
        type="button"
        onClick={() => onSelect("all")}
        className={`chip${activeId === "all" ? " on" : ""}`}
        aria-pressed={activeId === "all"}
      >
        All
      </button>

      {creators.map((c) => {
        const active = activeId === c.id;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect(c.id)}
            className={`chip with-av${active ? " on" : ""}`}
            aria-pressed={active}
          >
            <span className="av" style={c.profileImage ? undefined : { background: c.avatarColor }}>
              {c.profileImage && <img src={c.profileImage} alt={c.name} />}
            </span>
            {c.name}
          </button>
        );
      })}
    </div>
  );
}
