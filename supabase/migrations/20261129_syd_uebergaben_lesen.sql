-- NICHT EINGESPIELT. Wartet auf Emres ausdrueckliche Freigabe (29.11.2026).
--
-- Problem: Die Leseregel "workspace members can view syd submissions" gibt es
-- seit 12.10.2026, die Grundfreigabe dazu aber nie. Folge: Die App darf die
-- Tabelle gar nicht lesen ("permission denied"), Sydney-Uebergaben fehlen in
-- Dashboard, Production und Library.
--
-- Korrektur: Lesen NUR der Spalten, die der Workspace braucht. Welche ZEILEN
-- jemand sieht, regelt weiterhin die bestehende Regel: nur die der eigenen,
-- aktiven Agency. Interne Felder (assigned_va_id, created_by) bleiben gesperrt.
-- Kein Schreiben, kein Loeschen, nichts fuer nicht Angemeldete.
--
-- Probelauf mit Ruecknahme am 29.11.2026 (zweite Agency kuenstlich angelegt):
--   Agency A sieht 9 eigene, 0 von B. Agency B sieht 1 eigene, 0 fremde.
--   Angemeldet ohne Agency: 0. Interne Felder: gesperrt. Aendern: gesperrt.
--   Nicht angemeldet: gesperrt.

grant select (id, collection_id, workspace_id, note, status, delivery_url, created_at, updated_at)
  on client_os.syd_submissions to authenticated;

-- Rueckgaengig:
-- revoke select (id, collection_id, workspace_id, note, status, delivery_url, created_at, updated_at)
--   on client_os.syd_submissions from authenticated;
