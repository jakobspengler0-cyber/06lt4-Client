# 06lt4 Client

Eigener Launcher für Minecraft: Java Edition mit Mod-Menü. Im Spiel öffnest du es mit der rechten Umschalttaste.

## Installieren (Windows)
1. `06lt4-Client-Setup.exe` herunterladen und öffnen.
2. Falls Windows warnt: „Weitere Informationen“, dann „Trotzdem ausführen“.
3. Mit Microsoft anmelden, Profil erstellen, spielen.

## Aus dem Quellcode starten
```
npm install
npx electron .
```

## Aufbau
- `main.js`: Hauptprogramm
- `lib/`: Anmeldung, Downloads, Loader, Spielstart, Mods, Server-Abfrage
- `mod/`: das Mod-Menü (Fabric 1.14 bis 26.2), bauen mit `mod/build.sh`
- `setup.nsi`: Installationsprogramm (NSIS, braucht den gepackten Ordner `06lt4 Client`)
- `docs/`: Website
- `ui/`: Oberfläche, Pixelbilder (`art.js`), Farben (`style.css`)
- Die Microsoft-App-ID steht in `lib/auth.js`

Alle Daten liegen in `%APPDATA%\.06lt4`.

Benutzt: Electron (MIT), adm-zip (MIT), skinview3d (MIT), Lucide Icons (ISC), Schriften Onest, Inter und Outfit (OFL). Mods kommen von Modrinth. Die Hintergrundbilder lädt der Launcher direkt bei Mojang, sie sind nicht enthalten.

Kein offizielles Minecraft-Produkt. Nicht von Mojang oder Microsoft genehmigt oder mit ihnen verbunden.
