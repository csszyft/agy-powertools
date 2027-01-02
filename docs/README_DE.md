<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Lokales Erweiterungs-Plugin für Antigravity 2.0</strong></p>
  <p>13 Oberflächensprachen, Kontext- und Nutzungsstatistiken, Multi-Konto-Wechsel, Kontingentschätzung, Proxy ohne TUN, geräteübergreifende Synchronisierung, SSH- und WSL2-Unterstützung, Subagenten mit Drittanbietermodellen</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="MIT-Lizenz" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.43%2B-0f172a" height="20" alt="Antigravity 2.33-2.43+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Plattform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <strong>Deutsch</strong> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a> | <a href="README_AR.md">العربية</a></p>
  <p>
    <a href="#screenshots">Screenshots</a> |
    <a href="#funktionen">Funktionen</a> |
    <a href="#stabil-vs-beta">Stabil vs. Beta</a> |
    <a href="#installation">Installation</a> |
    <a href="#konfiguration">Konfiguration</a> |
    <a href="#changelog">Changelog</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Agy Powertools Arbeitsbereich" width="100%" />
</p>

> Verbindet sich über die lokale Debugging-Schnittstelle mit Antigravity 2.0 und liest lokale Sitzungsdatenbanken sowie Protokolle im Schreibschutzmodus. Es verändert keine Installationsdateien des Clients und öffnet keine externen Webseiten.

---

## Screenshots

<table>
  <tr>
    <th width="50%">Eingabefeld-Anzeigen, Doppelring-Kontingent &amp; Git-Leiste</th>
    <th width="50%">Fortschritt, Kontingent &amp; Subagenten in der Übersicht</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="Popovers für Kontext, Geschwindigkeit, Kontingent und Git-Leiste am Eingabefeld" width="100%" />
      <p>Prüfen Sie Kontextaufschlüsselung, Doppelkurven für aktuelle Geschwindigkeit und Cache-Trefferrate sowie 5-Stunden- und Wochenkontingente (mit 7-Tage-Tempolinie in der Beta) neben dem Eingabefeld, optional mit einer Git-Branch-Leiste über der Eingabe (Beta).</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="Aufgabenfortschritt, Kontingent und Subagenten in der Übersicht" width="100%" />
      <p>Zeigt Live-Schrittfortschrittsbalken, Aufgaben-Checklisten, Tool-Aufrufzahlen, Kontingente des aktiven Kontos und verknüpfte Subagenten im rechten Übersichtspanel, inklusive Anheften bei schmalen Fenstern.</p>
    </td>
  </tr>
  <tr>
    <th>Nutzungsübersicht (Hell)</th>
    <th>Nutzungsübersicht (Dunkel)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="Nutzungsübersicht im hellen Design" width="100%" />
      <p>Fasst Anfragen, Tokens, Cache-Trefferrate, geschätzte Kosten, Aktivitäts-Heatmap und Modellzustand für den aktuellen Wochenkontingent-Zyklus zusammen, mit Konto- und Quellenfiltern.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="Nutzungsübersicht im dunklen Design" width="100%" />
      <p>Folgt automatisch dem hellen und dunklen Design des Clients und vergleicht Token-Anteil, Kostenanteil, Cache-Trefferrate und Zeit bis zum ersten Token über alle Modelle hinweg.</p>
    </td>
  </tr>
  <tr>
    <th>Anfrageereignisse &amp; Quellenfilter</th>
    <th>Multi-Konto-Wechsel, Countdowns &amp; Verbrauchskurven (Standardmäßig aus)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="Anfrageereignisse und Quellenfilter" width="100%" />
      <p>Filtern Sie einzelne Anfragen nach Konto, Quelle, Modell, Unterhaltung und Ergebnis und markieren Sie kurzfristige Cache-Einbrüche, Komprimierungen sowie das tatsächliche Routing des Antwortmodells (Beta).</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="Multi-Konto-Wechsel und Kontingent-Verbrauchskurven" width="100%" />
      <p>Speichern und wechseln Sie mehrere Google-Konten lokal über die Schlüsselbünde des Betriebssystems, mit 5-Stunden- und Wochenkontingenten, Reset-Countdowns und lokalen Verbrauchskurven (Beta).</p>
    </td>
  </tr>
  <tr>
    <th>Kategorisierte Einstellungen, 13 Sprachen &amp; eigene Designs</th>
    <th>Kontooptionen, Proxy ohne TUN &amp; Update-Steuerung</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="Kategorisierte Einstellungen und benutzerdefinierte CSS-Designs" width="100%" />
      <p>Sechs kategorisierte Tabs mit tabübergreifender Suche, 13 Oberflächensprachen, lokalen Schriftarten und Schriftschnitten, kompaktem Layout, Benutzerblasen-Tönung und benutzerdefiniertem CSS mit mehreren Designs.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="Konto-Schalter und Proxy-Einstellungen ohne TUN" width="100%" />
      <p>Leiten Sie Antigravity über einen HTTP- oder SOCKS5-Proxy ohne systemweites TUN weiter, mit automatischer Erkennung lokaler Proxys, Verbindungstest und Direktstart-Verknüpfungen unter Windows.</p>
    </td>
  </tr>
  <tr>
    <th>Erweiterte KI &amp; externe Subagenten (Beta, standardmäßig aus)</th>
    <th>Geräteübergreifende Synchronisierung, WebDAV &amp; Update-Kanäle</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="Erweiterte KI-Funktionen und mehrspaltige Modellauswahl" width="100%" />
      <p>Umfasst Denkprozess-Übersetzung, automatische Titelübersetzung, Eingabe-Absichtsvorhersage, Prompt-Verbesserung und MCP-basierte Subagenten auf Basis von lokalem Codex, Claude Code CLI oder benutzerdefinierten Modellen.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="Systemsynchronisierung und Update-Kanal-Umschalter" width="100%" />
      <p>Führen Sie Nutzungsdaten über einen freigegebenen Ordner oder SSH geräteübergreifend zusammen, synchronisieren Sie nicht vertrauliche Einstellungen per WebDAV (Beta) und wechseln Sie unter Über zwischen Stabil und Beta.</p>
    </td>
  </tr>
</table>

---

## Funktionen

- **13 Oberflächensprachen**: Unterstützt vereinfachtes und traditionelles Chinesisch, Englisch, Französisch, Japanisch, Koreanisch, Deutsch, Spanisch, Russisch, Vietnamesisch, brasilianisches Portugiesisch, Türkisch und Thailändisch in Menüs, Dialogen, Einstellungen und Swarm-Panels, ohne Chat-Texte oder Codeblöcke zu verändern; unterstützt das Neuladen von `custom-i18n.json` im laufenden Betrieb.
- **Kontext-, Geschwindigkeits- und Kontingentanzeigen**: Zeigt die Kontextaufschlüsselung nach Kategorien, Cache-Wiederverwendung und Komprimierungsanzahl neben dem Eingabefeld sowie Doppelkurven für Durchsatz und Cache-Trefferrate, Zeit bis zum ersten Token und optional konzentrische `5h + Woche`-Kontingentringe samt umlaufendem Halo.
- **Lokales Nutzungs-Dashboard und geräteübergreifende Synchronisierung**: Fügt eine `Powertools`-Seite in der Seitenleiste (und optional ein Schnell-Popover in der Titelleiste) hinzu, die Desktop- und `agy`-CLI-Nutzung zusammenführt, mit 16 Anzeigewährungen zu aktuellen Wechselkursen und optionaler Zusammenführung über freigegebene Ordner oder SSH (Chat-Inhalte werden niemals synchronisiert).
- **Layout, Volltextsuche und Übersicht**: Bietet kompakte Abstände, Tönung für Benutzernachrichtenblasen, lokale Schriftartensteuerung und benutzerdefiniertes CSS; erweitert die native Suche auf Nachrichtentexte, Codeblöcke und Terminalbefehle; zeigt Aufgabenfortschritt, Subagenten-Status und Kontingente in der Übersicht sowie Ungelesen-Zähler in der Taskleiste bei abgeschlossenen Hintergrund-Chats.
- **Sitzungsaktionen und Eingabehilfen**: Verzweigen Sie aus jeder Antwort einen neuen Chat, bearbeiten Sie gesendete Nachrichten direkt an Ort und Stelle, exportieren Sie Unterhaltungen als Markdown, öffnen Sie Dateien über **Öffnen mit >** mit Zeilensprung in externen Editoren, ziehen Sie Ordner zum Erstellen von Projekten in die Seitenleiste, wandeln Sie lokale Dateien über 20 MB in native Erwähnungen um und hängen Sie lange eingefügte Texte optional als `.txt`-Dateien an.
- **Multi-Konto-Wechsel und Proxy ohne TUN (standardmäßig aus)**: Isoliert mehrere Google-Konten über die Windows-Anmeldeinformationsverwaltung, den macOS-Schlüsselbund oder Linux Secret Service, optional mit automatischem Wechsel bei Erschöpfung und einer reinen Gemini-Doppelansicht; leitet Antigravity über HTTP oder SOCKS5 weiter, inklusive lokaler Proxy-Erkennung, Verbindungstests und HTTP/1.1-Erzwingung.
- **SSH-Remote- und WSL2-Unterstützung**: Liest Remote-Sitzungen und Nutzungstelemetrie in Desktop-SSH-Fenstern ohne Installation auf dem Server; unterstützt die Windows-+-WSL2-Systembrücke, isolierte Anmeldedaten und Neustarts.
- **Experimentelle KI-Funktionen (standardmäßig aus)**: Bietet Denkprozess-Übersetzung (integrierte anmeldefreie Engine oder eigenes KI-Modell), automatische Übersetzung neuer Chat-Titel, Inline-Absichtsvorhersage per `Tab`, benutzerdefinierte Anbieter über 4 Protokolle (OpenAI, OpenAI Responses, Anthropic, Gemini) sowie externe MCP-Subagenten auf Basis von lokalem Codex oder eigenen Modellen.

---

## Stabil vs. Beta

Powertools pflegt zwei Veröffentlichungskanäle, **Stabil** und **Beta**, die dieselben lokalen Einstellungen und Nutzungsdaten teilen.

| Punkt | Stabil | Beta |
| --- | --- | --- |
| Versionslinie | `v2.20.x` | `v2.21.0-beta.x` |
| Standardkanal | Bei Neuinstallation aktiv | Freiwillige Auswahl in den Einstellungen |
| Veröffentlichungsrhythmus | Ruhiger, auf geprüfte Korrekturen und Client-Kompatibilität fokussiert | Häufiger, führt neue Funktionen während der Stabilisierungsphase ein |
| Empfohlen für | Den Alltag, wenn vorhersehbares Verhalten im Vordergrund steht | Das Testen kommender Funktionen und Rückmeldungen |

### Kanal wechseln

1. Öffnen Sie **Powertools -> Einstellungen** und scrollen Sie unten in einem beliebigen Einstellungs-Tab (z. B. **System** oder **Konten & Proxy**) zum Abschnitt **Über**.
2. Ändern Sie **Update-Kanal** auf **Beta** oder **Stabil** und klicken Sie dann auf **Nach Updates suchen**, um zu installieren.
3. Ein Wechsel zurück von Beta auf Stabil **erzwingt kein Downgrade**. Das Plugin bleibt auf dem aktuellen Stand, bis eine neuere stabile Version erscheint. Beim Kanalwechsel bleiben Einstellungen, gespeicherte Konten und der lokale Nutzungsverlauf erhalten.

### Neuerungen in v2.21 Beta

- Die **Promptbibliothek** ist standardmäßig aktiviert. Prompts lassen sich im `+`-Menü des Eingabefelds einfügen und markierter Text lässt sich per Rechtsklick speichern.
- **Projektsortierung und Rahmenvorschau**: Natürliche Sortierung der Seitenleistenprojekte nach führenden Zahlen (mit Ein-Klick-Umschaltung aufsteigend/absteigend und automatischer Einsortierung) sowie Live-Vorschau für den Arbeitsrahmen in den Einstellungen.
- **Erweiterungen für externe Subagenten**: Optionale Git-Worktree-Isolation mit Diff, Merge und Bereinigung, lokale Bildanhänge und schreibgeschützte lokale Skill-Ordner für Direct-API-Worker sowie gezielter Abbruch laufender Worker.

### Highlights in v2.20.0 Stable

Die folgenden Funktionen aus `v2.20.0-beta.x` sind jetzt in `v2.20.0` Stable enthalten (neue Experimente erscheinen künftig zuerst in `v2.21.0-beta.x`):

