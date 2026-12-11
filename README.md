<div align="center">

<img src="app/renderer/logo.png" alt="AxForge" width="96" height="96">

# AxForge

**Discover Steam & Epic Games in one place — with free voice rooms for every game.**
**اكتشف ألعاب Steam و Epic Games في مكان واحد — مع غرف صوتية مجانية لكل لعبة.**

![Version](https://img.shields.io/badge/version-2.6-6366f1)
![Platform](https://img.shields.io/badge/platform-Windows-0078d4)
![Electron](https://img.shields.io/badge/built%20with-Electron-47848f)
![License](https://img.shields.io/badge/license-MIT-green)

[Download](../../releases/latest) · [Changelog](CHANGELOG.md) · [Technical notes](docs/TECHNICAL_NOTES.md)

</div>

---

## Features

- **Game discovery** — browse Steam and Epic Games together: genres, prices, discounts, sorting and filters, an *Online games* filter with player count, plus "Free & deals" tabs for Epic and Steam (free games and discounts with start / end times, and upcoming sale dates).
- **Free voice rooms** — public or code-protected rooms for any game, up to 10 people, with no server to run. Audio travels peer-to-peer (WebRTC, encrypted).
- **Screen sharing** — share a screen or window with everyone in the room, up to 1080p / 60 fps.
- **Audio controls** — microphone and speaker selection, noise suppression, echo cancellation, per-person volume.
- **Notifications** — Windows notifications for new free Epic games and newly released Steam games.
- **Themes & languages** — dark, light and Christmas themes; Arabic (RTL) and English.
- **Privacy first** — no accounts, no analytics, no telemetry. The app sends nothing about you when it opens.

## Installation

1. Download **`AxForge-Setup.exe`** from the [latest release](../../releases/latest).
2. Run it and choose an install folder.
3. Updates are delivered through the in-app update screen (**Settings → Updates**).

> Windows SmartScreen may warn about an unsigned app. Choose *More info → Run anyway*.

## Updates

AxForge uses a single, version-based update system:

1. The app reads `app/package.json` from this repository (branch `main`) and compares `version`.
2. When a newer version exists, the update screen appears and the app updates itself.
3. Only the `app/` folder is replaced; your settings in `%AppData%\AxForge` are kept.

Every change — code, design, or game list — ships as a new version.

## Repository layout

```
app/              The application (this is what updates replace)
  main/           Electron main process (window, tray, updater, Epic, notifications)
  preload/        Secure bridge between main and renderer
  renderer/       UI (HTML / CSS / JS), game covers, translations
  server/         Local LAN voice server (offline fallback)
  games.json      Voice-lobby game list
  package.json    Version, release date, release notes
setup/            Installer + launcher + updater (builds AxForge-Setup.exe)
voice-cloudflare/ Optional self-hosted voice server for Cloudflare Workers
tests/            Voice / audio / end-to-end tests
docs/             Technical notes
AxForge.cmd       Maintainer menu: build, publish, verify
tools.ps1         Script behind AxForge.cmd
```

## For maintainers

Run `AxForge.cmd` on Windows:

| Option | What it does |
|---|---|
| **1** | Builds a portable test copy |
| **2** | Publishes a new version: bumps `version`, builds `AxForge-Setup.exe`, prepares `GitHub_Upload` |
| **3** | Checks which version GitHub currently shows to users |

Tests (no install needed): `node tests/audio.test.js` · `node tests/p2p.test.js` · `node tests/e2e-browser.js`.

Requirements for the updater: public repository, branch `main`, and `app/package.json` at the repository root. The repository name lives in `setup/Setup.cs` (`Cfg.Repo`) and `app/main/updater.js` (`GH_REPO`).

## License

[MIT](LICENSE)

---

<div dir="rtl" align="right">

## نبذة بالعربية

**AxForge** تطبيق سطح مكتب (ويندوز) يجمع ألعاب Steam و Epic Games في مكان واحد، مع **غرف صوتية مجانية** لكل لعبة بدون أي خادم، ومشاركة شاشة حتى 1080p، وإعدادات صوت متقدمة.

- **الخصوصية:** لا حسابات ولا إحصائيات ولا تتبّع — البرنامج لا يرسل أي بيانات عنك.
- **التحديث:** نظام واحد مبني على رقم الإصدار. عند صدور إصدار جديد تظهر شاشة التحديث ويجب تحديث البرنامج؛ تُستبدل ملفات `app` فقط وتبقى إعداداتك.
- **التثبيت:** حمّل `AxForge-Setup.exe` من صفحة [الإصدارات](../../releases/latest) وشغّله.
- **للمطوّر:** شغّل `AxForge.cmd` واختر **2** لنشر إصدار جديد. التفاصيل التقنية في [docs/TECHNICAL_NOTES.md](docs/TECHNICAL_NOTES.md).

</div>
