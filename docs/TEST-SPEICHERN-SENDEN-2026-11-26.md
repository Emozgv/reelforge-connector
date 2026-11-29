# Speichern und Senden zuverlässig machen

Stand 26.11.2026. Die App-Änderungen sind lokal und uncommittet. Die Datenbank-Funktion ist seit 26.11.2026 abends **eingespielt**, mit Emres Freigabe. Die veröffentlichte App sendet weiter auf dem alten Weg, bis die neue Fassung veröffentlicht wird.

## 1. Speichern eines Konzepts (Creativity Hub, Research Accounts)

**Bestätigt am Code.**

- Das Speichern-Fenster zeigte "Saved to …" und setzte die Markierung "Saved" sofort beim Klick, also bevor gespeichert war.
- Die Speicher-Funktion meldete nicht zurück, ob es geklappt hat.
- Ein Fehler erschien nur in der Collections-Ansicht.
- Wurde mit "New collection" eine Collection angelegt und scheiterte danach das erste Konzept, blieb das vollständig still.

**Korrektur:**

- Die Speicher-Funktionen melden jetzt Erfolg oder Fehler zurück. "Schon in dieser Collection" zählt als gespeichert.
- Das Speichern-Fenster wartet auf diese Antwort:
  - Während des Speicherns sind alle Speicher-Knöpfe gesperrt, Quick Save zeigt "Saving…".
  - Die Bestätigung erscheint erst nach Erfolg.
  - Bei einem Fehler bleibt das Fenster offen, und eine Zeile unter der Notiz nennt den Fehler.
- Die Markierung "Saved" in Hub und Research wird erst nach Erfolg gesetzt.
- Beim Ein-Klick-Speichern im Hub (Detailansicht) wird ein zweiter Klick ignoriert, solange das Speichern noch läuft.
- Rohe Datenbank-Meldungen erscheinen nicht im Fenster.

## 2. Senden über dem Kontingent

**Bestätigt und nachgestellt.** Der Probedurchlauf lief in der echten Datenbank, als angemeldeter Owner mit allen Zugriffsregeln, und wurde danach vollständig zurückgenommen. Ergebnis:

| Was | Ergebnis |
|---|---|
| Konzepte anhängen | abgelehnt: "exceeds the creator's remaining reel allowance (24 used of 5 …)" |
| Übergabe | **existiert trotzdem, mit 0 Konzepten** |
| Collection-Status | **"Sent"** |
| Für die Produktion sichtbar | **ja** |
| Verbrauch gebucht | nein |

**Ursache:** Die App legte die Übergabe und ihre Konzepte in zwei getrennten Anfragen an. Die Kontingent-Prüfung sitzt erst an der zweiten. Die erste Anfrage war zu diesem Zeitpunkt schon gespeichert und konnte von der App auch nicht mehr gelöscht werden, weil Kunden keine Übergaben löschen dürfen.

Danach setzte die App die Collection trotzdem auf "Sent", trug die leere Übergabe in die Liste ein und schrieb in den Verlauf. Jeder weitere Versuch erzeugte eine weitere leere Übergabe. Ein Netzabbruch zwischen beiden Anfragen hätte dasselbe ausgelöst.

**Korrektur:**

- Eine neue Datenbank-Funktion legt Übergabe und Konzepte in einem Schritt an: entweder alles oder nichts.
- Es gelten dieselben Zugriffsregeln und Prüfungen wie bisher, Kontingent und gekündigtes Paket eingeschlossen. Es gibt keine neue Geschäftsregel.
- Jeder Sendeversuch trägt eine Kennung. Sie bleibt gleich, bis ein Senden bestätigt ist, auch über Schließen und Wiederöffnen hinweg. Ein Wiederholen nach Netzabbruch oder Doppelklick legt deshalb nie eine zweite Übergabe an.
- Status "Sent", Verlauf und Liste werden erst nach bestätigtem Erfolg gesetzt.
- Die Kontingent- und Paket-Meldung der Datenbank wird im Klartext gezeigt. Alles andere bekommt den Satz "Couldn't send to ReelForge — please try again. Trying again won't send it twice."

## Tests

### Datenbank-Funktion

Probedurchlauf mit Rücknahme. Danach geprüft: Die Funktion existiert nicht, nichts ist zurückgeblieben.

| Fall | Ergebnis |
|---|---|
| Über dem Kontingent | abgelehnt, **0 Reste** |
| Im Kontingent (24 von 25) | Übergabe mit 24 Konzepten, 24 Verbrauch, Produktion sieht sie |
| Dieselbe Anfrage noch einmal | dieselbe Übergabe, weiterhin 1 Übergabe, 24 Konzepte, 24 Verbrauch |
| Gekündigtes Paket | abgelehnt, 0 Reste |
| Fremde oder unbekannte Collection | abgelehnt |
| Ausführungsrecht | nur angemeldete Nutzer |

### Lokale App

Jede schreibende Anfrage an die Datenbank wurde im Browser abgefangen. Danach geprüft: 0 neue Übergaben, 0 neue Konzepte, 0 neue Collections.

| Fall | Ergebnis |
|---|---|
| Quick Save bei Netzabbruch | "Saving…", gesperrt, 1 Anfrage trotz zweitem Klick, Fehlerzeile, kein "Saved" |
| In eine Collection speichern bei Serverfehler | Fehlerzeile, keine Bestätigung |
| Neue Collection, Server lehnt ab | verständlicher Satz statt roher Meldung, keine Bestätigung |
| Reel nach Fehlschlag im Archiv | nicht als gespeichert markiert |
| Senden bei Netzabbruch | "Sending…", Abbrechen und Senden gesperrt, Fehler im Fenster, Collection bleibt "Draft" |
| Senden wiederholen | dieselbe Kennung, also keine doppelte Übergabe |
| Schließen, wieder öffnen, erneut senden | dieselbe Kennung |
| Kontingent überschritten | Meldung im Klartext, Collection bleibt "Draft" |

### Typprüfung und Lint

- Die Typprüfung ist fehlerfrei.
- Lint meldet nur ältere Warnungen in Zeilen, die nicht geändert wurden.

## Noch offen

- **Datenbank-Funktion:** eingespielt. Danach geprüft: Sie ist vorhanden, nur angemeldete Nutzer dürfen sie ausführen, und die lokale App erreicht sie. Ein Aufruf mit leerer Liste wurde mit "Nothing to send." abgelehnt, nichts wurde angelegt.
- **Erfolgsfall echt prüfen.** Ein echtes Senden legt einen echten Auftrag an, den die Produktion sieht, und verbraucht Kontingent. Bricht die Produktion ihn ab, wird der Verbrauch zurückgegeben. Ein echtes Speichern legt ein echtes Konzept an.
- **Hub, Ein-Klick-Speichern:** Scheitert es, bleibt der Knopf auf "Save". Eine eigene Fehlermeldung gibt es dort nicht. Neue Oberfläche wurde bewusst nicht gebaut.
- **Nebenbefund, nicht geändert:** Kunden dürfen beim Anlegen einer Übergabe heute auch Status und Lieferlink mitschicken, so stehen die Spaltenrechte in der Datenbank. Das sollte vor fremden Agenturen geschlossen werden.

## Rückgängig machen

- **App:** die Änderungen an den vier Dateien zurücknehmen (Collections-Speicher, Speichern-Fenster, Hub, Research).
- **Datenbank**, nach dem Einspielen: die Funktion `create_submission` wieder entfernen. Der Befehl steht in der Migrationsdatei.