- **Arbeitsbereich und Offline-Vorschauen**: Git-Status- und Branch-Wechselleiste über dem Eingabefeld (Arbeitsbereichsordner öffnen, lokale Branches suchen und wechseln, Worktree-Checkouts prüfen, standardmäßig aus); Offline-Office-Vorschau für `.xlsx`, `.csv`, `.tsv` und `.docx` (standardmäßig aus); lokale HTML-Vorschau im integrierten Browser (standardmäßig aus).
- **KI-Helfer und externe Subagenten**: Lokales **Claude Code CLI**-Backend für externe Subagenten; vereinheitlichte mehrspaltige Auswahl für Anbieter, Modell und Denkintensität; Eingabefeld-Prompt-Verbesserer (standardmäßig `Alt+Shift+E` mit eigener Tastenkürzel-Aufnahme und Ein-Klick-Wiederherstellung, standardmäßig aus); eigene Zielsprache für Übersetzungen und benutzerdefinierter Prompt für die Titelübersetzung in der Seitenleiste.
- **Kontingentplanung und zusätzliche Quellen**: Lokale 7-Tage-Tempolinie für das Wochenkontingent samt Tagesbudget-Orientierung; Offline-Kontingentschnappschüsse, Kontonotizen und per Klick öffnende Verbrauchskurven; konfigurierbare zusätzliche Nutzungsquellen (`agy`-CLI-Zusammenführung umschaltbar, lokale T3 Code Antigravity ACP-Sitzungen einbeziehen und optional Sicherheits-Vorprüfmodelle erfassen); Anzeige des tatsächlichen Antwortmodells und der Routing-Variante in Statistiken und Anfrageereignissen.
- **Designs, Synchronisierung und UI-Schalter**: Benutzerdefinierter CSS-Manager für mehrere Designs (4 integrierte Vorlagen inklusive `pixel-mascots`, eigene `.css`-Dateien pro Design und Vorlagen-Reset); WebDAV-Synchronisierung für nicht vertrauliche Einstellungen, CSS-Designs, eigene Wörterbücher und Kontonotizen; Bildratenbegrenzung für Animationen unter macOS (15 bis 60 FPS); Erstellungsdatum-Präfixe in der Seitenleiste, automatisches Erweitern von Denkblöcken im Hauptchat, automatisches Einklappen von MCP-Toolkarten; kuratiertes Verzeichnis für Begleiterweiterungen mit lokaler Erkennung.

---

## Nutzlose Funktionen (aber cool)

<p align="center">
  <img src="./images/card-border-beam.webp" alt="Vorschau des aktiven Eingabefeld-Leuchtrahmens" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="Vorschau des Seitenleisten-Leuchtrahmens für aktive Unterhaltungen" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="Vorschau der 3D-Partikelkugel für den Aufgabenfortschritt" width="100%" />
</p>

- **Aktiver Eingabefeld-Leuchtrahmen (standardmäßig aus)**: Nutzt einen schlanken WebGL-Shader zur Animation rund um das Eingabefeld während der Arbeit des Agenten und stoppt das Rendering im Leerlauf, mit 6 Farbpaletten und Geschwindigkeitsregler von `0.25x - 2.0x`.
- **Seitenleisten-Leuchtrahmen für aktive Chats (standardmäßig aus)**: Hebt aktive Unterhaltungen in der Seitenleiste mit den Stilen **Unterer Lichtlauf**, **Innenpuls** oder **Außenpuls** hervor und wechselt beim Warten auf eine Freigabe zu Bernstein.
- **3D-Aufgabenfortschrittskugel (einzeln umschaltbar)**: Zeichnet eine 3D-Partikelkugel in der Karte Aufgabenfortschritt im rechten Übersichtspanel, die zwischen 5 Live-Zuständen wechselt (Analysiert, Sucht, Arbeitet, Verfasst Antwort und Verbindet) und automatisch pausiert, wenn das Fenster nicht fokussiert oder ausgeblendet ist; lässt sich unter **Einstellungen -> Statistik & Chat** separat deaktivieren, um nur Checkliste und Punktebalken zu behalten.

---

## Installation

> Voraussetzungen: Antigravity ist installiert und wurde mindestens einmal gestartet. Nutzt lokales Node.js `>= 22.13` oder greift auf das mit Antigravity gebündelte `agy-node` zurück. Kein `npm install` und keine Administratorrechte erforderlich.

### Option 1: Installation durch einen Agenten (empfohlen)

Senden Sie diesen Prompt an Antigravity oder einen anderen lokalen Coding-Agenten:

> Bitte installiere Agy Powertools von https://github.com/WhiteBr1ck/agy-powertools . Lies zuerst README_EN.md und docs/INSTALL_AGENT.md und führe den einheitlichen Installer des Projekts mit lokalem Node.js oder der gebündelten Laufzeitumgebung von Antigravity aus. Behalte alle anderen Plugins, Kontoeinstellungen und Chat-Verläufe unverändert bei und schließe den laufenden Client nicht zwangsweise. Prüfe anschließend die installierte Version und gib mir Bescheid, falls ein Neustart des Clients erforderlich ist.

Details finden Sie in der [Agent-Installationsanleitung](INSTALL_AGENT.md).

### Option 2: Befehlszeile

Laden Sie das aktuelle ZIP-Archiv unter [Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) herunter und entpacken Sie es (oder klonen Sie dieses Repository), und führen Sie anschließend aus:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

Eine erneute Installation behält gespeicherte Einstellungen bei und schließt Antigravity nicht zwangsweise. Starten Sie Antigravity nach Abschluss Ihrer Aufgabe neu; **Powertools** erscheint in der linken Seitenleiste. Unter macOS startet das Öffnen der Original-App bei Bedarf automatisch einmal mit dem Debug-Flag neu, oder Sie erstellen über die Einstellungen eine Direktstart-App unter `~/Applications/Antigravity (Powertools).app` (wenn diese im Dock angeheftet ist, öffnet sich die original signierte App aufgrund der macOS-Bundle-ID-Zuordnung als eigenes Dock-Symbol; entfernen Sie die Starter-App jederzeit über **Einstellungen -> System** oder durch Verschieben in den Papierkorb).

Beim ersten Start nach einem Update überträgt Powertools die Nutzungsdaten aus dem Cache der aktivierten Quellen in `db-events-cache.sqlite` und `usage-history-cache.sqlite`. Nach erfolgreicher Übertragung bleibt die jeweilige JSON-Datei als Sicherung mit der Endung `*.json.migrated.bak` für Systeme ohne SQLite erhalten. Bei einer Unterbrechung oder einem schreibgeschützten Ordner versucht es Powertools beim nächsten Start oder Aktualisieren erneut. Die ursprünglichen Gesprächsdatenbanken bleiben unverändert.

**Wenn Antigravity beim ersten Start keine Verbindung bekommt und Powertools nicht erscheint** (ohne TUN oder Systemproxy): Offline schaltet Antigravity Plugins ab. Beenden Sie Antigravity unter Windows vollständig und führen Sie dies mit Ihrem Port in PowerShell aus. Aktivieren Sie danach den integrierten Proxy in den Konto- und Netzwerkeinstellungen von Powertools.

```powershell
$env:HTTP_PROXY = $env:HTTPS_PROXY = 'http://127.0.0.1:7890'
Start-Process "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" -ArgumentList '--proxy-server=http://127.0.0.1:7890'
```

### Updates und Deinstallation

