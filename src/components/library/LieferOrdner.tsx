// Die geoeffnete Lieferung als Ordner (Emre 08.12.2026, Entwurf "Ordner").
// Aufgebaut wie der Lieferungs-Ordner im Drive: Reels > Takes > Cuts, rechts
// die Vorschau mit dem gesendeten Reel klein in der Ecke. Oben der genaue
// Drive-Pfad; "Open in Drive" oeffnet immer die Ebene, auf der man steht.
// Favorit, Freigabe, Nachbesserung und Hochladen bleiben wie bisher.
import { useEffect, useMemo, useRef, useState } from "react";
import "./lieferordner.css";
import { ArrowLeft, Check, ChevronRight, ExternalLink, FolderOpen, Heart, Loader2, RotateCcw, UploadCloud } from "../../lib/icons";
import type { Collection, Creator, RegenerationReason, Submission } from "../../types";
import { DriveGlyph } from "../collections/DriveGlyph";
import { isFreeReason } from "../../lib/regenerationMapping";
import { DEFAULT_THUMB_GRADIENT } from "../../data/mockData";
import { baumLaden, dauer, groesse, medienUrl, reelsAufbauen, zeitpunktText, type Art, type Baum, type Cut, type Take } from "../../lib/lieferOrdner";

const GRUENDE: RegenerationReason[] = ["Body", "Face", "Tattoos", "Outfit", "Movement", "Scene", "Technical issue", "Creative preference", "Other"];

