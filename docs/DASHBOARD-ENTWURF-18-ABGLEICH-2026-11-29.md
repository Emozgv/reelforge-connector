# Dashboard: Entwurf 18 gegen die echte App

Stand 29.11.2026. Alles ist lokal und nicht veröffentlicht.

Vergleichsbild bei gleicher Breite: `design/preview/entwurf-18/vergleich-entwurf18-app.png`.

## Sicherung und Rücknahme

- Die Seite vor Entwurf 18 liegt unter `design/preview/entwurf-18/DashboardPage-vor-Entwurf-18.tsx.txt`.
- Der Stand vor diesem Abgleich liegt unter `design/preview/entwurf-18/sicherung-2026-11-29/`. Dort sind Dashboard, Stildatei, App, Aktivitäts-Laden und Collections-Speicher gesichert.
- Die Sydney-Freigabe ist seit 29.11. abends eingespielt, mit Emres Freigabe. Sie liegt in `supabase/migrations/20261129_syd_uebergaben_lesen.sql`, der Befehl zum Zurücknehmen steht darin.
- Die Seitenleiste vor Entwurf 18 liegt unter `design/preview/entwurf-18/sicherung-2026-11-29/Sidebar-vor-Entwurf-18.tsx.txt`.

## Was beim Abgleich geändert wurde

| Abweichung | Korrektur |
|---|---|
| „Review“ statt „Approve“ bei gelieferten Batches | „Approve“ gibt jetzt wirklich frei, über dieselbe Funktion wie im Library-Menü. Ein Klick auf die Zeile öffnet die Library. Während der Freigabe steht „Approving…“, ein Fehler erscheint an Ort und Stelle. |
| „View all“ bei der Aktivität führte in die Collections | Klappt jetzt alle geladenen Einträge im gewählten Zeitraum auf, zum Beispiel „View all (24)“ und zurück mit „Show less“. |
| Zeitraum-Schalter ohne sichtbare Wirkung | Der gewählte Zeitraum steht jetzt als Unterzeile bei der Aktivität („Last 30 days“). |
| „Concept added“ wurde nur gruppiert, wenn die Einträge direkt hintereinander lagen | Gruppiert wird jetzt je Collection und Tag, auch wenn andere Ereignisse dazwischen liegen. |
| „View all“ bei Recent Concepts führte in den Creativity Hub | Führt jetzt in die Collections, wo die gespeicherten Konzepte liegen. |
| Kennzahl „Delivered“ führte in die Production | Führt jetzt in die Library, wo die gelieferten Batches liegen. |
| Statusanzeige oben nur manchmal klickbar | Öffnet immer die Production. |
| Hell-Modus und Hilfe sahen klickbar aus, taten aber nichts | Sind sichtbar gesperrt, mit dem Hinweis „not available yet“. Beides gibt es im Produkt noch nicht. |
| Fehler beim Laden wurden als „nichts da“ gezeigt | Eigene Fehlermeldungen für Collections (Band oben), Kontingente (mit „Try again“) und Aktivität. |
| Sydney-Übergaben fehlen | Blockiert, siehe unten. Die App liest nur noch die erlaubten Spalten, damit die Freigabe eng bleiben kann. |

## Was bewusst anders ist oder fehlt

| Was | Warum | Was nötig wäre | Folge für den Nutzer |
|---|---|---|---|
| **Sydney-Übergaben** (In Production, Delivered, Pipeline, „at Sydney“, Hinweis bei den Creators) | Die App darf die Tabelle nicht lesen. Die Leseregel gibt es seit 12.10., die Grundfreigabe nie. | Freigabe einspielen (wartet auf Emre). | Sydney-Batches zählen als Entwurf. Heute stehen „In Production“ und „Delivered“ auf 0 statt 1. Production und Library sind genauso betroffen. |
| **„Reply“ bei Rückfragen** (im Entwurf mit Fragetext) | Rückfragen der Produktion haben heute keinen Text und keinen Antwortweg. Das ist Lücke 1 im Kernworkflow. | Rückfrage mit Text und Antwort über die Brücke zu ReelForge Internal. | Es steht nur „Production needs your input“. Der Knopf heißt „Open“ und öffnet die Collection. |
| **„Hängt fest“** nach vereinbarter Zeit | Die Lieferzeit ist freier Text („2 Days“), es gibt kein Annahmedatum im Client. | Strukturierte Frist, oder eine Entscheidung, ab wann etwas als hängend gilt. | Markiert wird nur: Deadline vorbei und nichts geliefert. |
| **Hell-Modus, Hilfe** | Gibt es im Produkt nicht. | Eigene Funktionen, nicht Teil von Entwurf 18. | Die Knöpfe sind sichtbar gesperrt. |
| **Seitenleiste** | Sie ist auf jeder Seite dieselbe. Eine Änderung träfe alle Reiter, nicht nur das Dashboard. | Emres Entscheidung. | Kleine Unterschiede: Im Entwurf zeigt ein goldener Strich links den aktiven Punkt, in der App ist es eine gold umrandete Fläche mit Pfeil. Dazu kommen Trennlinien zwischen den Gruppen. |
| **Aktualisieren ohne Neuladen** | Die Collections werden einmal beim Start geladen. Das ist Lücke 3 im Kernworkflow. | Live-Aktualisierung im Collections-Speicher. | Statusänderungen aus der Produktion erscheinen erst nach Neuladen der App. Aktivität und Kontingente laden bei jedem Öffnen des Dashboards neu. |
| **Beispielzeilen, Vorschau-Schalter** | Nur im Entwurf. | – | Rückfrage und hängender Batch erscheinen nur, wenn es sie wirklich gibt. |

