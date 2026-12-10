export function formatTimestamp(d: Date): string {
  const day = d.getDate().toString().padStart(2, "0");
  const month = d.toLocaleString("en-US", { month: "short" });
  const year = d.getFullYear();
  const hh = d.getHours().toString().padStart(2, "0");
  const mm = d.getMinutes().toString().padStart(2, "0");
  return `${day} ${month} ${year} · ${hh}:${mm}`;
}

// Kalendertag ("YYYY-MM-DD") in Ortszeit -- fuer den Kalender (05.12.2026).
export function tagAusIso(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatTimestampFromIso(iso: string): string {
  return formatTimestamp(new Date(iso));
}