export function LieferOrdner({
  art,
  collection,
  submission,
  creator,
  onBack,
  onToggleFavorite,
  onApprove,
  onRequestRegeneration,
  onUploadFinishedVideo,
  ladeBaum = baumLaden,
}: {
  art: Art;
  collection: Collection;
  submission: Submission;
  creator?: Creator;
  onBack: () => void;
  onToggleFavorite: () => void;
  onApprove: () => void;
  // Nur ReelForge-Lieferungen (Sydney hat keine Nachbesserung / kein Hochladen).
  onRequestRegeneration?: (conceptId: string, reason: RegenerationReason, note: string) => void;
  onUploadFinishedVideo?: (conceptId: string, file: File) => Promise<{ error: string | null }>;
  // Fuer die lokale Vorschau mit Beispieldaten austauschbar.
  ladeBaum?: (art: Art, submissionId: string) => Promise<Baum>;
}) {
  const [baum, setBaum] = useState<Baum | null>(null);
  const [laden, setLaden] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [versuch, setVersuch] = useState(0);

  useEffect(() => {
    let aktiv = true;
    setLaden(true);
    setFehler(null);
    ladeBaum(art, submission.id)
      .then((b) => { if (aktiv) setBaum(b); })
      .catch((e) => { if (aktiv) setFehler(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (aktiv) setLaden(false); });
    return () => { aktiv = false; };
  }, [art, submission.id, versuch, ladeBaum]);

  // Escape fuehrt zurueck zur Liste.
  useEffect(() => {
    const t = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target as HTMLElement).closest("textarea")) onBack(); };
    document.addEventListener("keydown", t);
    return () => document.removeEventListener("keydown", t);
  }, [onBack]);

  const konzepte = useMemo(
    () => collection.concepts.filter((k) => submission.conceptIds.includes(k.video.id)),
    [collection.concepts, submission.conceptIds]
  );
  const reels = useMemo(
    () => reelsAufbauen(baum, konzepte.map((k) => ({ conceptId: k.video.id, titel: k.video.username ? `@${k.video.username.replace(/^@/, "")}` : "Reel" }))),
    [baum, konzepte]
  );

  // Hochgeladen direkt in ReelForge (alter Weg) zaehlt als eigener Take.
  const takesVon = (r: (typeof reels)[number]): Take[] => {
    const k = konzepte.find((x) => x.video.id === r.conceptId);
    if (!k?.finishedVideoUrl) return r.takes;
    const hier: Take = { schluessel: `hier:${k.video.id}`, name: "Uploaded in ReelForge", url: null, erstellt: null, hier: true, cuts: [{ id: `hier:${k.video.id}`, nr: 1, name: "Finished video", mimeType: "video/mp4", size: null, createdTime: null, durationMs: null, width: null, height: null, video: null, thumb: null, url: k.finishedVideoUrl }] };
    return [...r.takes, hier];
  };

  const [ri, setRi] = useState(0);
  const [ti, setTi] = useState(0);
  const [ci, setCi] = useState(0);
  // Beim ersten Laden auf das erste Reel mit Inhalt springen.
  const gesprungen = useRef(false);
  useEffect(() => {
    if (!baum || gesprungen.current) return;
    gesprungen.current = true;
    const erstes = reels.findIndex((r) => takesVon(r).some((t) => t.cuts.length));
    if (erstes > 0) setRi(erstes);
  });

  const reel = reels[Math.min(ri, Math.max(0, reels.length - 1))];
  const takes = reel ? takesVon(reel) : [];
  const take = takes[Math.min(ti, Math.max(0, takes.length - 1))];
  const cut: Cut | undefined = take?.cuts[Math.min(ci, Math.max(0, take.cuts.length - 1))];
  const konzept = konzepte.find((k) => k.video.id === reel?.conceptId);

  const zurueck = reels.filter((r) => r.conceptId && takesVon(r).some((t) => t.cuts.length)).length;
  const batchUrl = baum?.batch?.url ?? baum?.delivery?.url ?? submission.deliveryUrl ?? null;
  const media = baum?.media ?? "";
  const videoSrc = cut ? (cut.id.startsWith("hier:") ? cut.url : medienUrl(media, cut.video)) : null;
  const bildSrc = cut ? medienUrl(media, cut.thumb) : null;

  // ---- Nachbesserung (nur ReelForge) ----
  const [nachOffen, setNachOffen] = useState(false);
  const [grund, setGrund] = useState<RegenerationReason>(GRUENDE[0]);
  const [notiz, setNotiz] = useState("");
  const wartet = !!konzept && collection.regenerationRequests.some((r) => r.conceptId === konzept.video.id && r.status !== "Done");
  useEffect(() => { setNachOffen(false); setNotiz(""); }, [reel?.schluessel]);

  // ---- Hochladen (nur ReelForge, alter Weg) ----
  const [laedtHoch, setLaedtHoch] = useState(false);
  const datei = useRef<HTMLInputElement>(null);

  const titelName = (r: (typeof reels)[number]) => (r.nr ? `${r.nr}  ${r.titel}` : r.titel);
  const erledigt = !!submission.approvedAt;

  return (
    <div className="rf-fam rf-lib lo">
      <div className="sheet">
        <button className="lo-zur" onClick={onBack}><ArrowLeft size={14} /> Library</button>
        <div className="lo-kopf">
          <div>
            <div className="kicker"><b>Delivery</b></div>
            <h1>{collection.name}</h1>
            <div className="lo-meta">
              {creator && (
                <span className="wer">
                  <span className="av" style={creator.profileImage ? undefined : { background: creator.avatarColor }}>
                    {creator.profileImage ? <img src={creator.profileImage} alt="" /> : creator.name.slice(0, 1)}
                  </span>
                  {creator.name}
                </span>
              )}
              <i />
              <span>{baum?.batch?.name ?? `Batch ${submission.index}`}</span>
              <i />
              <span>{konzepte.length} reels sent</span>
              <i />
              <span>Sent {submission.sentAt.split(" · ")[0]}</span>
              <i />
              <span className={`lo-st ${erledigt ? "ok" : "lief"}`}><b />{erledigt ? "Approved" : "To review"}</span>
            </div>
          </div>
          <div className="lo-knoepfe">
            <button className={`btn btn-dark ${submission.favorited ? "an" : ""}`} onClick={onToggleFavorite}>
              <Heart fill={submission.favorited ? "currentColor" : "none"} /> {submission.favorited ? "Favorited" : "Favorite"}
            </button>
            <button className="btn btn-dark" onClick={onApprove} disabled={erledigt}>
              <Check /> {erledigt ? "Approved" : "Approve"}
            </button>
            {batchUrl && (
              <a className="btn btn-gold" href={batchUrl} target="_blank" rel="noopener noreferrer"><DriveGlyph size={15} /> Open batch folder</a>
            )}
          </div>
        </div>

        <div className="lo-pfad">
          <DriveGlyph size={14} />
          <span>{creator?.name ?? "Creator"}</span><ChevronRight />
          <span>Finished</span><ChevronRight />
          <span className={!reel?.ordner ? "jetzt" : ""}>{baum?.batch?.name ?? baum?.delivery?.name ?? `Batch ${submission.index}`}</span>
          {reel?.ordner && reel.ordner.id !== baum?.batch?.id && <><ChevronRight /><span className={!take ? "jetzt" : ""}>{reel.ordner.name}</span></>}
          {take && !take.hier && take.url !== reel?.ordner?.url && <><ChevronRight /><span className={!cut ? "jetzt" : ""}>{take.name}</span></>}
          {cut && <><ChevronRight /><span className="jetzt">{cut.name}</span></>}
          <span className="lo-pfad-rechts">
            <span className="lo-zahl">{zurueck} of {konzepte.length} reels back</span>
            {batchUrl && <a className="btn btn-dark klein" href={batchUrl} target="_blank" rel="noopener noreferrer"><DriveGlyph size={14} /> Open this folder in Drive</a>}
          </span>
        </div>

        {laden ? (
          <div className="lo-leer gross"><Loader2 className="lo-dreh" /> Opening the Drive folder</div>
        ) : fehler ? (
          <div className="lo-leer gross">
            <div><b>The Drive folder couldn't be opened</b><span>{fehler}</span><button className="btn btn-dark klein" onClick={() => setVersuch((v) => v + 1)}>Try again</button></div>
          </div>
        ) : (
          <div className="lo-spalten">
            {/* Reels */}
            <div className="lo-sp">
              <div className="lo-sp-kopf"><span className="lbl">Reels</span><small>{konzepte.length}</small></div>
              <div className="lo-sp-inhalt">
                {reels.map((r, i) => {
                  const k = konzepte.find((x) => x.video.id === r.conceptId);
                  const t = takesVon(r);
                  const n = t.reduce((s, x) => s + x.cuts.length, 0);
                  return (
                    <button key={r.schluessel} className={`lo-ein ${i === ri ? "an" : ""} ${n ? "" : "leer"}`} onClick={() => { setRi(i); setTi(0); setCi(0); }}>
                      {k ? (
                        <span className="lo-mini" style={{ background: k.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }}>{k.video.thumbnailUrl && <img src={k.video.thumbnailUrl} alt="" />}</span>
                      ) : (
                        <span className="lo-ordner-ic"><FolderOpen /></span>
                      )}
                      <span className="lo-text"><b>{titelName(r)}</b><small>{n ? `${t.length} ${t.length === 1 ? "take" : "takes"}, ${n} ${n === 1 ? "cut" : "cuts"}` : "Nothing yet"}</small></span>
                      <ChevronRight />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Takes */}
            <div className="lo-sp">
              <div className="lo-sp-kopf"><span className="lbl">Takes</span><small>{takes.length || ""}</small></div>
              <div className="lo-sp-inhalt">
                {takes.length ? takes.map((t, i) => (
                  <button key={t.schluessel} className={`lo-ein ${i === ti ? "an" : ""}`} onClick={() => { setTi(i); setCi(0); }}>
                    <span className="lo-ordner-ic">{t.hier ? <UploadCloud /> : <FolderOpen />}</span>
                    <span className="lo-text"><b>{t.name}</b><small>{t.cuts.length} {t.cuts.length === 1 ? "cut" : "cuts"}{zeitpunktText(t.erstellt) ? `, ${zeitpunktText(t.erstellt)}` : ""}</small></span>
                    <ChevronRight />
                  </button>
                )) : (
                  <div className="lo-leer"><div><b>Nothing uploaded yet</b><span>Takes for this reel show up here the moment they land in its Drive folder.</span></div></div>
                )}
                {art === "reelforge" && onUploadFinishedVideo && konzept && (
                  <div className="lo-hoch">
                    <input ref={datei} type="file" accept="video/*" hidden onChange={async (e) => {
                      const f = e.target.files?.[0]; e.target.value = "";
                      if (!f) return;
                      setLaedtHoch(true);
                      await onUploadFinishedVideo(konzept.video.id, f);
                      setLaedtHoch(false);
                    }} />
                    <button className="lo-link" onClick={() => datei.current?.click()} disabled={laedtHoch}>
                      {laedtHoch ? <Loader2 className="lo-dreh" /> : <UploadCloud />} {laedtHoch ? "Uploading" : "Upload a video here"}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Cuts */}
            <div className="lo-sp">
              <div className="lo-sp-kopf"><span className="lbl">Cuts</span><small>{take ? take.name : ""}</small></div>
              <div className="lo-sp-inhalt flach">
                {take?.cuts.length ? (
                  <div className="lo-cuts">
                    {take.cuts.map((c, i) => {
                      const b = medienUrl(media, c.thumb);
                      return (
                        <button key={c.id} className={`lo-cut ${i === ci ? "an" : ""}`} onClick={() => setCi(i)}>
                          <span className="lo-bild">
                            {b ? <img src={b} alt="" loading="lazy" /> : c.id.startsWith("hier:") ? <video src={c.url} muted preload="metadata" /> : <span className="lo-kein">{c.mimeType.startsWith("video/") ? "Video" : "File"}</span>}
                            {dauer(c.durationMs) && <span className="tc">{dauer(c.durationMs)}</span>}
                          </span>
                          <span className="lo-cut-fuss"><span>{c.name.replace(/\.[a-z0-9]+$/i, "")}</span><em>{groesse(c.size)}</em></span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="lo-leer"><div><b>No cuts here</b><span>Pick a take on the left.</span></div></div>
                )}
              </div>
            </div>

            {/* Vorschau */}
            <div className="lo-sp lo-vor">
              <div className="lo-sp-kopf"><span className="lbl gold">Preview</span><small>{konzept ? "Sent reel in the corner" : ""}</small></div>
              <div className="lo-buehne">
                {cut && (videoSrc || bildSrc) ? (
                  <div className="lo-video" key={cut.id}>
                    {videoSrc ? <video src={videoSrc} poster={bildSrc ?? undefined} controls autoPlay muted loop playsInline /> : <img src={bildSrc!} alt="" />}
                    {konzept && (
                      <a className="lo-pip" href={konzept.video.sourceUrl} target="_blank" rel="noopener noreferrer" title="Open the original reel" style={{ background: konzept.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }}>
                        {konzept.video.thumbnailUrl && <img src={konzept.video.thumbnailUrl} alt="" />}<span>Sent</span>
                      </a>
                    )}
                  </div>
                ) : konzept ? (
                  <div className="lo-video nur-original" style={{ background: konzept.video.thumbGradient ?? DEFAULT_THUMB_GRADIENT }}>
                    {konzept.video.thumbnailUrl && <img src={konzept.video.thumbnailUrl} alt="" />}
                    <span className="lo-etikett">Sent reel</span>
                  </div>
                ) : (
                  <div className="lo-leer"><div><b>Nothing to show yet</b></div></div>
                )}
              </div>
              <div className="lo-vor-fuss">
                {cut ? (
                  <>
                    <div className="lo-datei">{cut.name}</div>
                    <div className="lo-datei-meta">
                      {[dauer(cut.durationMs), groesse(cut.size), cut.width && cut.height ? `${cut.width}×${cut.height}` : null, zeitpunktText(cut.createdTime)].filter(Boolean).map((x) => <span key={x}>{x}</span>)}
                    </div>
                  </>
                ) : (
                  <div className="lo-datei">{reel ? titelName(reel) : ""}</div>
                )}
                <div className="lo-vor-knoepfe">
                  {cut && !cut.id.startsWith("hier:") && <a className="btn btn-dark klein" href={cut.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open in Drive</a>}
                  {cut?.id.startsWith("hier:") && <a className="btn btn-dark klein" href={cut.url} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open video</a>}
                  {konzept && <a className="lo-link" href={konzept.video.sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> Original reel</a>}
                  {art === "reelforge" && onRequestRegeneration && konzept && (
                    wartet ? (
                      <span className="lo-wartet"><RotateCcw /> Regeneration requested</span>
                    ) : (
                      <button className="lo-link nach" onClick={() => setNachOffen((v) => !v)}><RotateCcw /> Request regeneration</button>
                    )
                  )}
                </div>
                {nachOffen && konzept && onRequestRegeneration && (
                  <div className="lo-nach">
                    <div className="lo-gruende">
                      {GRUENDE.map((g) => <button key={g} className={g === grund ? "an" : ""} onClick={() => setGrund(g)}>{g}</button>)}
                    </div>
                    <small className={isFreeReason(grund) ? "frei" : ""}>{isFreeReason(grund) ? "Quality issue, free replacement." : "Creative change, may be billable."}</small>
                    <textarea value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="What should change?" rows={2} />
                    <div className="lo-nach-fuss">
                      <button className="btn btn-dark klein" onClick={() => setNachOffen(false)}>Cancel</button>
                      <button className="btn btn-gold klein" onClick={() => { onRequestRegeneration(konzept.video.id, grund, notiz.trim()); setNachOffen(false); setNotiz(""); }}>Send request</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        {!laden && !fehler && !baum?.batch && !baum?.delivery && (
          <p className="lo-hinweis">This delivery was sent before ReelForge created Drive folders automatically, so there's no folder to show yet.</p>
        )}
      </div>
    </div>
  );
}
