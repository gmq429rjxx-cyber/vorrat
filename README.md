# Vorrat

Eigene Oberfläche für [Grocy](https://grocy.info): Lebensmittelbestand mit Mengen (kg, Liter, Stück), Barcode-Scan, Einkaufsliste, Verbrauchsübersicht und Offline-Warteschlange.

- `vorrat.html` – die komplette App (eine Datei)
- `sw.js` – Offline-Speicher für die App

Die App enthält keine Zugangsdaten. Grocy-Adresse und API-Schlüssel werden nur lokal im Browser des Geräts gespeichert. Ohne Verbindung läuft ein Demo-Modus mit Beispielprodukten.

## Finanzbereich (`mike/`, Testversion)
Eigener Raum mit dem Haushaltsbuch „Mike“. Alle Daten sind auf dem Gerät mit AES-256-GCM verschlüsselt. Der zufällige Hauptschlüssel ist doppelt verpackt: über einen Passkey (Face ID, WebAuthn PRF) und über einen Notfall-Code (100 Bit, PBKDF2). Im Repo liegt nur Code, keine Daten.
