-- Gezogene Reihenfolge der Collections einer Creatorin (Collections-Seite).
-- Nur ein zusaetzliches Feld; die bestehenden Zeilenregeln der Tabelle
-- (nur eigene Workspace-Creator lesen/aendern) gelten unveraendert.
alter table client_os.creators add column if not exists collection_order text[];