- **Updates in der App**: Öffnen Sie **Powertools -> Einstellungen -> Über -> Nach Updates suchen** und klicken Sie auf **Update installieren**. Pakete werden per SHA-256 verifiziert und bei einem Startfehler automatisch zurückgerollt.
- **Deinstallation**: Führen Sie `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) oder `sh ./uninstall.sh` (macOS / Linux / WSL2) aus. Hängen Sie `--keep-settings` an, um Einstellungen zu behalten. Native Chat-Verläufe, Konten und andere Plugins bleiben unberührt.

---

## Konfiguration

Alle Optionen greifen direkt in den 6 kategorisierten Tabs unter **Powertools -> Einstellungen**, mit tabübergreifender Suche, Zurücksetzen je Abschnitt, JSON-Export/Import und vollständigem Zurücksetzen.

<details>
<summary><strong>Alle Einstellungen, Umgebungsvariablen und Pfade anzeigen</strong></summary>

### Allgemein

| Einstellung | Standard | Beschreibung |
| --- | --- | --- |
| Powertools aktivieren | Ein | Hauptschalter; pausiert UI-Erweiterungen unter Beibehaltung gespeicherter Einstellungen |
| Sprache | Systemsprache | Auswahl aus 13 Oberflächensprachen |
| Lokale Schriftart und Schriftschnitt | Client-Standard | Lokale Schriftarten suchen und Schriftart sowie Schriftschnitt für Oberfläche/Code festlegen (Terminal behält Standard) |
| Kompaktes Layout | Ein | Strafft Zeilenhöhe, Blockabstände und Tool-Zeilen bei unveränderter Client-Schriftgröße |
| Benutzer-Nachrichtenblasen einfärben | Aus | Fügt Benutzernachrichten Hintergrundtönung und Rahmen mit Vorlagen, eigener Farbe und Stärke hinzu |
| Benutzerdefiniertes CSS | Aus | Im Betrieb neu ladende lokale `custom.css`; Beta ergänzt einen Mehrfach-Design-Manager mit 4 integrierten Vorlagen |
| Titelleisten-Schnellübersicht | Aus | Fügt oben rechts einen Auslöser hinzu, um das Powertools-Popover über dem aktiven Chat zu öffnen |

### Bewegung & Seitenleiste

| Einstellung | Standard | Beschreibung |
| --- | --- | --- |
| Bildrate für Animationen (Beta) | An Bildschirm anpassen | Begrenzt Statusanzeigen und 3D-Kugel unter macOS auf 15, 24, 30, 45 oder 60 FPS |
| Aktiver Eingabefeld-Leuchtrahmen | Aus | Animierter Rahmenstrahl während der Arbeit mit 6 Paletten und Geschwindigkeitsregler |
| Kontingent-Halo am Eingabefeld | Aus | Zeichnet das verbleibende Kontingent entlang des Eingabefeldrands mit Fenster- und Farbtonoptionen |
| Seitenleisten-Leuchtrahmen für aktive Chats | Aus | Lichtlauf- oder Pulsrahmen um aktive Seitenleisten-Chats (Bernstein beim Warten auf Freigabe) |
| Erstellungsdatum in Seitenleistentiteln anzeigen (Beta) | Aus | Ergänzt ein dezentes `MM-DD`-Präfix ohne Änderung gespeicherter Titel |
| Gruppe aktiver Unterhaltungen in der Seitenleiste | Aus | Heftet aktive Chats, Subagenten und Freigabeanfragen oben in der Seitenleiste an |
| Unterhaltungen pro Projekt | `Standard (6)` | Steuert sichtbare Chats je Projekt (`Standard (6)`, `1-10` oder `Alle anzeigen`) |
| Ungelesen-Anzeige in der Taskleiste | Ein | Zeigt die Ungelesen-Anzahl `(N)` im Fenstertitel an, wenn Hintergrund-Chats abschließen |
| Dauerhafte Gliederung / Übersicht offen halten | Ein | Hält die Runden-Navigation sichtbar und bewahrt den Zustand des Übersichtspanels über Chats hinweg |
| Übersicht in schmalen Fenstern anheften | Aus | Hält die Übersicht bei geringer Fensterbreite angedockt (auch über die Stecknadel in der Übersicht umschaltbar) |
| Worktree- und Branch-Leiste am Eingabefeld (Beta) | Aus | Zeigt Arbeitsbereichspfad und durchsuchbare lokale Git-Branch-Auswahl über dem Eingabefeld |

### Statistik & Chat

| Einstellung | Standard | Beschreibung |
| --- | --- | --- |
| Externe Nutzungsquellen zusammenführen | CLI ein / übrige aus | Führt `agy`-CLI-Nutzung zusammen; Beta ergänzt separaten CLI-Schalter, lokales T3 Code ACP und Sicherheits-Vorprüfmodelle |
| Token-Einheit / Währung | `K/M/B` / `USD` | Kostenschätzung zu öffentlichen API-Standardtarifen, kompakte oder chinesische Einheiten und 16 Währungen mit aktuellen Wechselkursen |
| Promptbibliothek | Ein | Im `+`-Menü des Eingabefelds „Prompt einfügen“ wählen. Markierten Text per Rechtsklick mit „Als Prompt speichern“ sichern |
| Kontextring / Geschwindigkeit & Statistiken | Ein | Kontextaufschlüsselung und Geschwindigkeitsanzeige im semantischen, dezenten oder Nur-Symbol-Stil |
| Kontingentanzeige am Eingabefeld | Aus | Zeigt `Automatisch`, `5h`, `Woche` oder konzentrische `5h + Woche`-Kontingente neben dem Kontextring |
| Aufgabenfortschritt / Kontingent in der Übersicht | Ein / Aus | 3D-Kugel (einzeln schaltbar), 20-Punkte-Fortschrittsbalken, Schrittliste und Konto-/Codex-Kontingente |
| Subagenten-Statistik / Rundendauer / Fußzeile | Ein / Ein / Aus | Nutzung je Subagent, Rundendauer-Kopfzeilen (Klick für Tools) und Antwort-Fußzeilenstatistiken |
| Zwischenberichte / Parallele Suche & Lesevorgänge | Aus / Aus | Kurze Fortschrittsmeldungen, nach Abschluss eingeklappt; optionale Anleitung zum Bündeln von Dateilesevorgängen |
| Denkblöcke automatisch erweitern (Beta) | Aus | Hält Denkblöcke im Hauptchat aufgeklappt und respektiert manuelles Einklappen |
| MCP-Toolkarten automatisch einklappen (Beta) | Aus | Klappt abgeschlossene (oder standardmäßige) MCP-Toolkarten ein, ohne aktive, ausstehende oder fehlgeschlagene auszublenden |
| Volltextsuche in der nativen Auswahl | Ein | Durchsucht Nachrichtentexte, Codeblöcke und Terminalbefehle innerhalb der nativen Suche |
| Verzweigung / Bearbeiten / Export / Dateimenü | Ein | Sitzungsverzweigung, direkte Bearbeitung, Markdown-Export, **Öffnen mit >** und Erkennung eingefügter `ssh`-Befehle |
| Lange eingefügte Texte automatisch anhängen | Aus | Wandelt Klartext oberhalb des Schwellenwerts (`1K-8K` Zeichen) in private `.txt`-Anhänge um |
| Office-Vorschau (Beta) | Aus | Offline-Vorschau für `.xlsx`, `.csv`, `.tsv` und `.docx` mit Suche, Tabellenblättern und Gliederung |
| Lokale HTML-Vorschau (Beta) | Aus | Öffnet lokale `.html`- / `.htm`-Dateien über ein zufälliges Loopback-Token im integrierten Browser |
| Ordner auf Seitenleiste ziehen | Ein | Lokale Ordner auf die Seitenleiste ziehen, um Projekte zu erstellen oder zu öffnen |

### Konten & Proxy

| Einstellung | Standard | Beschreibung |
| --- | --- | --- |
| Multi-Konto-Wechsel aktivieren | Aus | Freiwillig mit Risikohinweis; Seitenleisten-Wechsler, Option zum Ausblenden von Claude-/GPT-Kontingent und automatischer Wechsel |
| App-Proxy (ohne TUN) | Aus | HTTP- / SOCKS5- / HTTPS-Proxy mit automatischer Erkennung, Verbindungstest, HTTP/1.1 erzwingen und Direktverknüpfung |

### System

| Einstellung | Standard | Beschreibung |
| --- | --- | --- |
| macOS Auto-Neustart / Direktstart-App | Ein / Freiwillig | Startet beim Kaltstart automatisch einmal mit Debug-Flag neu oder erstellt eine Starter-App in `~/Applications` |
| Kontextziel (Experimentell) | `Standard` | Auswahl von `Standard`, `256K`, `500K` oder `1M` (`Standard` belässt das Client-Verhalten unverändert) |
| Geräteübergreifende Nutzungssynchronisierung | Aus | Führt Nutzung über freigegebenen Ordner oder SSH zusammen (ohne Chat-Inhalte) mit datenschutzfreundlichem Export |
| WebDAV-Synchronisierung (Beta) | Aus | Synchronisiert nicht vertrauliche Einstellungen, CSS-Designs, eigene Wörterbücher und Kontonotizen ohne Upload von Zugangsdaten |
| Einstellungen sichern & zurücksetzen | - | Portable JSON-Einstellungen exportieren/importieren (ohne Geheimnisse) oder Standards wiederherstellen |
| Update-Kanal | `Stabil` | Wechsel zwischen Stabil und Beta unter Über ohne erzwungenes Downgrade |

### Erweitert (Beta)

| Einstellung | Standard | Beschreibung |
| --- | --- | --- |
| Denkprozess- / Aktivitätsübersetzung | Aus | Übersetzt Denkblöcke und Schrittzusammenfassungen per integrierter Gratis-Engine oder eigenem KI-Modell; Beta ergänzt unabhängige Zielsprache |
| Neue Unterhaltungstitel automatisch übersetzen | Aus | Übersetzt automatisch erzeugte Titel in anderen Sprachen direkt an Ort und Stelle; Beta ergänzt eigenen Prompt |
| Eingabe-Absichtsvorhersage | Aus | Inline-Folgevorschläge per `Tab` in leeren, inaktiven Eingabefeldern |
| Eingabefeld-Prompt-Verbesserer (Beta) | Aus | Direkte Entwurfsüberarbeitung per `Alt+Shift+E` (anpassbares Kürzel) mit Arbeitsbereichskontext und Ein-Klick-Wiederherstellung |
| Subagenten (Powertools) | Aus | Delegiert lokale Repository-Aufgaben per MCP an lokales Codex, Claude Code CLI (Beta) oder benutzerdefinierte Modelle |
| Benutzerdefinierte Anbieter & Modellauswahl | - | Anbieter für OpenAI, OpenAI Responses, Anthropic und Gemini mit vereinheitlichter mehrspaltiger Auswahl konfigurieren |

### Umgebungsvariablen & Pfade

| Name / Pfad | Beschreibung |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Benutzerdefiniertes Antigravity-Benutzerdatenverzeichnis für isolierte Profile |
| `ANTIGRAVITY_CLI_DATA_DIR` | Benutzerdefiniertes `agy`-CLI-Datenverzeichnis (Standard: `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | Expliziter Pfad zu `DevToolsActivePort` (berücksichtigt auch `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-powertools/` | Installierte Plugin-Dateien und Laufzeitskripte |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Gespeicherte Einstellungen, Kontometadaten, Kontingentverlauf und Preis-Cache |

</details>

---

## Community-Erweiterungen

Die folgenden Erweiterungen werden unabhängig von Community-Autoren gepflegt und veröffentlicht und sind nicht Bestandteil offizieller Powertools-Releases. Sie laufen über dokumentierte Schnittstellen neben Powertools; Installation, Kompatibilität und Fehlermeldungen gehören in das jeweilige Projekt-Repository. Prüfen Sie Fremdcode vor der Installation.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (von [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Nutzt benutzerdefinierte Powertools-Anbietereinstellungen weiter, um Drittanbietermodelle in der nativen Modellauswahl für Hauptchat und Tool-Aufrufe bereitzustellen.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (von [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Zeigt Google-Colab-CU-Guthaben sowie RAM-/GPU-Auslastung in Antigravity mit Keep-Alive und automatischer Warteschlange an.
- **[agy-powertools-mods-windows-tray](https://github.com/Arcueid77/agy-powertools-mods-windows-tray)** (von [`@Arcueid77`](https://github.com/Arcueid77), [Releases](https://github.com/Arcueid77/agy-powertools-mods-windows-tray/releases)): Optionaler Windows-x64-Tray-Helfer, der minimierte Antigravity-Fenster im Infobereich ausblendet und bei Bedarf wiederherstellt.
- **[agy-powertools-mods-agent-commander](https://github.com/buguoshixc/agent-commander)** (von [`@buguoshixc`](https://github.com/buguoshixc), [Releases](https://github.com/buguoshixc/agent-commander/releases)): Bindet lokal installierte ACP-/CLI-Coding-Agenten (DSH, Qoder Desktop/CLI, OpenCode, Gemini CLI) in Powertools-Subagenten und offizielles MCP ein.

**Begleiterweiterung erstellen**: Siehe den [Leitfaden zur Entwicklung von Begleit-Plugins](COMPANION_PLUGINS.md).

---

## Changelog

### v2.21.0-beta.38

**Fehlerbehebungen**
- **ai** Behoben, dass Absichtsvorhersage und Prompt-Verbesserung kein Ergebnis lieferten, wenn der KI-Dienst nur Streaming unterstützt oder ein Modell zuerst nachdenkt (#952, PR #953)
- **privacy** Behoben, dass Cookies und einige Anmeldetoken in eingefügten Anfragen vor dem Senden an den KI-Dienst nicht unkenntlich gemacht wurden (#955, PR #956)

### v2.21.0-beta.37

**Neue Funktionen**
- **accounts** Der automatische Kontowechsel kann jetzt erfolgen, ohne auf laufende Aufgaben zu warten. Standardmäßig aus. Wenn aktiviert, wird gewechselt, sobald das Kontingent die Grenze erreicht; laufende Unterhaltungen und Subagenten werden abgebrochen (#951)

**Fehlerbehebungen**
- **quota** Behoben, dass die Schätzung für 100 % Kontingent nach intensiver Nutzung direkt zu Beginn eines Zyklus bei - blieb (PR #942)
- **subagents** Behoben, dass die Seitenleiste zu wenige Teilaufgaben anzeigte, während Swarm-Mitglieder auf Hintergrundaufgaben warten (PR #948)
- **subagents** Behoben, dass das Codex-Subagenten-Panel nach einem Tool-Aufruf denselben Text doppelt anzeigte (#945, PR #946)
- **sidebar** Behoben, dass über Remote Control im Web angesehene Unterhaltungen aus der Gruppe in der Seitenleiste verschwanden oder ungelesen blieben (PR #949)
- **requests** Behoben, dass die Anfragetabelle in schmalen Fenstern seitliches Scrollen erforderte (#950)
- **files** Behoben, dass CSV-Vorschauen den Rest der Datei in eine Zelle setzten, wenn eine Zelle ein Anführungszeichen enthält (PR #944)

### v2.21.0-beta.36

**Neue Funktionen**
- **accounts** Der automatische Kontowechsel hat jetzt eine Schwelle und kann bei 2 % bis 20 % Rest früher wechseln. Standardmäßig wartet er weiterhin, bis das Kontingent aufgebraucht ist. Mit Schwelle wird das aktuelle Kontingent am Ende einer Unterhaltung geprüft
- **plugins** Mobile Web (Antigravity auf dem Computer im Smartphone-Browser bedienen) und ZMemory (Projektgedächtnis in Markdown-Dateien) im Verzeichnis der Begleit-Plugins ergänzt (PR #863, PR #931)

**Fehlerbehebungen**
- **ssh** Behoben, dass Übersicht und Anfragen bei langsamer SSH-Verbindung und langem Verlauf endlos luden oder abbrachen (PR #941)
- **context** Behoben, dass bei Unterhaltungen auf einem anderen Computer die Kontextkategorien fehlten und die Geschwindigkeit bei einer alten Anfrage stehen bleiben konnte (#936)
- **sidebar** Behoben, dass die Antigravity-eigene Karte kurz hinter der Vorschaukarte in der Seitenleiste zu sehen war (#938)
- **requests** Überlappende Texte in der Anfragetabelle in einigen Sprachen behoben (#939, PR #940)
- **files** Behoben, dass CSV-Vorschauen Spalten falsch trennten, wenn eine Zelle Zeilenumbrüche enthält (PR #935)

<details>
<summary>v2.21.0-beta.35 / v2.20.0</summary>

### v2.21.0-beta.35

**Neue Funktionen**
- **ai** Die Prompt-Optimierung funktioniert auch beim Bearbeiten einer gesendeten Nachricht und während eine Unterhaltung läuft. Wechseln Sie währenddessen die Unterhaltung, wird das Ergebnis bei Ihrer Rückkehr eingefügt
- **subagents** Sie können einem laufenden Codex-Subagenten Hinweise senden, ohne auf das Ende zu warten (PR #916)
- **conversation** Das automatische Aufklappen von Denkblöcken und Einklappen von MCP-Werkzeugkarten gilt jetzt auch für Subagenten- und Nebenfragen-Bereiche (PR #917)
- **quota** Zurücksetzungen des Kontingents zeigen Countdown und genaue Uhrzeit (PR #920)
- **sidebar** In der Seitenleistengruppe laufender Unterhaltungen stehen gelesene Unterhaltungen unter den laufenden (#933)
- **plugins** Family Usage im Verzeichnis der Begleit-Plugins ergänzt. Es fasst die Nutzung der Geräte einer Familiengruppe zusammen (PR #925)

**Fehlerbehebungen**
- **accounts** Behoben, dass der automatische Kontowechsel nach dem Countdown ohne Hinweis ausblieb, wenn andere Unterhaltungen noch liefen. Das Warten wird jetzt angezeigt und der Wechsel folgt danach
- **accounts** Der automatische Wechsel berücksichtigt 5-Stunden-Kontingent, Wochenkontingent und Tarif, statt wegen eines etwas höheren 5-Stunden-Werts ein Konto mit wenig Wochenkontingent zu wählen
- **pricing** Kosten in Unterhaltungen und Übersicht richten sich nach den Preisen auf der Preisseite. Carbon wird standardmäßig mit dem 3-fachen offiziellen API-Preis berechnet, was sich ändern lässt
- **subagents** Behoben, dass der rechts angedockte Subagenten-Bereich nach einem Wechsel der Unterhaltung verschwand (#919, PR #926)
- **overview** Behoben, dass die Karten für Aufgabenfortschritt und Kontingent manchmal über den Bereichen von Antigravity standen (PR #921)
- **quota** Behoben, dass der Zeitpunkt der Zurücksetzung fehlte, wenn ein Kontingent mitten im Zyklus wieder 100 % erreichte (PR #920)
- **composer** Behoben, dass lange Subagenten-Namen neben dem Eingabefeld ohne Auslassungspunkte abgeschnitten wurden (PR #913)
- **files** Behoben, dass das Editorfenster unter Windows beim Öffnen einer Datei in VS Code oder einem anderen Editor verborgen bleiben konnte (#927, PR #932)
- **wsl** Behoben, dass beim Öffnen des Ordners einer Datei in WSL immer der Ordner Dokumente geöffnet wurde (#929)
- **macos** Behoben, dass automatische Neustarts unter macOS und Linux manchmal ein gerade geöffnetes Fenster schlossen (#934)

### v2.21.0-beta.34

**Neue Funktionen**
- **ai** Die Prompt-Optimierung kann Reihenfolge und Formulierung an das gewählte Modell anpassen. Standardmäßig deaktiviert (PR #904)
- **ai** In Inhalten, die an KI-Dienste gesendet werden, werden weitere Schlüsselformate unkenntlich gemacht (PR #905)

**Fehlerbehebungen**
- **update** Behoben, dass In-App-Updates unter Windows fehlschlugen und zur alten Version zurückkehrten, wenn ein anderes Programm den Plugin-Ordner verwendet. Schlägt auch das Update auf diese Version fehl, bitte einmal manuell installieren (#910)
- **accounts** Behoben, dass das Konto teilweise nicht automatisch gewechselt wurde, wenn die Meldung über das aufgebrauchte Kontingent nicht auf Englisch war
- **subagents** Zu klein angezeigte Kontextlänge von Kimi K3, GLM-5.4, MiniMax M4 und Qwen4 behoben, die auch zu früher Komprimierung führen konnte (#912)
- **subagents** Behoben, dass die Subagent-Modelle eines Begleit-Plugins nicht geladen wurden, wenn das Plugin langsam startet (#909)

### v2.21.0-beta.33

**Neue Funktionen**
- **composer** Beim Einfügen mehrerer Dateien werden alle angehängt, nicht nur die erste. Ab mehr als 5 Anhängen werden die übrigen lokalen Dateien als Verweise eingefügt (PR #899)
- **composer** Ordner können in das Eingabefeld eingefügt werden und erscheinen als Ordnerverweis (PR #899)

**Fehlerbehebungen**
- **quota** Falsches Datum und falsche Reihenfolge des vorherigen Zyklus im Diagramm zum Kontingentverlauf nach einem vorzeitigen Kontingent-Reset behoben

### v2.21.0-beta.32

**Neue Funktionen**
- **plugins** Token Stats, das den Token-Verbrauch aufschlüsselt, zur Liste der Begleit-Plugins hinzugefügt (PR #895)
- **pricing** Sehr kleine Kosten werden als `< $0.0001` statt als null angezeigt (PR #893)

**Fehlerbehebungen**
- **overview** Unsichtbaren, aber anklickbaren Bereich rechts behoben, der nach dem Einklappen der angehefteten Übersicht per Tastenkürzel oder Schaltfläche zurückblieb (PR #889)
- **overview** Ständig wechselnde Kartenpositionen behoben, wenn ein Begleit-Plugin ebenfalls Karten zur Übersicht hinzufügt (PR #887)
- **quota** Behoben, dass Verbrauch vor einem Kontingent-Reset teilweise noch zur aktuellen Woche gezählt wurde (PR #898)
- **quota** Behoben, dass die Schätzung des Wochenkontingents nach Nutzung auf einem anderen Gerät teilweise bei `-` blieb (#896)
- **wsl** Behoben, dass Kontext und Geschwindigkeit im Windows-Fenster wiederholt verschwanden, wenn sich ein anderer Computer per SSH mit WSL verband oder die Linux-Version von Antigravity in WSL lief (#897)
- **files** Zeigt den Grund an, wenn eine Office-Datei außerhalb des aktuellen Projektordners nicht in der Vorschau geöffnet werden kann (#829)
- **perf** Die Schnellübersicht in der Titelleiste wird bei ausgeblendetem Fenster nicht mehr aktualisiert (PR #892)

### v2.21.0-beta.31

**Neue Funktionen**
- **subagents** Das Subagenten-Panel zeigt Überlegungen, Antworten und laufende Aktionen von Claude Code und Codex live an (PR #875)
- **subagents** Einem laufenden Claude-Code-Subagenten lassen sich Hinweise senden. Bei Subagenten ohne diese Möglichkeit, etwa Codex, sendet „Einreihen“ die Nachricht nach Abschluss der aktuellen Aufgabe (PR #877)
- **providers** Per Klick importierte Magpie-Anbieter halten ihre Modellliste aktuell, und bereits eingerichtete lokale Anbieter lassen sich mit einem Klick aktualisieren. Anbieter mit manuell gewählten Modellen werden nicht automatisch geändert (#867, PR #868)

**Fehlerbehebungen**
- **subagents** Fertige Subagenten warten nicht mehr weiter oder verlieren ihr Ergebnis durch Zeitüberschreitung, nur weil ein von ihnen gestartetes Programm noch läuft
- **sidebar** Änderungen an der Anzahl der Unterhaltungen pro Projekt in der Seitenleiste wirken unter Antigravity 2.43 und neuer wieder (PR #880)
- **subagents** Nicht gesendeter Text erscheint nach dem Wechsel zwischen Subagenten-Sitzungen nicht mehr in einer anderen Sitzung (PR #875)

### v2.21.0-beta.30

**Neue Funktionen**
- **subagents** Die Kontextdetails zeigen, ab wann automatisch komprimiert wird und wie oft der Kontext bereits komprimiert wurde (PR #873)
- **subagents** Subagenten eigener Anbieter, die dieselbe Aktion ohne neues Ergebnis wiederholen, erhalten zuerst einen Hinweis und stoppen, wenn sich nichts ändert
- **subagents** Neue Einstellung „Zeitlimit pro Schritt“: Subagenten eigener Anbieter stoppen, wenn ein Schritt zu lange dauert; standardmäßig kein Limit

**Fehlerbehebungen**
- **startup** Kürzerer Start des Plugins; auf langsameren Computern bleiben seltener Funktionen ungeladen (#858, PR #883)
- **sidebar** Die gesamte Oberfläche fällt nicht mehr mit einem Fehler aus, wenn ein Begleit-Plugin ebenfalls die Seitenleiste ändert (#872, PR #878)
- **subagents** Claude-Code-Modelle mit 1M Kontext werden nicht mehr als 200k angezeigt (PR #873)
- **subagents** Subagenten von Begleit-Plugins zeigen eine offene Frage wieder an und verwenden die richtige Wartezeit (PR #873)
- **quota** Kontingentschätzungen sind nach Beginn eines neuen Zyklus oder einer Wiederherstellung mitten im Zyklus nicht mehr viel zu hoch (#885)
- **updates** Updates lassen sich mit einigen Node.js-Versionen wieder über einen Proxy herunterladen. Falls das Update auf diese Version noch fehlschlägt, den Proxy vorübergehend ausschalten und erneut versuchen oder manuell installieren (#886)
- **proxy** Als IP-Adresse eingetragene HTTPS-Endpunkte sind über einen Proxy wieder erreichbar (#874, PR #876)
- **subagents** Codex-Subagenten zeigen den Gesamtverbrauch eines Laufs nicht mehr als Kontextnutzung an, was fälschlich 100 % ergeben konnte (#871)

### v2.21.0-beta.29

**Neue Funktionen**
- **language** Wenn Antigravity bereits dieselbe Sprache verwendet, bleibt die offizielle Übersetzung erhalten und das Plugin ergänzt nur fehlende Texte (#859)
- **subagents** Für jedes Modell eigener Anbieter lässt sich die Kontextlänge für externe Subagenten festlegen
- **files** Option / Alt gedrückt halten und auf eine Datei klicken, um sie mit der Standard-App zu öffnen (PR #869)
- **mods** Auf der Seite für Begleit-Plugins lassen sich installierte kuratierte Plugins auf Updates prüfen. Neue Versionen werden nur angezeigt, nie automatisch installiert (#856, PR #866)
- **remote-control** Neuer Schalter für die Nutzung von Unterhaltungen auf anderen Geräten, abschaltbar bei langsamem Laden; standardmäßig aktiviert (#845)

**Fehlerbehebungen**
- **quota** Kontingentschätzungen sind nach einer Wiederherstellung mitten im Zyklus, etwa dem Weihnachts-Reset, nicht mehr viel zu hoch oder `-` (#862, #865)
- **quota** Um einige Minuten verspätet abgezogenes Kontingent wird nicht mehr als Nutzung eines anderen Geräts gewertet und treibt die Schätzung nicht mehr hoch (#857)
- **compatibility** Auf langsameren Computern erscheint das Plugin nach dem Start wieder und meldet keine falsche Inkompatibilität mehr (#858)
- **fonts** Ein mögliches Einfrieren beim Ziehen der Bildlaufleiste in der Schriftliste wurde behoben (#838)
- **remote-control** Ältere Nachrichten in Unterhaltungen auf anderen Geräten bleiben beim Laden seltener hängen (#845)
- **progress** Eine alte unfertige Aufgabenliste bleibt nach späteren Antworten nicht mehr im Aufgabenfortschritt stehen (#864)
- **sync** Weniger Datenverkehr im Synchronisationsordner; große Verläufe werden seltener synchronisiert (#850)

### v2.21.0-beta.28

**Neue Funktionen**
- **quota** Die wöchentliche Verbrauchskurve behält jetzt die ganze Woche, zeigt Skala und Datumsangaben und beim Darüberfahren das verbleibende Kontingent zu jedem Zeitpunkt (#854, PR #855)

**Fehlerbehebungen**
- **fonts** Die App friert beim Öffnen der Schriftliste nicht mehr ein, wenn viele Schriften installiert sind (#838, PR #848)
- **remote-control** Unterhaltungen auf anderen Geräten bleiben nicht mehr im Ladezustand hängen, und ältere Nachrichten werden wieder geladen (#845, PR #849)

### v2.21.0-beta.27

**Neue Funktionen**
- **sidebar** Neue Geräteauswahl in der Seitenleiste, die Projekte, Unterhaltungen sowie angeheftete und laufende Chats nach Gerät filtert; standardmäßig aus (#805, PR #846)
- **quota** Lokale Offline-Kontingenteinträge lassen sich einzeln entfernen. Gelöscht wird nur der lokale Eintrag, nach erneuter Anmeldung mit dem Konto erscheint er wieder (#842)
- **subagents** Neuer Schalter „Immer die obige Berechtigung verwenden“: Subagenten behalten die in den Einstellungen gewählte Berechtigung, der Hauptchat kann sie nicht herabsetzen; standardmäßig aus (#836)

### v2.21.0-beta.26

**Fehlerbehebungen**
- **accounts** Behoben: Der automatische Kontowechsel blieb aus, wenn das Kontingent aufgebraucht war, aber noch ein kleiner Rest angezeigt wurde. Für Orchestrator (Neon / Carbon) und Modelle eigener Anbieter werden nun passende Konten gefunden, und Konten ohne das aktuelle Modell werden übersprungen (#833)
- **auto-allow** Behoben: Das automatische Zulassen von Berechtigungsanfragen funktionierte nicht, wenn Antigravity seine eigene nicht englische Oberfläche verwendet (#840)
- **providers** Behoben: CommandCode-Anfragen wurden wegen fehlender Sitzungs-ID abgelehnt (#839)
- **updates** Automatische Updates werden verschoben, solange externe Subagenten laufen, damit deren Arbeit nicht mehr unterbrochen wird (PR #844)
- **install** Behoben: Installation und Updates schlugen fehl, wenn `.gemini` auf einem exFAT-Laufwerk liegt (#843)
- **git** Behoben: Branches mit demselben Namen wie ein Tag wurden im Eingabefeld falsch aufgelistet und ließen sich nicht wechseln (PR #834)

### v2.21.0-beta.25

**Fehlerbehebungen**
- **prompt-enhance** Die Prompt-Verbesserung entfernt keine `@Datei`-Verweise und Slash-Befehle mehr. Fragen bleiben Fragen und werden nicht zu Änderungsaufträgen
- **overview** Das Übersichtsfenster verschwindet nicht mehr, wenn das Fenster zwischen Bildschirmen mit unterschiedlicher Skalierung verschoben wird (PR #832)
- **proxy** Proxys nur mit Passwort verlieren ihr Passwort nach einem Neustart aus der App nicht mehr und verbinden sich wieder (PR #827)
- **subagents** Es wird nicht mehr die ursprüngliche Unterhaltung geweckt, wenn eine andere das Warten auf einen externen Subagenten übernommen hat (#828)
- **drafts** Falsche Warnung über einen unbestätigten Versand nach Nachrichten mit Listen, Überschriften oder Zitaten behoben (PR #831)

### v2.21.0-beta.24

**Neue Funktionen**
- **intent** Absichtsvorhersage im Eingabefeld für Nebenfragen (`/btw`). Sie folgt dem vorhandenen Schalter für die Absichtsvorhersage, `Tab` übernimmt den Vorschlag (#793, PR #811)
- **docs** Arabische Anleitung hinzugefügt (#566, PR #809)

**Fehlerbehebungen**
- **translate** Denkblöcke werden nach dem Ende des Denkvorgangs nicht mehr vollständig neu übersetzt. Fertige Absätze bleiben erhalten, nur fehlende werden übersetzt (#822)
- **remote-control** Fehlende Anzeige von Kontext, Geschwindigkeit und Nutzung in langen Remote-Control-Unterhaltungen behoben. Bei extrem langen Unterhaltungen kann sie weiterhin fehlen (PR #810)
- **quota** Wochenkontingent-Einträge verschiedener Konten beeinflussen sich nicht mehr gegenseitig, wenn die Mehrkontenfunktion aus und die Konto-E-Mail nicht verfügbar ist (#814)

### v2.21.0-beta.23

**Fehlerbehebungen**
- **compat** Anpassung an die geänderte Einstellungszeilen-Struktur in Antigravity 2.43.0, sodass die Kompatibilitätsprüfung den Plugin-Start nach dem Update nicht mehr blockiert (#817, #819, PR #812)
- **i18n** Unterstützung der offiziellen mehrsprachigen Oberfläche in Antigravity 2.42+ / 2.43.0 für Seitenleisten-Gruppenstile, Kontextmenüs, Nur finale Antwort kopieren, Live-Statuserkennung und türkische Dauer-Labels (PR #821)
- **subagents** Korrektur der Pfadprüfung für relative Bildanhänge unter macOS bei symbolisch verknüpften Arbeitsverzeichnissen

### v2.21.0-beta.22

**Neue Funktionen**
- **subagents** Bildanhänge über alle externen Subagenten-Backends hinweg unterstützt (Native Codex, Claude Code, bildfähige benutzerdefinierte KI-Anbieter und Begleitadapter mit Bildunterstützung), inklusive automatischer Erkennung der Bildfähigkeit und klaren Hinweisen bei rein textbasierten Modellen
- **subagents** Bildauswahl, Einfügen von Screenshots und Drag-and-Drop in der Subagenten-Seitenleiste und Vollbildansicht ergänzt (bis zu 4 Bilder, je maximal 5 MB), samt Vorschau-Miniaturen im Verlauf und Vergrößerung per Klick

### v2.21.0-beta.21

**Fehlerbehebungen**
- **overview** Aktives Wochenzeitfenster beim Aktualisieren des Kontingents stabil gehalten, sodass die Übersicht nicht mehr zwischen Tages- und Wochenverbrauch flackert
- **quota** Zuvor durch kurze 100-%-Ausschläge mitten im Zyklus fixierte Wochenkontingent-Einträge automatisch repariert, sodass der gesamte Wochenverbrauch ohne Verlust der Verlaufskurve wiederhergestellt wird

### v2.21.0-beta.20

**Neue Funktionen**
- **cloud-sync** S3-kompatibles Objektspeicher-Backend (Cloudflare R2, AWS S3, MinIO, Backblaze B2) für Cloud-Sync ergänzt, umschaltbar zwischen WebDAV und S3 in den Einstellungen mit Zugangsdaten im System-Schlüsselbund (#383, PR #787, PR #788)
- **providers** Eigene HTTP-Anfrageheader pro benutzerdefiniertem KI-Anbieter (`Name: value` pro Zeile oder JSON-Objekt) für Modellabruf, Verbindungstests, Übersetzung, Eingabevorhersage, Prompt-Verbesserung und externe Subagenten mit Cross-Origin-Bereinigung und Fehlermaskierung (PR #798)
- **plugins** Project Style (projektbezogene Farbverläufe, Symbole und Ungelesen-Badges, PR #791) und Command Hang Guard (begrenzt Benachrichtigungs-Timeouts für Hintergrundbefehle, PR #808) im Community-Erweiterungsverzeichnis ergänzt

**Fehlerbehebungen**
- **settings** Gemeinsame Zielsprache neben der Übersetzungs-Engine an den Anfang der Übersetzungsgruppe verschoben, doppelte Menüs entfernt und leere Titel-Schublade ohne KI-Engine ausgeblendet (#807)
- **quota** Fehlberechnung des Wochenzyklus-Beginns bei leichten Reset-Zeitabweichungen, kurzen 100-%-Ausschlägen oder Leerlaufphasen nach einem Reset behoben
- **sidebar** Veraltete Laufzustände abgeschlossener Chats und liegengebliebener Subagenten unterdrückt, sodass Seitenleisten-Effekte und Badges nicht hängen bleiben (PR #792)
- **sidebar** Projektbezogenes Gesprächslimit beim verzögerten Einbinden der Seitenleiste nach dem Start automatisch erneut angewendet (#800, PR #804)
- **drafts** Slash-Befehlsmenüs und reine Slash-Befehle von der temporären Sendeprüfung ausgenommen, um falsche Warnungen zu vermeiden (#797, PR #803)
- **providers** Maximale Länge für benutzerdefinierte API-Schlüssel von 512 auf 8192 Zeichen erhöht und Warnung beim Überspringen ungültiger Einträge ergänzt (#801, PR #802)
- **intent** Ausgabetoken-Budget für Gemini-Reasoning-Modelle bei der Eingabevorhersage erhöht, damit Vorschläge nicht leer bleiben (#795, PR #796)
- **companion** Kontingente von Begleitadaptern bei Einstellungsänderungen, Fensterfokus und nach Abschluss von Workern automatisch aktualisiert (PR #790)
- **macos** Umbenannte oder neu paketierte Antigravity-Apps anhand der App-Kennung statt nur über den Dateinamen erkannt (PR #786)

### v2.21.0-beta.19

**Fehlerbehebungen**
- **codex** Fehlerhafte `(+0 -0)`-Anzeige bei Dateiänderungen durch Codex-Sub-Agenten behoben: echte hinzugefügte/entfernte Zeilen und Diffs werden aus lokalen Sitzungsprotokollen gelesen, ohne Werte wird stattdessen die Änderungsart angezeigt

### v2.21.0-beta.18

**Neue Funktionen**
- **remote-control** Live-Kontextanzeige, Generierungsgeschwindigkeit, TTFT, Runden-Details in der Übersicht, Aufgabenfortschritt und Sub-Agenten-Statistiken für Remote-Control-Sitzungen (`rc~`) ohne SSH-Einrichtung (#777)
- **subagents** Aktive und auf Antwort wartende externe Sub-Agenten einzeilig über dem Eingabefeld anzeigen, per Klick direkt öffnen und mit dem Eingabefeld-Leuchtrand koppeln (#772, #778)
- **context** Neue 400K-Stufe für das Standard-Kontextziel und den Umschalter pro Unterhaltung hinzugefügt (#780)

**Fehlerbehebungen**
- **remote-control** Seitenleisten-Leuchtrand, Eingabefeld-Leuchtrand, Hover-Vorschau, Vorabladen, Verzweigen und Entwurfs-Zuordnung bei Remote-Control-IDs (`rc~`) mit Tilde behoben (PR #776)
- **sidebar** Zeichenaufwand und Status-Caching für Seitenleisten-Leuchtrand und Überwachungsgruppe optimiert, um CPU- und GPU-Last deutlich zu senken (#785)
- **install** Installation und In-App-Update unter Windows behoben, wenn das Benutzerprofil eine Verzeichnisverbindung zu einem realen Nicht-ASCII-Ordner ist (#779)
- **wsl** Debug-Port-Erkennung unter WSL2 bei Windows-Benutzernamen mit Nicht-ASCII-Zeichen behoben (PR #781)
- **i18n** Statische Übersetzungen für „Message from parent agent“ in allen 13 Sprachen korrigiert (#784)

### v2.21.0-beta.17

**Neue Funktionen**
- **subagents** Optionale Einstellungen (standardmäßig aus) hinzugefügt, um alle aktivierten Dropdown-Modelle des Kontos für native Subagenten und Workflows freizugeben und die Stufen `flash_lite`, `flash` und `pro` über das integrierte Kontingent anzupassen

**Fehlerbehebungen**
- **models** Ältere „Gemini 4 X“- und aktuelle „Gemini X“-Modellnamen in Übersicht, Anfragen, Preisen und Filtern zu einem gemeinsamen Eintrag zusammengeführt (#771, PR #775)

### v2.21.0-beta.16

**Neue Funktionen**
- **layout** Zentriert Unterhaltung und Eingabefeld in breiten Fenstern automatisch im verbleibenden Platz, wenn rechts die Übersicht geöffnet ist (standardmäßig aktiviert, in den Einstellungen abschaltbar) (PR #760)
- **sidebar** Optionalen Bestätigungsdialog vor dem Archivieren von Unterhaltungen oder Projekten hinzugefügt (standardmäßig aus, Fokus standardmäßig auf Abbrechen) (PR #768)
- **motion** Einstellung für das Animations-Framerate-Limit jetzt auch unter Windows und Linux verfügbar (Standard 0 folgt der Bildschirmwiederholrate) (PR #766)
- **plugins** Delete Guard (zweistufiger Löschschutz für den Turbo-Modus, derzeit Windows x64) im Verzeichnis der Community-Begleiterweiterungen ergänzt (PR #773)

**Fehlerbehebungen**
- **pricing** Auswertung der Google AI Studio Preisseite gehärtet, indem Nicht-Chat-Modelle gefiltert und Inline-Speicherpreise entfernt werden (PR #765)
- **webdav** Speichern von WebDAV-Passwörtern unter WSL behoben, sodass die Windows-Anmeldeinformationsverwaltung korrekt genutzt wird (#767, PR #769)

### v2.21.0-beta.15

**Fehlerbehebungen**
- **pricing** Unterstützung für Antigravity 2.42.0 Gemini-Modellnamen ohne „4“ sowie integrierte Gemini-Helium-Referenzpreise und den 3x-Carbon-Kontingentfaktor, wodurch fehlende Kosten und blockierte Kontingentberechnungen behoben werden (#763, PR #762)
- **routing** Erkennung von Gemini-Anzeigenamen ohne „4“ zusammen mit ihren passenden Antwortmodellen ohne falsche Fremdfamilien-Warnungen (#761, PR #762)
- **accounts** Übernahme derselben Zuordnung für Free-Tier-Prüfungen und Kontokompatibilität (PR #762)
- **hooks** Automatische Deaktivierung des Aufwach-Hooks bei abgeschalteten externen Subagenten, um unnötige Node-Starts bei regulären MCP-Aufrufen zu vermeiden (#757)
- **i18n** Unterstützung der offiziellen mehrsprachigen Antigravity-2.42.0-Labels für Bearbeitungsdauer und das Ausblenden lokaler Rechnernamen in der Seitenleiste

### v2.21.0-beta.14

**Neue Funktionen**
- **sidebar** Statusabzeichen für im Hintergrund laufende oder auf Antwort wartende externe Subagenten in Seitenleistenzeilen, der Laufend-Gruppe und Vorschaukarten (#627, PR #746)
- **sidebar** Option (standardmäßig aus) zum Ausblenden des Suffixes „This computer“ in der linken Seitenleiste für mehr Titelbreite (PR #755)
- **quota** Eigenständiges schreibgeschütztes Seitenleisten-Kontingentpanel ohne Kontowechsel, entsperrte leere Modellauswahl und Ein-Klick-Erkennung lokaler KI-Anbieter (PR #738)
- **webdav** Geräteübergreifende Synchronisierung von Nutzungsarchiven und Kontingentzyklen über WebDAV, geplante automatische Synchronisierung beim Start oder täglich, Snapshot-Aufbewahrungslimits und zweistufige Löschbestätigung (PR #719)
- **subagents** Optionale Erweiterung von Begleit-Adaptern um Live-Steuerung, Rückfragen, externe Sitzungsbereinigung und Kontingentanzeige in der Übersicht sowie gebündelte Denk- und Werkzeug-Arbeitsgruppen im Drawer (PR #718, PR #742, PR #749)
- **ai** Absichtsvorhersage mit Mehrfachkandidaten-Filterung und Deduplizierung wiederholter Abfragen (PR #745)
- **i18n** Übersetzung neuer Antigravity 2.42.0 Oberflächentexte und Befehlsprüfungs-Schaltflächen in allen 13 Sprachen (#739, #748, PR #750)
- **plugins** Auto Skill zum Community-Erweiterungsverzeichnis hinzugefügt und das eingestellte Pi durch Agent Direct ersetzt (PR #727, PR #744)

**Fehlerbehebungen**
- **linux** Anpassung an die Umbenennung von Linux-Binärdatei und Desktop-Eintrag in `antigravity-app` in Antigravity 2.42.0 (#747, PR #754)
- **pricing** Unterstützung des neuen offiziellen Tabellenformats der Google AI Studio Preisseite (#715, PR #717)
- **ssh** Verhindert versehentliches Anhängen an Desktop-Debugging im SSH-Remotemodus sowie falsche Update-Sperrmeldungen beim Speichern von Einstellungen (PR #753)
- **subagents** Behebung von Hängern und veralteten Ergebnissen bei Startfehlern, Weck-Wettläufen, ersetzten Cache-Einträgen, überlangen Ausgabezeilen und verwaisten Worktree-Sperren (#721, #722, #723, #726, PR #729, PR #731, PR #732, PR #733, PR #756)
- **ai** Höheres Ausgabelimit für Prompt-Verbesserung und Ablehnung abgeschnittener Streaming-Antworten zum Schutz des Übersetzungscaches (#725, PR #720, PR #735)
- **proxy** Fehlerbehandlung nach sicherem Handshake, erneute Abbruchprüfung und Prüfung der SOCKS5-Authentifizierungslänge ergänzt (#724, PR #734)
- **preview** Fehler in der Office-Vorschau bei nicht maskiertem `>` in Dokumentattributen behoben (PR #730)
- **wsl** Fehlerhafte Zuordnung von WSL-Laufwerkseinbindungen ohne Optionstrennzeichen behoben (PR #737)
- **update** Ungültige Versionsangaben werden beim Versionsvergleich nicht mehr als gültige Reihenfolge gewertet (PR #736)

### v2.21.0-beta.13

**Neue Funktionen**
- **ai** Gesprächskontext-Extraktion für Absichtsvorhersage und Prompt-Verbesserung erweitert, mit einstellbarer Rundenzahl, Zeichenlimit und Werkzeugaktivität (PR #714)
- **sidebar** Optionale Einstellung (standardmäßig aus) ergänzt, um den Projektnamen im Untertitel angehefteter Chats anzuzeigen (PR #712)
- **i18n** Limit für eigene Übersetzungswörterbücher auf 5000 Einträge erhöht und Kürzungswarnung bei Überschreitung ergänzt (#708, PR #711)
- **plugins** Chat Images (Medien- und Dateiübersicht im Chat mit Vorschau und Nachrichtensprung) zum Verzeichnis für Community-Erweiterungen hinzugefügt (PR #703)

**Fehlerbehebungen**
- **compat** Eigenständige Hinweiskarte unten rechts im Hauptfenster bei Kompatibilitätsfehlern nach Client-Updates anzeigen, inklusive Update-Prüfung, Ein-Klick-Installation und ausklappbarer Diagnose (#704, PR #710)
- **update** Fehlgeschlagene Wiederherstellungen hostverwalteter Hintergrunddienste an einen getrennten Prozess mit Wartezeit und Versuchslimit auslagern, um Neustartschleifen und veraltete Rollback-Status zu vermeiden (#693, PR #695)
- **windows** Bedarfsgerechte Administrator-Übergabe beim Neustart eines erhöht gestarteten Antigravity-Clients unterstützen (#706, PR #707)
- **native** Bei fehlgeschlagenem lokalem Ressourcenlesen immer blockweise nachladen, Port-Erreichbarkeit in der Diagnose melden und durchgesickerte Umgebungs-Proxys für lokale Loopback-Anfragen umgehen (#649)
- **accounts** Beim Lesen aus dem Linux-Schlüsselbund bei UTF-8-Dekodierungsfehlern automatisch auf rohe Byte-Anmeldedaten zurückfallen (#701, PR #705)
- **accounts** Kontingentgruppen des Kontos bei der Modellverfügbarkeitsprüfung berücksichtigen, um Fehleinschätzungen zwischen Gruppen zu beheben (PR #700)
- **ui** Begleit-Plugin-Panels im rechten Zusatzbereich erkennen und vom benachbarten Tab-Wechsel ausschließen, um unbeabsichtigtes Verdecken zu verhindern (#691, PR #696)
- **composer** Automatisches Anhängen von eingefügtem Text bis 1 MB als `.txt`-Datei auch in SSH-Remote-Fenstern erlauben (#713, PR #716)
- **proxy** Mehrere Platzhalter in `*.`-Regeln und Domains mit führendem Punkt in Proxy-Ausnahmen unterstützen (PR #699)
- **plugins** Aktuelle Einzelrunden-Kontextnutzung und kumulierte Sitzungswerte für Begleit-Erweiterungen getrennt melden (#697, PR #698)

### v2.21.0-beta.12

**Neue Funktionen**
- **ssh** Unterstützt Bereitstellung und Betrieb externer Subagenten auf entfernten SSH-Hosts mit Bestätigungsdialog, Nur-Lese-Standardrechten, Synchronisierung und Ein-Klick-Entfernung (PR #644)
- **ssh** Fügt eine gerätelokale Einstellung für den SSH-Client-Pfad hinzu, die nur in SSH- und WSL-Umgebungen erscheint und nicht synchronisiert wird (#672, PR #688)
- **plugins** Nimmt Overview Memo (lokale Notizen in der rechten Übersicht) in das Verzeichnis der Community-Erweiterungen auf (PR #643)

**Fehlerbehebungen**
- **update** Ermöglicht dem Sidecar nach einem inkompatiblen Client-Upgrade die automatische Suche und Installation kompatibler Updates derselben Hauptversion inklusive Rate-Limit-Pause und dauerhaftem Rollback-Schutz (PR #667)
- **accounts** Unterstützt Import und Export des einheitlichen Anmeldeformats ab Antigravity 2.40 sowie die ausdrückliche Übernahme des aktiven Systemkontos nach einem externen Wechsel (#668, PR #669)
- **accounts** Synchronisiert nach dem Kontowechsel das in Orca ausgewählte Antigravity-Konto, damit Orca beim Start keine älteren Zugangsdaten zurückspielt (#675, PR #676)
- **ssh** Lädt Frontend-Ressourcen in SSH- und WSL2-Fenstern blockweise und bewahrt den Erstfehler, sodass große Skripte die Einbindung nicht mehr blockieren (#672, PR #686)
- **sidebar** Behebt nicht wirksame Änderungen der sichtbaren Projektgespräche sowie lokalisierte Seitenleisten-Erkennung und klappt Gruppen bei Limit-Änderung zurück (#671, PR #674)
- **composer** Wiederholt das Lesen verzögerter Protokolle nach Antwortende, damit Eingabevorhersagen zuverlässig starten ohne Fokus-Auslösung zu blockieren oder veraltete Runden zu nutzen (#677, PR #687)
- **subagents** Stellt den automatischen Wechsel des OpenAI-Token-Felds wieder her, bewahrt Ratenlimit- und Anmeldefehler bei Bildanfragen und korrigiert die Claude-Proxy-Auflösung (#680, PR #683)
- **translation** Bricht parallele KI-Stapelübersetzungen beim ersten Fehler sofort ab und zählt alle Unicode-Buchstaben in Titeln korrekt (#681, PR #684)
- **sync** Behebt Filterung zusätzlicher Verzeichnisse, versehentliches Zurücksetzen der Abklingzeit, Wettläufe beim Stoppen und das Bereinigen nicht leerer Ordner unter Windows (#682, PR #685)
- **windows** Durchsucht auch umgeleitete Desktop-, öffentliche und Autostart-Ordner nach Windows-Verknüpfungen und entfernt beim Wiederherstellen nur selbst hinzugefügte Parameter (#547, PR #690)
- **perf** Verwendet unveränderte Nutzungsdaten nach Ablauf des Cache-TTL direkt weiter, ohne nachgelagerte Caches neu aufzubauen (#679)
- **perf** Gibt abgetrennte Zeit-Labels frei, begrenzt Scans für Prompt-Menü und automatisches Einklappen und liest für die Vorhersage nur die letzten zwei Runden rückwärts (#678)

### v2.21.0-beta.11

**Neue Funktionen**
- **ui** Zeigt jetzt auch in Nebengesprächen pro Antwort Fußzeilen-Statistiken zu Modell, Tokens, Cache-Anteil und geschätzten Kosten an (#657, PR #628)

**Fehlerbehebungen**
- **perf** Speichert Nutzungs- und Ereignis-Caches inkrementell in einer lokalen Datenbank statt bei jeder neuen Anfrage komplette Dateien neu zu schreiben, samt automatischer Migration und Sicherung alter Dateien (#658, PR #659)
- **accounts** Unterstützt das ab Antigravity 2.40 eingeführte einheitliche Anmeldeformat für lokale, SSH- und WSL2-Umgebungen (PR #655)
- **accounts** Erkennt lokale Kontowechsel ohne Kontingentabfragen und verhindert so falsch zugeordnete Nutzungsdaten bei mehreren Konten (#632, PR #633)
- **ui** Öffnet das Übersichts-Overlay beim Gesprächswechsel in schmalen oder geteilten Fenstern nicht mehr automatisch über dem Chat (#654, PR #664)
- **ui** Hält Zeilenhöhe und Darstellung der Seitenleisten-Gruppe für laufende und ungelesene Gespräche beim Scrollen langer Listen stabil (PR #630)
- **composer** Verwendet eine bereits vorliegende Eingabevorhersage beim erneuten Fokussieren des Eingabefelds weiter, statt sie neu zu berechnen (#652)
- **subagents** Behält beim Fortsetzen langer externer Subagent-Sitzungen die gemessene Kontextgröße bei, vermeidet unnötige Komprimierung und beschleunigt große Komprimierungen durch begrenzte Parallelisierung (#634)
- **subagents** Behält den Hinweis beim Erreichen des Schrittlimits externer Subagenten bei und zeigt nach dem Fortsetzen die Laufzeit des aktuellen Durchlaufs statt der Gesamtzeit an (#635, PR #639)
- **update** Verbessert Windows-Updates in der App durch stabilen Laufzeit-Fallback, Übernahme von Proxy-Umgebungsvariablen und längere Download-Timeouts bei langsamen Verbindungen (#626, PR #631)
- **windows** Behebt fehlgeschlagene Hintergrund-Weck-Hooks unter Windows und repariert veraltete Hooks beim Start automatisch (PR #629)
- **wsl** Öffnet beim Befehl Im Ordner anzeigen unter WSL das passende Verzeichnis im Windows-Explorer (#650)
- **ssh** Verlängert das Timeout für SSH-Remote-Statistiken und fasst doppelte gleichzeitige Abrufe zusammen, um Fehlermeldungen bei langsamen Leitungen zu reduzieren (#636)
- **macos** Verhindert, dass lokale macOS-Desktopfenster wegen vererbter SSH-Umgebungsvariablen fälschlich als SSH-Remote-Sitzung erkannt werden (PR #663)
- **i18n** Präzisiert chinesische und englische Beschriftungen für Worktree- und Gesprächsaktionen und behebt fehlende Übersetzungs-Fallbacks sowie Pluralformen (PR #641, PR #642)

### v2.21.0-beta.10

**Fehlerbehebungen**
- **native** Unterstützung für Antigravity 2.41.0 und 2.41.1 ergänzt, sodass Kurzinfos und Seitenleisten-Gesprächsliste nach dem Update wieder laden (#648, #660, PR #651, PR #653)
- **stability** Wiederholtes Nachladen des Oberflächenskripts nach Kompatibilitätsfehlern gestoppt, um steigenden Speicherverbrauch und Abstürze zu vermeiden (#661, PR #662)

### v2.21.0-beta.9

**Neue Funktionen**
- **quota** Einklappbares Balkendiagramm zum Kontingentverlauf auf der Seite Konten und Kontingent hinzugefügt, das eingeklappt den letzten Zyklus und aufgeklappt Wochen- oder 5-Stunden-Schätzungen für Kosten und Token zeigt (#620)

**Fehlerbehebungen**
- **macos** Behält Debug-Port- und Proxy-Startparameter beim automatischen Neustart oder Kontowechsel unter macOS bei, um wiederholte Neustarts zu verhindern (#623)
- **perf** Pausiert die Leuchtanimation im Eingabefeld bei ausgeblendetem Tab, außerhalb des sichtbaren Bereichs oder ohne Fensterfokus und hält das Bildratenlimit ein, um die GPU-Last zu senken (#625)

### v2.21.0-beta.8

**Neue Funktionen**
- **usage** Erkennt von Kettu verwaltete Antigravity-Sitzungen automatisch und ordnet die Nutzung den jeweiligen Konten zu (#612)
- **update** Ermöglicht Plugin-Updates per Umgebungsvariable, wenn `~/.gemini` ein Git-Dotfiles-Repository ist (#607, #616)

**Fehlerbehebungen**
- **ui** Verhindert, dass einzelne Tilden in Antworten (z. B. Zahlenbereiche) als durchgestrichen dargestellt werden, während doppelte Tilden erhalten bleiben (#618)
- **perf** Vermeidet wiederholtes vollständiges Neuschreiben von Nutzungs-Cache und Kontingent-Stichproben im Leerlauf (#617)
- **usage** Fasst mehrere Sitzungsordner neuerer Orca-Versionen zu einer Quelle zusammen und ordnet frühere Sitzungen ihren Konten zu (#608, #609)
- **composer** Wandelt lokal eingefügte Text-, Code- und Log-Dateien wie beim nativen Drag-and-Drop in Pfadverweise um (#597)
- **drafts** Lockert die Versandprüfung und verhindert stilles Wiedereinfügen gesendeter Nachrichten, um falsche Warnungen und doppelte Entwürfe zu vermeiden (#606)
- **translation** Isoliert den Quelltext der Denkprozess-Übersetzung und verwirft fehlgeleitete Ausgaben, damit der Cache sauber bleibt (#604, #610)
- **subagents** Erlaubt die Auswahl der persistent-Denkstufe für GPT-6.3 Astra und erkennt das Modell bei der automatischen leichten Stufe (#605, #613)
- **i18n** Wendet eigene Übersetzungen (`custom-i18n.json`) nun auch auf Begrüßungen und Vorschläge der Startseite an (#614)
- **windows** Behebt die Prozesserkennung, wenn der Windows-Benutzername Nicht-ASCII-Zeichen oder Klammern enthält (#606, #615)
- **privacy** Schwärzt Basic-Authentifizierungsheader und geheime Zugriffsschlüssel (#570, #571)

### v2.21.0-beta.7

**Neue Funktionen**
- **translation** Google, Microsoft oder ein eigenes KI-Modell auswählen. Nur der kostenlose Automatikmodus wechselt zwischen Google und Microsoft (#444)
- **subagents** Die integrierte Websuche lässt sich pro benutzerdefiniertem Anbieter abschalten (#595)
- **plugins** Pi CLI zur Liste der Community-Erweiterungen hinzugefügt (#493)

**Fehlerbehebungen**
- **accounts** Gespeicherte Konten und Notizen bleiben bei Lesefehlern erhalten (#581, #600)
- **native** Wiederholte Verbindungsabbrüche bei lange geöffneten Fenstern behoben (#572)
- **macOS / Linux** Probleme mit dem Hintergrundstart und unerwartet geöffneten Fenstern nach Updates unter macOS und Linux behoben (#584)
- **update** Das Abschalten der Updateprüfung stoppt ausstehende automatische Installationen. Einstellungen werden zwischen Fenstern abgeglichen und Fehlmeldungen reduziert (#582)
- **composer** Geänderte Dateiverweise und Zeilenumbrüche bleiben erhalten. Fehlgeschlagene Sendeversuche überschreiben keine Entwürfe mehr (#579)
- **progress** Parallel laufende Werkzeuge bleiben sichtbar, Fehler und Aufgaben der vorigen Runde verschwinden (#576)
- **usage** Sitzungen neuer Orca-Versionen werden erfasst. Frühere Modellnamen und Nutzungsdetails werden korrekt angezeigt (#583, #598, #599)
- **translation** Laufende Übersetzungen füllen den geleerten Cache nicht mehr auf (#578)
- **ui** Stabile Zahlenbreiten in der Fußleiste, korrekte Akzentfarbe in der Seitenleiste und Menüschriftgröße für Statistiken (#569, #596, #601)
- **drafts** Alte Entwürfe überschreiben keine neueren und kehren nach dem Löschen nicht zurück. Bei zu langen Eingaben bleibt der letzte Stand erhalten, bei unklarem Versand ist eine manuelle Wiederherstellung möglich (#580)
- **prompts** Schutz vor dem Überschreiben unlesbarer Prompt-Sammlungen, keine versehentliche Bestätigung bei der Texteingabe und korrekte Importanzahl (#577)

### v2.21.0-beta.6

**Fehlerbehebungen**
- **native** Unterstützung für Antigravity 2.40.0. Nach dem Update erscheint die Plugin-Oberfläche wieder, statt beim Warten auf das Antigravity-Fenster hängen zu bleiben (#573, PR #591)

### v2.21.0-beta.5

**Neue Funktionen**
- **accounts** Schließt der Browser die Anmeldung beim Hinzufügen eines Kontos nicht selbst ab, kann der localhost-Rückruflink aus der Adressleiste eingefügt werden
- **accounts** Konten dieses Computers lassen sich in eine Datei exportieren und auf einem anderen Computer importieren, jeweils mit Auswahl der Konten. Importierte Konten werden beim ersten Wechsel geprüft; ist eines ungültig, wird zum vorherigen Konto zurückgekehrt (Windows)
- **accounts** Der Dialog zum Hinzufügen von Konten ist überarbeitet und zeigt nach Auswahl einer Datei die darin enthaltenen Konten
- **subagents** Laufenden externen Subagenten lassen sich zusätzliche Anweisungen schicken, ohne sie anzuhalten, und Subagenten können im übergeordneten Chat nachfragen, wenn sie eine Entscheidung brauchen (PR #555)
- **ui** Neue Schaltfläche zum Neustart von Antigravity im Schnellpanel und auf der Vollseite (PR #558)
- **plugins** Agent Team und Follow-up Suggestion Cards sind neu in der Liste der Community-Plugins (PR #557, PR #563)

**Fehlerbehebungen**
- **composer** Bereits gesendete Nachrichten erscheinen beim Zurückkehren in einen Chat nicht mehr erneut im Eingabefeld (#516, #564, #565, PR #550)
- **codex** Codex aus dem Microsoft Store wird nicht mehr als nicht installiert gemeldet, wenn die Erkennung zu lange dauert (#568)
- **update** In-App-Updates scheitern nicht mehr dauerhaft mit der Meldung, dass bereits ein Update läuft (#475)
- **accounts** Die Bestätigung beim Einschalten des Kontowechsels weist jetzt darauf hin, dass das Wechseln zwischen Konten zum Umgehen von Nutzungslimits gegen die Nutzungsbedingungen von Google verstoßen kann (#567)
- **macos** Nach der Installation unter macOS werden MCP-Werkzeugaufrufe nicht mehr alle blockiert (#554, PR #562)
- **ui** Die Sprachmodus-Schaltfläche bleibt nicht mehr sichtbar, wenn die Option zum Ausblenden aktiviert ist (#559, PR #560)
- **subagents** Der eckige blaue Fokusrahmen im Eingabefeld der Subagenten-Seitenleiste ist entfernt (#553)
- **launcher** Der Startdialog nennt jetzt den tatsächlichen Grund, dass Powertools diesmal nicht mit Antigravity geladen wurde, statt ein Update zu melden (#547)
- **ssh** Per SSH wird ein entferntes Node mit Statistikunterstützung bevorzugt; ist es zu alt, empfiehlt die Sitzungsstatistik Node.js 22.13 oder neuer (#539)
- **outline** Navigationspunkte in der Übersicht und der Seitenleiste sitzen bei Chats mit Inline-Bearbeitungen oder Zurücksetzungen wieder richtig (#561)
- **quota** Die Schätzung für 100 % des Wochenkontingents fällt bei vielen Messpunkten nicht mehr viel zu niedrig aus (#548)
- **subagents** Externe Subagenten wiederholen Kontextverdichtung und fehlerhafte Werkzeugaufrufe nur noch begrenzt, und der übergeordnete Chat wird auch nach einem unerwarteten Ende des MCP-Hosts geweckt (PR #543, PR #556)

### v2.21.0-beta.4

**Neue Funktionen**
- **composer** Mit aktivierter Absichtsvorhersage wird nach jeder Antwort in Vordergrund- und Hintergrund-Gesprächen ein Vorschlag erstellt und zwischengespeichert, der beim Zurückkehren ohne weiteren Klick erscheint (#536)

**Fehlerbehebungen**
- **subagents** Fehlende Benachrichtigungen des Hauptgesprächs behoben, wenn der erste Weckversuch nach Abschluss externer Subagenten fehlschlägt; der eigentliche Fehler bleibt erhalten (#540)
- **sidebar** Projektname wird in Seitenleistentiteln mit Erstellungsdatum nicht mehr doppelt angezeigt, wenn Antigravity 2.39 nach Projekt gruppiert (#537)
- **edit** Enter und Esc funktionieren beim direkten Bearbeiten von Nachrichten wieder zuverlässig, das Eingabefeld bleibt nicht mehr in einer alten Nachricht hängen (PR #538)

### v2.21.0-beta.3

**Neue Funktionen**
- **usage** Anfragen aus geöffneten Antigravity-Cloud-Sitzungen werden in der Nutzungsstatistik mit der Quelle Cloud erfasst, lassen sich filtern und fließen in die Kontingentschätzung des aktuellen Kontos ein (#517)
- **pricing** Preise oder Multiplikatoren pro Modell lassen sich auf der Seite „Preise“ bearbeiten; Änderungen bleiben nach dem Neuladen der Preise und nach Neustarts erhalten und lassen sich pro Zeile zurücksetzen. Carbon wird für die Kontingentschätzung standardmäßig mit dem 3-fachen offiziellen API-Preis berechnet (#520, PR #529)
- **ui** Eigene Einstellung für die Code-Schriftart; leer gelassen gilt die UI-Schriftart (PR #519)
- **files** Optionale Tastenkombination mit Klick, um Dateien aus Chat-Dateilinks und dem Dateibaum im Ordner anzuzeigen, standardmäßig aus (PR #526)
- **composer** Der Hinweis `[Tab]` bei Vorschlägen im Eingabefeld lässt sich anklicken, um den Vorschlag einzufügen (PR #535)
- **composer** Entwürfe im Eingabefeld werden laufend gespeichert, sodass nicht gesendeter Text Neustarts, Updates und Abstürze übersteht (#516)
- **providers** Anfragen an OpenCode Go als eigener Anbieter bleiben automatisch in derselben Sitzung, ohne zusätzliche Einrichtung (#527)
- **plugins** Das Begleit-Plugin NOOA Context wurde in das kuratierte Verzeichnis aufgenommen (PR #532)

**Fehlerbehebungen**
- **settings** Gespeicherte Einstellungen werden nicht mehr auf Standardwerte zurückgesetzt, wenn die Einstellungsdatei beim Start nicht gelesen werden konnte (#534)
- **stats** Die Durchschnittsgeschwindigkeit wird nicht mehr höher als die Spitzengeschwindigkeit angezeigt (#534)
- **translate** Eigene KI-Übersetzung beantwortet Schritt- und Befehlszusammenfassungen nicht mehr als Anweisungen, leere Übersetzungen von Denkprozessen gelten nicht mehr als erfolgreich, und spät geladene Denkblöcke werden ebenfalls übersetzt (#523, #524, #525)
- **ui** Verschobene Tooltips der Gliederungspunkte behoben, wenn die Gesprächsgliederung immer angezeigt wird (#530, PR #533)
- **wsl** Wiederholte Aufforderung zum Neustart unter WSL2 behoben, wenn appendWindowsPath auf false gesetzt ist (#518)

### v2.21.0-beta.2

**Neue Funktionen**
- **sidebar** Natürliche Namenssortierung für Seitenleistenprojekte (führende Zahlen numerisch, Plugin-Projekte stets am Ende) mit Ein-Klick-Umschaltung zwischen aufsteigend und absteigend im Seitenleistenmenü und in den Einstellungen sowie automatischer Einsortierung bei neuen oder umbenannten Projekten (#490)
- **subagents** Optionale isolierte Git-Worktrees mit Werkzeugen für Diff, Merge und Bereinigung, damit externe Subagenten parallel arbeiten können, ohne den Hauptarbeitsbaum zu überschreiben (#465, PR #498)
- **subagents** Lokale Bildanhänge und schreibgeschützte lokale Skill-Verzeichnisse für Direct-API-Worker sowie ein Werkzeug zum Abbrechen laufender Worker bei Bedarf (PR #501, PR #509, PR #510)
- **ui** Live-Vorschau für den aktiven Eingabefeld-Lichtrahmen in den Einstellungen mit direkter Aktualisierung von Farbpalette, Geschwindigkeit und Stärke (PR #489)
- **quota** Automatische Erkennung der Orca-Kontoadresse, getrennte Kontingent-Schalter pro externer Quelle und Korrektur von 100-%-Rücksetzzyklen (PR #503)

**Fehlerbehebungen**
- **perf** Hintergrund-CPU-Schleife bei aktivierter automatischer Titelübersetzung behoben (#491, PR #506) und Startanbindung sowie Kaltstart-Erkennung für Antigravity 2.39 beschleunigt (PR #505)
- **subagents** Nach einem Host-Absturz hängende Worker werden bereinigt und lassen sich wieder stoppen oder entfernen (#496, #515, PR #504); Standard-Schrittbegrenzung für Direct-API-Worker zugunsten einer Schutzabschaltung bei wiederholten Fehlern entfernt (#499); Kontext- und Ausgabegrenzen abgerufener Modelle bleiben erhalten und das Standard-Ausgabelimit für Anthropic auf 16.384 erhöht (#512, #514)
- **progress** Zeitmessung paralleler Werkzeuge, Aktivitätsanzeige und doppelte Abzeichen in der Übersicht korrigiert (PR #513)
- **proxy** Zeitlimit für den Proxy-TLS-Handshake erhöht und automatische Wiederholung bei kurzen Verbindungsabbrüchen ergänzt (PR #500)
- **i18n** Denkprozesse und Aktivitätszusammenfassungen in Nebenfragen (`/btw`) werden mitübersetzt (#508, PR #511) und verbleibende Startseiten-Texte in traditionellem Chinesisch ergänzt (#497)
- **ui** Keine zurückbleibenden Ringe, Übersichts-Pins oder Titeländerungen mehr, wenn die UI-Schalter deaktiviert sind (PR #502), und Dateikopieren unter macOS für Pfade mit Leerzeichen oder Nicht-ASCII-Zeichen repariert (#507)

### v2.21.0-beta.1

**Neue Funktionen**
- **prompts** Das native `+`-Menü des Eingabefelds bietet „Prompt einfügen“. Das kompakte Bedienfeld mit zwei Spalten bietet Suche, Gruppen, Vorschau, direktes Anlegen, Bearbeiten und Löschen sowie JSON-Import und -Export. Markierter Text lässt sich per Rechtsklick als Prompt speichern (basierend auf PR #460)
- **sidebar** Die Monitorgruppe in der Seitenleiste kann Einträge einzeilig anzeigen. Überschriftenfarbe, Abstände und Ein- und Ausklappen entsprechen der nativen Seitenleiste von Antigravity 2.39 (#480)
- **proxy** In den Einstellungen für den eigenständigen Proxy lässt sich festlegen, ob externe Subagenten den Plugin-Proxy übernehmen (#481)

**Fehlerbehebungen**
- **quota** Die geschätzten Kosten für das Wochenkontingent bleiben sichtbar, wenn für einige Anfragen Preise fehlen. Die Schätzung wird auch nach verzögerter Erfassung der Nutzung aktualisiert. Öffentliche API-Standardtarife für Gemini 3.5 / 3.7 Flash ergänzt und die Auswahl des abgelaufenen Einführungstarifs entfernt
- **i18n** Native Systemkontextmenüs in Antigravity 2.39 für alle 13 Sprachen übersetzt (PR #486). Nicht anklickbare Einträge und gemischte Sprachen im Monitor-Untermenü der Seitenleiste behoben (PR #484)
- **subagents** Berechtigungsänderungen bei Rückfragen gelten für die aktive Sitzung des externen Subagenten. Die native automatische Reaktivierung funktioniert wieder (#479). DeepSeek V4 wird mit einer Million Token Kontext erkannt und bleibt bei einer fehlgeschlagenen vorzeitigen Kontextkomprimierung nicht mehr hängen (PR #483)
- **ui** Der Ladehinweis für Vorschläge zur Eingabe erscheint direkt im Eingabefeld, ohne eine zusätzliche Zeile zu belegen (#480)
- **update** Wiederherstellung nach unterbrochenen Updates und Prüfung des laufenden Clients verbessert (#477). Antigravity 2.39 erholt sich zuverlässiger von Startfehlern und behält gespeicherte Kontingentdaten (#478). Bei einem fehlgeschlagenen Kontowechsel zeigt der Hinweis den Grund an (PR #482)
- **sidecar** Hintergrundabfragen pausieren bei ausgeblendetem Fenster. Bei nicht erreichbaren Ports verlängern sich die Wartezeiten zwischen Versuchen (PR #485)

### v2.20.0

**Funktionen**
- **stable** Übernimmt alle Funktionen von `v2.20.0-beta.1` bis `beta.23` in den stabilen Kanal: Antigravity 2.39.0 Kompatibilität und Kontingentabgleich, lokales Claude Code CLI Subagent-Backend mit nativem automatischem Wakeup (#437), externe Antigravity ACP-Erkennung mit Kontozuordnung, Git-Branch-Leiste, Offline-Office- und lokale HTML-Vorschau, Multi-Theme-CSS-Manager, WebDAV-Sync, Prompt-Verbesserer, 7-Tage-Kontingenttempo, Routing-Varianten, Datenschutz-Maskierung (PR #433) und Plugin-Verzeichnis inkl. Agent Commander ACP Bridge (PR #466)
- **i18n** Eigener Schalter zum Lokalisieren der nativen Antigravity-Oberfläche, um diese bei Bedarf auf Englisch zu belassen (#470, PR #471)
- **ui** Neue Einstellung für die Strahlstärke des aktiven Eingabefeld-Leuchtrahmens (PR #445)
- **subagents** Live-Kontextnutzung wird in externen Subagent-Ergebnissen mitgeliefert (PR #426)

**Fehlerbehebungen**
- **perf** Geringere Übersetzungslast beim Streaming langer Antworten; Hintergrundbeobachtung pausiert im englischen Host-Modus (#452)
- **update** Behebt Windows-Updatefehler bei Nicht-ASCII-Benutzerpfaden (#454, PR #456) und wiederholt vorübergehende Dateisperren beim Backup-Austausch (#461)
- **subagents** Automatische Wiederherstellung bei Längenbegrenzung von Reasoning-Modellen während der Kontextkomprimierung (#472, PR #473)
- **sidebar** Behält die Reihenfolge laufender Chats bei und verhindert fehlende Einträge bei „Gelesene behalten“ (PR #450)
- **ui** Richtet `[Tab]`-Badge und Refresh-Symbol aus (PR #451), gleicht die Schriftgröße für „Tatsächliches Modell“ an und verbessert den Markdown-Kontextabgleich (#458)
- **sidecar** Zeitstempel für Statusprotokolle (#453), keine Launcher-Änderung im deaktivierten Zustand und FAQ-Risikohinweis beim automatischen Kontowechsel (#444)
- **ssh** Verlängert die Wartezeit nach SSH-Anmeldefehlern auf 5 Minuten mit klarem Hinweis zur schlüsselbasierten Anmeldung (#463)

</details>

<details>
<summary>v2.20.0 Beta-Verlauf (v2.20.0-beta.1 - v2.20.0-beta.23)</summary>

- **v2.20.0-beta.22 - beta.23**: Antigravity 2.39.0 Kompatibilität und Kontingente, Startseiten-Übersetzungen in 13 Sprachen (#443), Option zum Ausblenden des Sprachmodus-Buttons (#447) und Titelübersetzung für neue angeheftete Chats (#420, #449).
- **v2.20.0-beta.20 - beta.21**: Natives Subagent-Wakeup (#437), Modell-Sperre (#422), einheitliche externe ACP-Erkennung, Datenschutz-Maskierung (PR #433), Update-Feed-Fallback (#430) sowie Verbesserungen für Leistung, Dateianzeige und macOS-Neustart (#427, #432, #442).
- **v2.20.0-beta.16 - beta.19**: Kontextlimit pro Chat (#417), Begleit-Adapterprotokoll (#406), Orca-ACP-Statistiken (PR #413), Routing-Varianten-Vergleich (#392, PR #402), Inline-Aktualisierung für Vorschläge (PR #404) sowie Windows-Updater-, Proxy-, Seitenleisten- und SSH-Verbesserungen (#398, #399, #416, PR #418).
- **v2.20.0-beta.15**: Statischer Batch-Starter für Windows-Updates gegen Antivirus-Fehlalarme (#382, #396); Windows-Deinstallation bei gesperrtem Ordner und **Öffnen mit** für Electron-Editoren behoben (#394); Leerlauf-CPU der Titelübersetzung gesenkt (#388), Datenübertragung in Blöcken (#387), Gliederungs-Tooltips wiederhergestellt (#390), Schnellwechsel-Countdowns, Ausblenden des Claude-/GPT-Kontingents (#393) und Routing-Varianten in 13 Sprachen (PR #391).
- **v2.20.0-beta.14**: Fortschrittsberichte, parallele Suche und Kontextlimits bei Neuinstallationen standardmäßig deaktiviert; lokales Claude Code CLI (PR #372), Git-Branch-Leiste (PR #380), T3 Code ACP (PR #335), Offline-Kontingent-Snapshots (#375), Begleiterweiterungen und Markdown-Export ergänzt (#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: Phase 1 der WebDAV-Synchronisierung für nicht vertrauliche Einstellungen, Designs, Wörterbücher und Kontonotizen (PR #331), vereinheitlichte mehrspaltige Modell- und Denkintensitäts-Auswahl, optionale Sicherheits-Vorprüfungserfassung (#332), eigene Prompts für Titelübersetzungen (PR #329) und 13-sprachige Startseitenbegrüßung (PR #333) ergänzt; an das Seitenleisten-Layout von Antigravity v2.38.0 angepasst und eine Sidecar-Wiederherstellungsschaltfläche hinzugefügt (#338, #341, #351, #360).
- **v2.20.0-beta.12**: Prozessisolation beim Windows-Hot-Update mit automatischem Rollback bei Unterbrechung verbessert (#319); Windows-Anmeldedatenprüfungen vom Hauptthread verlagert (#318); Leerlauf-SSH-Sync-Verkehr reduziert (#324); optionale lokale Codex-Kontingent-Badges in der Übersicht ergänzt (#316); Seitenleisten-Überwachung mit nativer Größe, Beibehalten gelesener Einträge und `/btw`-Unterzeilen aktualisiert (#315, #317, #321); integrierte CSS-Vorlage `pixel-mascots` ergänzt (#322).
- **v2.20.0-beta.11**: Prüfung des aktiven Kontos gehärtet und macOS-Kontowechsel bis zum Beenden verzögert (PR #300); Seitenleisten-Überwachungsgruppe an native Kontextmenüs angebunden (PR #302); Bild- und Ephemeral-Flags für Codex-Subagenten ergänzt (#307); Vorhersage in langen Chats (#306) und Titelübersetzung (#304) verbessert.
- **v2.20.0-beta.10**: Dark-Mode-Darstellungsfehler in integrierten CSS-Designs behoben (#298); Multi-Konto-Ansichten an der aktiven Login-E-Mail ausgerichtet und Abweichungswarnungen ergänzt (PR #296); schreibgeschützte Stream-Stillstandserkennung und 90-Sekunden-Stillehinweise ergänzt (#297); Abschneiden rahmenloser Popovers unter Linux X11 behoben (PR #236).
- **v2.20.0-beta.9**: Lokale 7-Tage-Referenzmarken für das Wochenkontingent ergänzt (#285); Ein-Klick-Markdown-Export von Sitzungen ergänzt (#282); anpassbare Tastenkürzel für die Prompt-Verbesserung ergänzt (#292); Codex-Geschwindigkeitsstufen ergänzt (PR #295); native Gesprächsgliederung in schmalen Fenstern erhalten (#280).
- **v2.20.0-beta.8**: Kontext- und Geschwindigkeits-Popovers am Eingabefeld um klappbare Unterkategorien, TTFT-Perzentile und Wiederholungszusammenfassungen erweitert (#264); Kreuzfilterung, Drilldown-Links und nebeneinanderliegende Verteilungskarten in der Übersicht ergänzt (#275).
- **v2.20.0-beta.7**: Übersetzung von Aktivitätszusammenfassungen in eigenen Schalter getrennt (#271); Übersetzungs-Cache und Originalanzeige beim Überfahren gehärtet (#266 - #270); Proxy-Pooling, Einfügen großer Zwischenablagen (1-32 MiB, PR #265), Analyse-Cache-Schreibvorgänge und Hintergrund-`/btw`-Verfolgung verbessert.
- **v2.20.0-beta.6**: Falsche Remote-SSH-Erkennung in lokalen Fenstern bei Office-Vorschau, HTML-Vorschau und Prompt-Verbesserung behoben (PR #251); Kontingentgruppen-Auswahl für automatischen Wechsel ergänzt (#250); umlaufende Hintergrundspur im Kontingent-Halo des Eingabefelds ergänzt (#254).
- **v2.20.0-beta.5**: Leistung der Office-Vorschau bei großen Tabellen und Dokumenten verbessert (#245); inkrementelles Log-Parsing, TTFT-Perzentile und optionalen geteilten Kontingentpool für geräteübergreifende Synchronisierung ergänzt (#234, #237, PR #239).
- **v2.20.0-beta.4**: Subagenten-Modellauswahl auf dreispaltige Denkintensitäts-Auswahl umgestellt (#228); lokale HTML-Vorschau im integrierten Browser (#233), Cache-Treffer-Sparklines (PR #230), separate Übersetzungs-Zielsprache (PR #221) und macOS-Animations-FPS-Begrenzung (PR #226) ergänzt.
- **v2.20.0-beta.3**: Eingefügte lokale Dateien über 20 MB in native Erwähnungen umgewandelt (PR #211); automatisches Erweitern von Denkblöcken, automatisches Einklappen von MCP-Toolkarten (#218) und Erstellungsdatum-Präfixe in der Seitenleiste (PR #216) ergänzt.
- **v2.20.0-beta.2**: Nutzungsquellen als `App` vs. `CLI` gekennzeichnet (#208); manuellen OAuth-Code-Fallback für Kontoanmeldung ergänzt (#195); Eingabefeld-Prompt-Verbesserer (PR #196) und Offline-Office-Vorschau (#164) ergänzt.
- **v2.20.0-beta.1**: Benutzerdefinierten CSS-Manager für mehrere Designs mit den Vorlagen Default, Warm paper und Morandi mineral, Einzeldateien pro Design und Vorlagen-Reset eingeführt.

</details>

<details>
<summary>Frühere stabile Versionen (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: Thailändisch als 13. Oberflächensprache ergänzt und Live-Wechselkursanzeige auf 16 globale Währungen erweitert (PR #232); Hintergrund-Kontingentabfrage gedrosselt (#231); Installation unter PowerShell ConstrainedLanguage und Windows-Update-Verifizierung korrigiert (#210, PR #213); asynchrone Subagenten-Starts und Erfassung unbepreister Modelle verbessert (#182, #183).
- **v2.19.0 - v2.19.2**: Stabil/Beta-Kanalwechsel, Editor für benutzerdefiniertes CSS (#184), automatische Titelübersetzung (PR #175), Nutzungsverteilung nach Projekt, Linux-SSH-Multi-Konto-Unterstützung (#170), Seitenleisten-Überwachungsgruppe und Windows-Direktstart-Verknüpfungen (#168) ergänzt.
- **v2.18.0**: Externe Subagenten (Powertools) eingeführt, die lokale Repository-Aufgaben per MCP an lokales OpenAI Codex oder eigene Anbieter mit angedocktem Panel und vollständigem Arbeitsbereich delegieren.
- **v2.17.0 - v2.17.3**: Denkprozess-Übersetzung, Eingabe-Absichtsvorhersage, benutzerdefinierte Anbieter für 4 Protokolle, geräteübergreifende Nutzungssynchronisierung, automatische lokale Proxy-Erkennung, `.txt`-Anhänge bei langem Einfügen, Doppelring-Kontingentanzeige, 3D-Fortschrittskugel und Komprimierungszählung ergänzt.
- **v2.15.0 - v2.16.14**: Einstellungen in durchsuchbare Tabs neu gegliedert; `agy`-CLI-Nutzung zusammengeführt; Rahmenstrahlen für Eingabefeld und Seitenleiste, Titelleisten-Schnellübersicht, Volltextsuche in der nativen Auswahl, dynamisches **Öffnen mit >** und 9 weitere Oberflächensprachen ergänzt.
- **v2.10.0 - v2.14.3**: Kompatibilität mit Antigravity 2.32 - 2.35, Multi-Konto-Wechsel, Proxy ohne TUN, Remote-SSH-Statistiken, WSL2-Unterstützung, verifizierte In-App-Updates, Sitzungsverzweigung und direkte Nachrichtenbearbeitung ergänzt.

</details>

---

## Lizenz & Links

- **Lizenz**: [MIT-Lizenz](../LICENSE)
- **Probleme**: [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (bitte Betriebssystem, Antigravity-Version und Plugin-Version angeben)
- **Community**: [LINUX DO](https://linux.do/)
