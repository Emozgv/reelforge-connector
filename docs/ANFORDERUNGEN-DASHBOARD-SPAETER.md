# Dashboard: Anforderungen für später

Stand 26.11.2026 · Entscheidung von Emre · **nicht umsetzen, bevor der Kernworkflow vollständig läuft**

## Entscheidung

- **Entwurf 13** bleibt die vorläufige visuelle Grundlage des Dashboards (Vorschau im Design-Ordner, nicht in der App).
- Es gibt **kein weiteres Redesign** des Dashboards.
- **Zuerst** wird der Kernworkflow fertig: Research → Konzept → Collection → Übergabe → Produktion → Lieferung → Feedback.
- Für alle drei Anforderungen gilt: keine erfundenen Kennzahlen und keine Warnungen ohne echte Datengrundlage.

## Die drei priorisierten Informationen

### 1. Was wartet auf eine Entscheidung oder Rückmeldung?

- **Inhalt:**
  - Rückfragen der Produktion ("Check Inbox").
  - Gelieferte Batches ohne Freigabe.
  - Später auch Regenerationswünsche, die auf Antwort warten.
- **Daten heute:** Status und Freigabe sind echt erfasst. Die Rückfrage selbst hat aber keinen Inhalt, nur einen festen Satz.
- **Voraussetzung im Workflow:** Die Rückfrage braucht einen Text und einen Antwortweg (siehe Kernworkflow, Punkt 1).
- **Platz in Entwurf 13:** Diese Information ersetzt später "Up next".

### 2. Wie steht die Content-Lieferung je Creator im aktuellen Abrechnungszeitraum?

- **Inhalt:** wie viele Reels in diesem Zeitraum geliefert sind, gemessen am Monatskontingent plus Bonus.
- **Daten heute:**
  - Die Datenbank zählt den Verbrauch bereits je Abrechnungszeitraum und setzt das Kontingent beim Senden durch. Billing zeigt diese Zahl.
  - Nur das Creator-Profil rechnet noch über die ganze Laufzeit.
  - Korrektur zu Entwurf 17: Eine neue Zählung ist **nicht** nötig. Nötig ist nur, dass die Anzeige die bestehende Zählung je Zeitraum verwendet.
- **Offene Frage:** Zählt "geliefert" (fertig) oder "verbraucht" (gesendet)? Die Datenbank zählt heute "gesendet".
- **Platz in Entwurf 13:** Diese Information erweitert die Creator-Zeilen.

### 3. Welche Übergaben oder Produktionen hängen fest?

- **Inhalt:**
  - Übergaben ohne Lieferung über einer festen Zeitschwelle.
  - Collections, deren Deadline überschritten ist.
- **Daten heute:**
  - Sendezeitpunkt, Status und Deadline sind echt erfasst.
  - Die geschätzte Dauer ist Freitext ("2 Days") und deshalb nicht auswertbar.
- **Offene Entscheidung:** Ab welcher Zeitschwelle gilt eine Übergabe als "hängend"?
- **Platz in Entwurf 13:** Betroffene Zeilen werden in der Pipeline-Liste markiert. Es gibt kein eigenes Modul.

## Ausdrücklich nicht jetzt

Neue Dashboard-Funktionen, Performance-Zahlen, Content-Ziele über das Paket hinaus, Aufgaben und Zuständigkeiten, interner Freigabeprozess. Die vollständige Herleitung steht in Entwurf 17 (Design-Ordner).
