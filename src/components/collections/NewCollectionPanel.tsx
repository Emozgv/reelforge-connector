import { useEffect, useState } from "react";
import { FolderPlus, X } from "../../lib/icons";
import type { Creator } from "../../types";
import "../../styles/familie.css";

// Neugestaltung 03.12.2026: gleiche Felder und gleiches Anlegen, nur das Aussehen
// ist neu (Vorschau der Karte, Familienstil). Eigene .rf-fam-Huelle, weil es
// auch auf dem Creator-Profil geoeffnet wird.
function Avatar({ c, groesse }: { c?: Creator; groesse: number }) {
  return (
    <span className="inline-flex items-center justify-center rounded-full shrink-0 overflow-hidden text-white font-semibold" style={{ width: groesse, height: groesse, background: c?.profileImage ? undefined : c?.avatarColor ?? "#26262b", fontSize: Math.round(groesse * 0.4) }}>
      {c?.profileImage ? <img src={c.profileImage} alt="" className="w-full h-full object-cover" /> : (c?.name ?? "?").slice(0, 1)}
    </span>
  );
}

export function NewCollectionPanel({
  open,
  creators,
  defaultCreatorId,
  onClose,
  onCreate,
}: {
  open: boolean;
  creators: Creator[];
  defaultCreatorId?: string;
  onClose: () => void;
  onCreate: (name: string, creatorId: string, note: string) => void;
}) {
  const [name, setName] = useState("");
  const [creatorId, setCreatorId] = useState(defaultCreatorId ?? creators[0]?.id ?? "");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (open) {
      setName("");
      setNote("");
      setCreatorId(defaultCreatorId ?? creators[0]?.id ?? "");
    }
  }, [open, defaultCreatorId, creators]);

  if (!open) return null;

  const creator = creators.find((c) => c.id === creatorId) ?? creators[0];

  function handleCreate() {
    if (!name.trim() || !creator) return;
    onCreate(name.trim(), creator.id, note);
    onClose();
  }

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[3px] animate-fade-in" />
      <div className="fixed inset-0 z-50 flex items-center justify-center px-4 pointer-events-none">
        <div className="rf-fam !h-auto !overflow-visible !bg-transparent pointer-events-auto w-full max-w-[460px]">
          <div className="neu-sammlung animate-rise-in" role="dialog" aria-label="New Collection">
            <button type="button" onClick={onClose} aria-label="Close" className="neu-sammlung-zu"><X /></button>
            <div className="kicker"><b>New Collection</b></div>
            <h2 className="neu-sammlung-titel">Start a collection</h2>
            <p className="neu-sammlung-unter">A home for the concepts you want to make with one creator.</p>
            <div className="neu-sammlung-vorschau" aria-hidden>
              <span className="neu-sammlung-ordner"><FolderPlus /></span>
              <span className="min-w-0 flex-1">
                <b className={name.trim() ? "" : "leer"}>{name.trim() || "Your collection name"}</b>
                <small><Avatar c={creator} groesse={16} />{creator?.name ?? "No creator"}<i />0 concepts</small>
              </span>
            </div>
            <label className="neu-sammlung-label" htmlFor="neu-sammlung-name">Name</label>
            <input id="neu-sammlung-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") onClose(); }} placeholder="e.g. October Concepts" className="field" />
            <span className="neu-sammlung-label">Creator</span>
            <div className="chips">
              {creators.map((c) => (
                <button key={c.id} type="button" onClick={() => setCreatorId(c.id)} aria-pressed={creatorId === c.id} className={`chip with-av${creatorId === c.id ? " on" : ""}`}>
                  <span className="av" style={c.profileImage ? undefined : { background: c.avatarColor }}>{c.profileImage && <img src={c.profileImage} alt="" />}</span>
                  {c.name}
                </button>
              ))}
            </div>
            <label className="neu-sammlung-label" htmlFor="neu-sammlung-notiz">Direction <span>optional</span></label>
            <textarea id="neu-sammlung-notiz" value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="What should this collection be about?" className="field" />
            <div className="neu-sammlung-fuss">
              <button type="button" onClick={onClose} className="btn btn-dark">Cancel</button>
              <button type="button" disabled={!name.trim()} onClick={handleCreate} className="btn btn-gold"><FolderPlus />Create collection</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
