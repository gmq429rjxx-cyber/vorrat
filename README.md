# Vorrat

Eigene Oberfläche für [Grocy](https://grocy.info): Lebensmittelbestand mit Mengen (kg, Liter, Stück), Barcode-Scan, Einkaufsliste, Verbrauchsübersicht und Offline-Warteschlange.

- `vorrat.html` – die komplette App (eine Datei)
- `sw.js` – Offline-Speicher für die App

Die App enthält keine Zugangsdaten. Grocy-Adresse und API-Schlüssel werden nur lokal im Browser des Geräts gespeichert. Wer noch kein Grocy hat, kann die App in den Einstellungen mit Beispielprodukten ausprobieren.

## Installieren und aktualisieren (Umbrel)
Adresse dieses Repos in Umbrel unter „Community App Stores“ hinzufügen und „Vorrat“ installieren. Die App (`vorrat-app/`) holt genau eine feste Fassung (Commit), prüft jede Datei gegen eine Prüfsumme und behält die vorige als Rückhalt. Danach einmalig in Tailscale verbinden:

```
sudo docker exec tailscale_web_1 tailscale serve --bg --https=8443 --set-path / http://127.0.0.1:8795
```

Updates kommen ab dann per Knopf in Umbrel. Daten liegen nie in dieser App, sondern in Grocy und im Tresor-Speicher.

## Gruppen: egal welche Sorte
Mehrere Produkte können sich einen Mindestbestand teilen, etwa Aufschnitt oder Käse fürs Brot. Auf die Einkaufsliste kommt dann eine Zeile. Die Gruppe steht als Markierung in der Produktbeschreibung in Grocy, alle Geräte sehen dieselbe.

## Mike fragen
Auf Wunsch schlägt Claude Gerichte aus dem vor, was wirklich da ist. Der API-Schlüssel dafür liegt nur im Tresor-Speicher auf dem eigenen Server. Setzen kann ihn nur, wer den Tresor öffnet, herausgegeben wird er nie. Fragen darf jedes Gerät mit gültigem Grocy-Schlüssel, bis zum Tageslimit. Gesendet werden Lebensmittel mit Menge und Ablauf und die Namen der Rezepte, nie etwas aus den Finanzen. Verwendet wird immer das neueste Sonnet-Modell, der Dienst sieht einmal am Tag nach. Die letzten drei Antworten bleiben am Pi gespeichert, damit nichts verloren geht, wenn das Handy inzwischen zu war. Alle Rezepte kommen ohne Schweinefleisch aus.

## Beleg abhaken und Preise vergleichen
Nach dem Beleg-Scan übergibt der Finanzbereich auf Wunsch Geschäft, Datum, Artikel und Einzelpreise an den Vorrat (nie Konto, Summe oder Foto). Dort werden die Artikel abgehakt und mit Preis und Geschäft in Grocy gebucht. Zuordnungen merkt sich Grocy in der Produktbeschreibung. Ab zwei Geschäften zeigt die Einkaufsliste das günstigste, gerechnet pro kg, Liter oder Stück.

## Sicherheit in Kürze
- Der Server sieht vom Finanzbereich nur Verschlüsseltes. Übernommen wird von dort nur, was sich mit dem Schlüssel des Tresors öffnen lässt und nicht älter ist als der Stand am Handy.
- Buchungen in Grocy werden bei verlorener Antwort nicht doppelt ausgeführt.
- Grenze: Wer den Server oder dieses Repo übernimmt, könnte veränderten Programmcode ausliefern. Deshalb beides mit Zwei-Faktor-Anmeldung schützen und Updates nur mit fester Versionsnummer (Commit) laden.

## Finanzbereich (`mike/`)
Eigener Raum mit dem Haushaltsbuch „Mike“. Alle Daten sind auf dem Gerät mit AES-256-GCM verschlüsselt. Der zufällige Hauptschlüssel ist doppelt verpackt: über einen Passkey (Face ID, WebAuthn PRF) und über einen Notfall-Code (100 Bit, PBKDF2). Im Repo liegt nur Code, keine Daten.

Vorrat und Finanzbereich sehen gleich aus und bewegen sich gleich, bleiben aber zwei getrennte Seiten: Die Vorratsseite hat keinen Schlüssel zum Finanzbereich. Der Wechsel läuft über einen weichen Seitenübergang, dazwischen liegt nur Face ID.


## Tresor-Speicher (`vorrat-tresor/`, Umbrel-App)
Kleine Ablage auf dem eigenen Server. Sie bekommt nur fertig verschlüsselte Datensätze und kann sie nicht lesen. Einwerfen darf jedes Handy, das sie erreicht. Lesen, ändern und löschen geht nur mit einem Zugangswort, das erst beim Öffnen des Tresors aus dem Hauptschlüssel entsteht. Fällt der Server aus, arbeitet das Handy normal weiter und liefert später nach.

Einrichten: Adresse dieses Repos in Umbrel unter „Community App Stores“ hinzufügen, „Tresor-Speicher“ installieren, dann einmalig den Pfad in Tailscale anlegen:

```
sudo docker exec tailscale_web_1 tailscale serve --bg --https=8443 --set-path /tresor http://127.0.0.1:8792
```

Damit Grocy auch nach einem Neustart gefunden wird, reicht der Dienst dessen Schnittstelle weiter (nur mit API-Schlüssel):

```
sudo docker exec tailscale_web_1 tailscale serve --bg --https=8443 --set-path /api http://127.0.0.1:8792/grocy/api
```

Ganz neu anfangen: App in Umbrel löschen und neu installieren.

Symbole: [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) von Microsoft, MIT-Lizenz (siehe `symbole.LICENSE.txt`).
