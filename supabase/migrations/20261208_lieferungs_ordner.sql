-- 08.12.2026: Lieferungs-Ordner entsteht beim Senden.
-- Merkt sich je Uebergabe den Drive-Ordner, den reelforge-drive
-- (client_send_folders) direkt nach dem Senden anlegt. Rechte: syd_submissions
-- vergibt Leserechte je Spalte, dort ist die neue Spalte fuer Nutzer nicht
-- sichtbar. submissions vergibt SELECT/INSERT fuer die ganze Tabelle, dort
-- kann ein Nutzer die Spalte in Zeilen der EIGENEN Agentur lesen bzw. beim
-- Anlegen setzen. Das ist unschaedlich: client_batch_tree liest einen Ordner
-- nur, wenn er direkt im Finished-Ordner der Creatorin dieser Lieferung
-- liegt. Zeilenrechte und bestehende Spaltenrechte bleiben unveraendert.
alter table client_os.submissions add column if not exists batch_folder_id text;
alter table client_os.syd_submissions add column if not exists batch_folder_id text;
