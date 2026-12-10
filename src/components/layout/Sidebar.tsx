import {
  LayoutDashboard,
  Sparkles,
  FolderHeart,
  Users,
  Clapperboard,
  Library,
  CalendarDays,
  Settings,
  CreditCard,
  LogOut,
  Radar,
  ShieldCheck,
  Building2,
  UserCog,
} from "../../lib/icons";
import type { Creator, CreatorPackage } from "../../types";
import { canViewBilling } from "../../lib/permissions";
import { TestAccountButton } from "./TestAccountButton";
import "./seitenleiste.css";

export type Page =
  | "dashboard"
  | "hub"
  | "research"
  | "collections"
  | "creators"
  | "team"
  | "production"
  | "library"
  | "calendar"
  | "billing"
  | "settings"
  | "admin"
  | "syd";

// Die Navigation nach Emres Vorlage vom 12.10.2026: dieselben Routen wie
// vorher, nur in vier benannte Gruppen gelegt. Keine neuen Eintraege,
// keine andere Reihenfolge innerhalb einer Gruppe, keine geaenderte
// Zielseite -- rein die Darstellung.
//
// Admin Dashboard und Sydney Studio stehen jetzt mit in der Gruppe
// SYSTEM, statt einzeln unten zu haengen. Wer sie sehen darf, entscheidet
// unveraendert `sichtbar` weiter unten (isPlatformAdmin bzw. hasSydAccess)
// -- die Gruppierung aendert daran nichts.
type NavEintrag = {
  id: Page;
  label: string;
  icon: React.ReactNode;
  // Fehlt das Feld, ist der Eintrag immer sichtbar.
  sichtbar?: (b: { role?: string; isPlatformAdmin?: boolean; hasSydAccess?: boolean }) => boolean;
};

const ICON = { size: 16, strokeWidth: 1.6 } as const;

const NAV_GRUPPEN: { label: string; items: NavEintrag[] }[] = [
  {
    label: "Main",
    items: [
      { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard {...ICON} /> },
      { id: "hub", label: "Creativity Hub", icon: <Sparkles {...ICON} /> },
      { id: "research", label: "Research Accounts", icon: <Radar {...ICON} /> },
    ],
  },
  {
    label: "Workflow",
    items: [
      { id: "collections", label: "Collections", icon: <FolderHeart {...ICON} /> },
      { id: "production", label: "Production", icon: <Clapperboard {...ICON} /> },
      { id: "library", label: "Library", icon: <Library {...ICON} /> },
      // Kalender (05.12.2026): Posting-Tage der Reels und Fristen der Collections.
      { id: "calendar", label: "Calendar", icon: <CalendarDays {...ICON} /> },
    ],
  },
  {
    label: "Organization",
    items: [
      { id: "creators", label: "Creators", icon: <Users {...ICON} /> },
      { id: "team", label: "Team", icon: <UserCog {...ICON} /> },
      { id: "billing", label: "Billing", icon: <CreditCard {...ICON} />, sichtbar: (b) => canViewBilling(b.role) },
    ],
  },
  {
    label: "System",
    items: [{ id: "settings", label: "Settings", icon: <Settings {...ICON} /> }],
  },
];

export function Sidebar({
  page,
  onNavigate,
  userEmail,
  displayName,
  workspaceName,
  workspaceId,
  role,
  isPlatformAdmin,
  hasSydAccess,
  onSignOut,
}: {
  page: Page;
  onNavigate: (p: Page) => void;
  userEmail?: string;
  displayName?: string;
  workspaceName?: string;
  workspaceId?: string;
  role?: string;
  // Completely separate from `role` — a normal Agency Owner never sees
  // this just because role === "owner" in their own workspace. Only true
  // for an account in client_os.platform_admins (see useAdminAccess).
  isPlatformAdmin?: boolean;
  // Also completely separate — backed by client_os.syd_members, unrelated
  // to platform_admins or workspace role (see useSydAccess). True for the
  // Owner and for any normal team member granted Sydney access at invite
  // time; only gates whether the nav entry shows, not what's inside it.
  hasSydAccess?: boolean;
  onSignOut?: () => void;
  // Real workspace plan data for the bottom-of-sidebar plan card — no single
  // per-workspace "plan" concept exists (ReelForge sells per-creator plans),
  // so the card shows the real "X of Y creators on an active plan" figure
  // instead of a fabricated plan name/renewal date.
  creators: Creator[];
  creatorPackages: Map<string, CreatorPackage>;
}) {
  const shownName = displayName || userEmail;
  const initials = shownName ? shownName.slice(0, 2).toUpperCase() : "EM";
  // Real field already passed in (workspace.role) — shown under the name the
  // same way the reference shows "Owner" under "Noah", instead of always
  // falling back to email.
  const roleLabel = role ? role.charAt(0).toUpperCase() + role.slice(1) : userEmail;

  // Seit 29.11.2026 nach Entwurf 18: aktiver Punkt = helle Flaeche plus
  // goldener Strich am linken Rand, keine Trennlinien zwischen den
  // Gruppen, kein Pfeil. Ziele und Sichtbarkeit unveraendert.
  const knopf = (id: Page, label: string, icon: React.ReactNode) => {
    const active = id === page;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onNavigate(id)}
        className={active ? "nav active" : "nav"}
        aria-current={active ? "page" : undefined}
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  };

  let ersteGruppe = true;

  return (
    <aside className="rf-rail" aria-label="Main navigation">
      <div className="brand">
        <img src="/rf-logo-lockup.svg" alt="" />
        <span>ReelForge</span>
      </div>

      {NAV_GRUPPEN.map((gruppe) => {
        const sichtbare = gruppe.items.filter((item) => !item.sichtbar || item.sichtbar({ role, isPlatformAdmin, hasSydAccess }));
        // Eine Gruppe, aus der alles weggefiltert wurde, hinterlaesst
        // keine Beschriftung.
        if (!sichtbare.length) return null;
        const first = ersteGruppe;
        ersteGruppe = false;
        return (
          <div key={gruppe.label}>
            <div className={first ? "group-label first" : "group-label"}>{gruppe.label}</div>
            {sichtbare.map((item) => knopf(item.id, item.label, item.icon))}
          </div>
        );
      })}

      {/* Admin Dashboard und Sydney Studio unten, direkt ueber dem Namen.
          Wer sie sieht, entscheiden dieselben beiden Bedingungen wie
          vorher. */}
      <div className="rail-foot">
        {isPlatformAdmin && knopf("admin", "Admin Dashboard", <ShieldCheck {...ICON} />)}
        {hasSydAccess && knopf("syd", "Sydney Studio", <Building2 {...ICON} />)}

        <div className="me">
          <div className="avatar-me" aria-hidden="true">{initials}</div>
          <div className="me-text">
            <b>{displayName || workspaceName || "Client workspace"}</b>
            <small>{roleLabel ?? "Emre"}</small>
          </div>
          <div className="side">
            {/* Die Testflasche erscheint ohnehin nur fuer Plattform-Admins. */}
            <TestAccountButton workspaceId={workspaceId} canManage={Boolean(isPlatformAdmin)} />
            {onSignOut && (
              <button type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out" className="abmelden">
                <LogOut size={13} strokeWidth={1.6} />
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