## Tests am 29.11.2026 (lokale App, angemeldet als Owner)

- **Daten gegen die Datenbank geprüft:**
  - 75 Konzepte. Der Entwurf zeigte 68 als festen Wert.
  - Verbrauch je Creator im laufenden Zeitraum: Lara 0 von 120. Ihre 13 Reels aus einem früheren Zeitraum zählen richtigerweise nicht. Carolina 0 von 25. Jordan 0 von 5, ohne Enddatum. Riley ist gekündigt und wird deshalb als „no active plan“ geführt.
  - 23 einzelne „Concept added“ bei Entertainment Content. Das erste Konzept kam mit dem Anlegen der Collection.
- **Klicks:**
  - Review- und Approve-Zeile öffnet die Library.
  - Creator-Zeile öffnet das Profil, „Zurück“ führt aufs Dashboard.
  - Zeitraum 7/30/90 filtert die Aktivität.
  - „View all (24)“ und „Show less“ funktionieren.
- **Fehlerfälle**, mit im Browser gesperrten Schreibzugriffen:
  - Approve bei Netzabbruch: Die Meldung erscheint, der Batch bleibt stehen. In der Datenbank wurde danach geprüft, dass nichts freigegeben wurde.
  - Kontingente nicht ladbar: Meldung erscheint, „Try again“ lädt sie nach.
  - Aktivität nicht ladbar: Meldung erscheint.
- **Breiten:** 1440, 1280, 1100 und 1024 Pixel. Nichts läuft über den Rand, kein seitliches Scrollen. Bei 1280 wird nur die Unterzeile „Your decisions“ gekürzt.
- **Konsole:** keine neuen Fehler durch das Dashboard. Die vorhandenen Meldungen stammen von Research Accounts und dem nicht laufenden Connector.
- **Typprüfung:** fehlerfrei.
- **Nicht live getestet:**
  - Leerer Workspace, weil es keinen gibt. Die Leertexte sind aber im Code und entsprechen denen des Entwurfs.
  - Fehler beim Laden der Collections, weil das nur beim Start der App passiert.
  - Eine echte Rückfrage und ein echter hängender Batch, weil es heute keine gibt.

## Sydney-Freigabe (eingespielt am 29.11.2026 mit Emres Freigabe)

```sql
grant select (id, collection_id, workspace_id, note, status, delivery_url, created_at, updated_at)
  on client_os.syd_submissions to authenticated;
```

- Es ist keine pauschale Freigabe. Nur diese acht Spalten werden lesbar.
- Welche Zeilen jemand sieht, regelt weiterhin die bestehende Regel: nur die der eigenen, aktiven Agency.
- Gesperrt bleiben die internen Felder (wer zugeteilt ist, wer angelegt hat), das Ändern und der Zugriff ohne Anmeldung.

Der Probelauf wurde mit Rücknahme gemacht. Dafür wurde vorübergehend eine zweite Agency mit eigener Übergabe angelegt:

| Prüfung | Ergebnis |
|---|---|
| Agency A (Emre) | sieht 9 eigene, 0 von Agency B |
| Agency B | sieht 1 eigene, 0 fremde |
| angemeldet, aber in keiner Agency | sieht 0 |
| zugeteilter Mitarbeiter, angelegt von | gesperrt |
| Ändern | gesperrt |
| nicht angemeldet | gesperrt |

Nach dem Probelauf wurde geprüft: Es ist nichts zurückgeblieben, keine zweite Agency, kein Testnutzer, keine Freigabe.

## Nachtrag 29.11.2026 abends: Sydney freigegeben, Seitenleiste wie im Entwurf

**Sydney.** Die Freigabe ist eingespielt und danach echt geprüft, mit Rücknahme des Prüflaufs:
- Emre sieht 9 eigene Übergaben, ein angemeldeter Fremder sieht 0.
- Interne Felder, das Ändern und der Zugriff ohne Anmeldung sind gesperrt.
- Nur die acht genannten Spalten sind lesbar.

