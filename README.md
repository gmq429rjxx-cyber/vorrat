# Vorrat

Eigene Oberfläche für [Grocy](https://grocy.info): Lebensmittelbestand mit Mengen (kg, Liter, Stück), Barcode-Scan, Einkaufsliste, Verbrauchsübersicht und Offline-Warteschlange.

- `vorrat.html` – die komplette App (eine Datei)
- `sw.js` – Offline-Speicher für die App

Die App enthält keine Zugangsdaten. Grocy-Adresse und API-Schlüssel werden nur lokal im Browser des Geräts gespeichert. Ohne Verbindung läuft ein Demo-Modus mit Beispielprodukten.

## Finanzbereich (`mike/`, Testversion)
Eigener Raum mit dem Haushaltsbuch „Mike“. Alle Daten sind auf dem Gerät mit AES-256-GCM verschlüsselt. Der zufällige Hauptschlüssel ist doppelt verpackt: über einen Passkey (Face ID, WebAuthn PRF) und über einen Notfall-Code (100 Bit, PBKDF2). Im Repo liegt nur Code, keine Daten.


## Tresor-Speicher (`vorrat-tresor/`, Umbrel-App)
Kleine Ablage auf dem eigenen Server. Sie bekommt nur fertig verschlüsselte Datensätze und kann sie nicht lesen. Einwerfen darf jedes Handy, das sie erreicht. Lesen, ändern und löschen geht nur mit einem Zugangswort, das erst beim Öffnen des Tresors aus dem Hauptschlüssel entsteht. Fällt der Server aus, arbeitet das Handy normal weiter und liefert später nach.

Einrichten: Adresse dieses Repos in Umbrel unter „Community App Stores“ hinzufügen, „Tresor-Speicher“ installieren, dann einmalig den Pfad in Tailscale anlegen:

```
sudo docker exec tailscale_web_1 tailscale serve --bg --https=8443 --set-path /tresor http://127.0.0.1:8792
```

Ganz neu anfangen: App in Umbrel löschen und neu installieren.
