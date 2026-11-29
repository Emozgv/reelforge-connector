# Kernworkflow: Stand und fehlende Schritte

Stand 26.11.2026.

**Geprüft wurde:**

- der Workspace-Code;
- die Datenbank (nur gelesen, nichts verändert): Funktionen, Automatiken, Live-Zahlen;
- die Produktionsseite ReelForge Internal (aktiver Ordner, Stand 2.16.43).

Nichts wurde geändert.

**Zeichen:**

- ✅ funktioniert vollständig
- 🟡 funktioniert, aber unvollständig
- ⬜ reiner Platzhalter
- [abgeleitet] heißt: aus dem Code gelesen, nicht nachgestellt.

## Live-Stand der Datenbank

- **Übergaben an ReelForge:** 6 geliefert, davon 5 freigegeben, und 5 abgebrochen.
- **Übergaben an Sydney:** 3 geliefert, 1 in Arbeit und 5 abgebrochen.
- **Regenerationswünsche:** 0.
- **Collections:** 10, alle im Status "Draft".

## Der Weg Schritt für Schritt

| Schritt | Stand | Was geht | Was fehlt |
|---|---|---|---|
| **Research → Konzept** | ✅ / 🟡 | Hub-Suche, Research-Bühne, Quicksave, Speichern in eine Collection, dauerhafte Videokopie | Speicherfehler sind unsichtbar, denn "Saved" erscheint vor dem Speichern. Beim Speichern aus dem Archiv gehen Caption und Kennzahlen verloren. "Unsave" im Hub entfernt nichts. Ob Instagram-Videos dauerhaft gesichert werden, ist unbewiesen. |
| **Konzept → Collection** | ✅ | Status je Konzept, Notiz, Direction, Deadline, Priorität, Versionen, Creator-Zuweisung | – |
| **Collection → Übergabe** | 🟡 | Senden ab 10 Konzepten, Resend-Warnung, Kontingent wird von der Datenbank je Abrechnungszeitraum durchgesetzt, gekündigte Pakete werden gesperrt | 1) **Die Produktion sieht nur die Batch-Notiz und die Konzept-Notizen.** Direction, Deadline und Priorität der Collection kommen nicht an. 2) [abgeleitet] **Über dem Kontingent entsteht eine leere Übergabe.** Die Übergabe wird zuerst angelegt, die Konzepte werden danach abgelehnt. Die Collection steht dann auf "Sent" und die Meldung lautet "not all concepts could be attached". 3) Ein Creator **ohne Paket** kann unbegrenzt senden. |
| **Übergabe → Produktion** | ✅ / 🟡 | Internal nimmt an und setzt "In Arbeit", geschätzte Dauer, Abbruch (gibt das Kontingent zurück), Videos per Bulk Download | **Rückfrage ohne Inhalt:** Internal kann nur auf "Need Client Info" schalten. Der Kunde sieht einen festen Satz und kann nicht antworten. Weiter geht es nur auf der Produktionsseite ("Resume"). ⬜ |
| **Produktion → Lieferung** | 🟡 | Drive-Ordner vorbereiten, "Mark Finished" schreibt den Lieferlink zurück, die Library zeigt die Lieferung | 1) **Status und Lieferlink erscheinen erst nach Neuladen der Seite.** 2) Das fertige Video kommt nicht in den Workspace, die Lieferung endet beim Drive-Link. 3) Download und Download ZIP sind ⬜. 4) Sydney-Lieferungen lassen sich in der Library nicht öffnen. |
| **Lieferung → Feedback** | 🟡 / ⬜ | Freigabe und Favorit funktionieren und werden benutzt | **Ein Regenerationswunsch erreicht die Produktion nicht.** Internal hat keinen Zugriff darauf, nur das ReelForge-Admin-Dashboard zeigt ihn. Der Kunde bekommt keinen Status zurück. Der Ablauf wurde noch nie benutzt. "Notes from ReelForge" ist ⬜. |

## Was unbedingt fertig werden muss, priorisiert

Maßstab: Kann eine Agentur den ganzen Weg im Produkt gehen, ohne auf Telegram, Drive-Suche oder Nachfragen auszuweichen?

1. **Rückfrage mit Inhalt und Antwort.**
   - Die Produktion schreibt eine Frage, der Kunde sieht sie an der Übergabe und antwortet.
   - Erst die Antwort setzt die Arbeit fort.
   - Betrifft Workspace und Internal.
2. **Regeneration erreicht die Produktion und meldet zurück.**
   - Internal sieht offene Wünsche je Lieferung und kann sie annehmen und erledigen.
   - Der Kunde sieht diesen Stand.
   - Danach einmal echt durchspielen.
   - Betrifft Workspace und Internal.
3. **Änderungen ohne Neuladen.**
   - Status und Lieferlink werden nachgeladen, sobald man zum Tab zurückkehrt. Billing macht das heute schon so.
   - Kleinste Lösung, nur im Workspace.
4. **Vollständige Übergabe.**
   - Direction, Deadline und Priorität der Collection gehen mit an die Produktion.
   - Betrifft die Datenbank-Brücke und die Anzeige in Internal.
5. **Saubere Kontingent-Grenze.**
   - Vor dem Senden prüfen und klar sagen, wie viel noch frei ist.
   - Eine abgelehnte Übergabe darf keine leere Hülle hinterlassen.
   - Dazu eine Entscheidung: Ist Senden ohne Paket erlaubt?
6. **Lieferweg festlegen.**
   - Drive ehrlich als offiziellen Lieferweg zeigen und die toten Download-Knöpfe entfernen.
   - Oder später das fertige Video automatisch zurückbringen. Das ist die größere Lösung.
7. **Speicherfehler sichtbar machen** (Research → Konzept), damit kein Konzept still verloren geht.

**Nicht nötig für einen vollständigen Ablauf:**

- Auswahl einzelner Konzepte beim Senden;
- Archiv-Felder beim Speichern;
- Regeneration frei oder kostenpflichtig nach Qualitätsurteil (eine Entscheidung, keine Lücke);
- Sydney in der Library öffnen, nur falls Sydney Teil des Agentur-Ablaufs ist.

## Zu entscheiden, bevor gebaut wird

- **Rückfragen:** Darf es mehrere Hin-und-Her-Nachrichten geben, oder nur eine Frage und eine Antwort?
- **Regeneration:** Entscheidet die Produktion über kostenlos oder kostenpflichtig, oder bleibt das beim gewählten Grund?
- **Senden ohne Paket:** sperren, warnen oder erlauben?
- **Lieferweg:** Drive als offizieller Weg, oder das Video im Workspace?