Was sich dadurch in der App zeigt:
- **Dashboard:** In Production 1 („1 batch at Sydney“), Delivered 1. Saved steht auf 8 statt 10, „Entertainment Content“ steht als „at Sydney“ in Produktion, und bei Carolina steht „Sydney batch not counted“.
- **Production:** zeigt 9 Sydney-Batches mit SYD-Schild, „In Production“ steht auf 1.
- **Library:** zeigt 3 gelieferte Sydney-Batches mit SYD-Schild.

Zwei Fehler, die erst durch das Lesen sichtbar wurden, sind behoben:
- Das Datum der Sydney-Batches stand als Rohzeit da („2026-10-13T11:11…“). Jetzt steht es wie bei allen Batches da („13 Oct 2026 · 12:11“). Die Änderung ist im Collections-Speicher und macht genau das, was der Kommentar dort schon versprach.
- Die Production ordnete laufende Sydney-Batches einem Status zu, den es nicht gibt. Sie fehlten deshalb in „In Production“. Jetzt zählen sie dort.

**Seitenleiste.** Sie ist jetzt wie im Entwurf: 232 Pixel breit, aktiver Punkt mit heller Fläche und goldenem Strich am Rand, kein Pfeil, keine Trennlinien, Schriftgrößen und Abstände wie im Entwurf. Gemessen liegen alle Einträge pixelgenau auf denen des Entwurfs.
- Gleich geblieben sind Einträge, Ziele, Sichtbarkeit (Billing, Admin, Sydney), das Testkonto und das Abmelden. Abmelden erscheint beim Darüberfahren über dem Namen.
- Weggefallen ist das leuchtende Goldlicht am linken Rand der Leiste. Der Entwurf hat es nicht.
- Getestet: alle 12 Reiter angeklickt, der richtige ist jeweils markiert, nirgends seitliches Scrollen. Keine neuen Konsolenfehler. Die vorhandenen stammen von Research Accounts (Vorschaubilder-Zwischenspeicher, Connector).

**Schon vorher vorhanden, nicht angefasst:**
- Das Testkonto-Menü klappt nach unten auf und liegt deshalb unterhalb des Bildschirms. Das betrifft nur Plattform-Admins und war vorher genauso.
- In der Production steht bei jeder Zeile die Quelle „ReelForge“, auch bei Sydney-Batches. Das SYD-Schild steht daneben.

## Nachtrag 29.11.2026, spät: Testkonto-Menü und Vorschaubilder im Research-Archiv

**Testkonto-Menü:** Es klappt jetzt nach oben auf statt nach unten und ist ganz zu sehen. Getestet in der App. Die Sicherung liegt unter `sicherung-2026-11-29/TestAccountButton-vor-Umdrehen.tsx.txt`.

**Vorschaubilder im Research-Archiv: Befund**
- Die Fehler kamen von Instagram, das die Bilder verweigerte. Instagrams Bildadressen laufen nach etwa vier Tagen ab.
- Die App versuchte bei jedem Öffnen des Archivs „Lifestyle“ zwölf Bilder zu sichern, deren Adressen schon seit dem 13.11. abgelaufen waren. Das ergab jedes Mal zwölf Fehler und belegte die zwölf Plätze, die für rettbare Bilder gedacht sind.
- Bestand vor der Behebung: 2.591 Bilder waren gesichert. 1.274 Bilder sind endgültig verloren (Funde zwischen August und dem 08.11.), Instagram gibt sie nicht mehr her. 255 Bilder aus dem Konto „Non-Sexual / Entertainment“ (Funde vom 26.11.) waren noch rettbar, ihre Adressen wären am 30.11. ab etwa 23:44 deutscher Zeit abgelaufen.

**Behoben**
- Die 255 Bilder sind über den Nachhol-Weg des Dienstes gesichert, in Portionen von 8 bis 10. Größere Portionen überfordern den Dienst. Rettbar sind jetzt 0, drei Stichproben sind abrufbar.
- Die App überspringt jetzt Bilder, deren Instagram-Adresse schon abgelaufen ist. Geprüft: Das Archiv „Lifestyle“ lädt ohne einen einzigen Sicherungsversuch. Vorher waren es 12 Fehler bei jedem Laden. Die Sicherung liegt unter `sicherung-2026-11-29/ResearchAccountsPage-vor-Thumbnail-Fix.tsx.txt`.

**Offen, wartet auf Emres Entscheidung**
- Neue Reels werden nur gesichert, wenn jemand das Archiv öffnet, und dann höchstens 12 auf einmal. Bleibt ein Konto vier Tage zu, gehen die Bilder verloren.
- Vorschlag: ein täglicher Nachhol-Lauf im Hintergrund, so wie es den täglichen Aufräum-Lauf schon gibt. Er müsste in kleinen Portionen laufen.

**Nebenbei gesehen, nicht angefasst:** Der Fünf-Minuten-Wächter für die Caption-Maschine meldet einen Fehler, weil er den Mietrechner-Anbieter nicht erreicht. Das hat mit Dashboard und Archiv nichts zu tun.
