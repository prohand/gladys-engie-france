# Engie France

Hol dein **Engie**-Kundenkonto (Privatkunden, Frankreich) in Gladys: Strom- und Gasverträge, der Verbrauch jedes Tages, der kWh-Preis, Rechnungen und der offene Betrag. Die Integration liefert außerdem die **Vertragsvorlagen** der Engie-Angebote Elec Référence (Grundtarif und Nebenzeit) und Elec Car (Super-Nebenzeit), damit Gladys die Kosten deines Verbrauchs berechnet.

> Inoffizielle Integration: Engie veröffentlicht keine API. Sie nutzt denselben Dienst wie die Engie-App, wie die Home-Assistant-Integration, an der sie sich orientiert. Engie kann ihn jederzeit ändern.

## Installation

1. Öffne in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suche nach **Engie France** und klicke auf **Installieren**.
3. Warte, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

1. Öffne den Tab **Konfiguration** der Integration.
2. Gib die **E-Mail-Adresse** und das **Passwort** deines Engie-Kundenbereichs ein (die der Engie-App) und speichere.
3. Klicke auf **Anmelden**.
   - Verlangt Engie einen Bestätigungscode, wird er dir gesendet (SMS oder E-Mail); mit einer Authentifizierungs-App öffnest du diese. Gib den Code unter **Code bestätigen** ein.
   - Der Code wird nur einmal verlangt: Die Sitzung wird im Volume `/data` der Integration gespeichert und automatisch erneuert.
4. Öffne den Tab **Erkennung** und füge die Geräte hinzu.

Das **Aktualisierungsintervall** (standardmäßig 6 Stunden, 1 bis 24) legt fest, wie oft das Konto gelesen wird. Engie veröffentlicht den Verbrauch eines Tages am nächsten Tag: Einige Abrufe pro Tag genügen.

Weitere Schaltflächen der Konfigurationsseite:

- **Jetzt aktualisieren**: liest das Konto sofort;
- **Meine Preise anzeigen**: die kWh-Preise und der Grundpreis laut Engie sowie die in Gladys zu wählende Vertragsvorlage;
- **Abmelden**: vergisst die gespeicherte Sitzung.

## Geräte

| Gerät                                          | Werte                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Engie – Compte …** (eins pro Vertragskonto)  | Offener Betrag, Betrag und Datum der letzten Rechnung, Datum der nächsten Rechnung                                         |
| **Engie – Électricité (…)** (eins pro Vertrag) | Tagesverbrauch (kWh), von Engie berechnete Tageskosten, kWh-Preis brutto, monatlicher Grundpreis brutto, Name des Angebots |
| **Engie – Gaz (…)** (eins pro Vertrag)         | Täglicher Gasverbrauch (kWh), Tageskosten, kWh-Preis brutto, monatlicher Grundpreis brutto, Name des Angebots              |

Die Tage werden datiert veröffentlicht, sobald das Gerät hinzugefügt ist, mit dem Verlauf der letzten 35 Tage. Der laufende Tag wird nie veröffentlicht: Engie vervollständigt ihn am nächsten Tag.

## Energieverträge: die Engie-Vorlagen

Öffne in Gladys **Energie → Verträge**, lege einen Vertrag für das Gerät **Engie – Électricité** an (oder für deinen Linky-Zähler, falls er schon in Gladys ist) und wähle eine Vorlage der Integration:

| Vorlage                               | Einzugebende Preise                                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Engie Elec Référence – Grundtarif** | kWh-Preis, monatlicher Grundpreis                                                                                          |
| **Engie Elec Référence – Nebenzeit**  | Preise Hauptzeit und Nebenzeit, Nebenzeiten, Grundpreis                                                                    |
| **Engie Elec Car – Super-Nebenzeit**  | Preise Hauptzeit, Nebenzeit und Super-Nebenzeit, Nebenzeiten und Super-Nebenzeiten (standardmäßig 2 bis 6 Uhr), Grundpreis |

Die Preise hängen von deinem Angebot und deiner Anschlussleistung ab: Die Schaltfläche **Meine Preise anzeigen** zeigt die, die Engie kennt; sonst übernimm die deiner Rechnung.

Mit einem Tagesverbrauch weiß Gladys nicht, wie sich ein Tag auf Haupt- und Nebenzeit verteilt: Für eine genaue Berechnung der Angebote Nebenzeit und Elec Car hänge den Vertrag an einen Zähler mit halbstündlicher Lastkurve (zum Beispiel die Integration Enedis oder Téléinfo).

**Gas**: Die Energieverträge von Gladys berechnen bisher nur Strom. Daher gibt es keine Gasvorlage; die Kosten jedes Gastags sind die von Engie berechneten, veröffentlicht auf dem Gas-Gerät.

## Szenen und Dashboards

### Auslöser

| Auslöser                     | Wann                                                                | Variablen                                            |
| ---------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------- |
| **Neue Engie-Rechnung**      | Engie hat eine neue Rechnung ausgestellt (Filter: Konto)            | Betrag, Datum, Fälligkeitsdatum, Nummer, Kontonummer |
| **Neuer Verbrauchstag**      | Engie hat einen neuen Tag veröffentlicht (Filter: Vertrag, Energie) | Energie, Tag, Verbrauch (kWh), Kosten (€)            |
| **Offener Betrag geändert**  | Der Saldo des Kontos hat sich geändert (Filter: Konto)              | neuer Saldo, vorheriger Saldo, Kontonummer           |
| **Engie-Sitzung abgelaufen** | Engie hat die Sitzung beendet: melde dich erneut an                 | Grund                                                |

Bei der Installation hält der erste Abruf nur den Stand des Kontos fest: Bereits ausgestellte Rechnungen sind nicht „neu“. Ein Neustart löst nie dasselbe Ereignis zweimal aus.

### Aktionen

- **Engie-Daten aktualisieren**: liest das Konto und gibt den Saldo, Betrag und Datum der letzten Rechnung sowie die Anzahl der Verträge zurück. Sie löst keinen Auslöser aus, damit eine Szene nie in einer Schleife läuft: Das übernimmt der nächste geplante Abruf.
- **Letzten Verbrauchstag abrufen** (Strom oder Gas): gibt Tag, Verbrauch, Kosten und kWh-Preis zurück.

### Widget

Das Widget **Engie-Konto** zeigt den letzten Strom- und Gastag, den offenen Betrag, zwei Wochen Verbrauch als Diagramm, die letzte und die nächste Rechnung, den kWh-Preis und den Verbindungsstatus, mit einer Schaltfläche **Aktualisieren**.

## Datenschutz

Das Passwort wird nur an Engie gesendet. Die Sitzungstoken liegen im Volume `/data` der Integration (eine Datei, die nur sie lesen kann) und erscheinen nie in den Logs.

## Hilfe

Eine Frage oder ein Problem? Frag im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffne ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-engie-france/issues).
