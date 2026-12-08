AxForge
=======

A) For users  (Setup file)
--------------------------
1) Run  AxForge-Setup.exe
2) Pick language (Arabic / English) and theme (Night / Day / Christmas) -> Continue
3) Pick the folder to install into -> Download
   It downloads the engine (Electron) + the app files from GitHub, then opens the app.
4) From now on, this same exe just opens the app (also a Desktop / Start-menu shortcut is created).
5) When a new version is published, the app shows an "Update" window (also Settings -> Updates). Click Update now:
   the new files download into the folder you chose (progress is shown inside the app), the app closes by itself and re-opens. Nothing else.

B) For you (the developer) - 3 easy steps
-----------------------------------------
1) Write what is new in  app\package.json  under "notes" (ar / en lists). Then double-click  Publish_Update.cmd  and press Enter.
   (It shows the version on GitHub now and the version in this folder, and suggests the right number.
    It writes the version + today's date into app\package.json, builds the Setup file
    and opens the folder GitHub_Upload + your GitHub upload page.)
2) In the folder GitHub_Upload press Ctrl+A (select everything INSIDE it), drag it into the GitHub page,
   wait for the upload to finish, then press the green "Commit changes".
   IMPORTANT: drag the CONTENTS, not the folder GitHub_Upload itself. The folder "app" must sit at the TOP of the repo.
3) Go back to the black window and press Enter: it checks GitHub by itself and says [OK] when users can get the update.
   You can run  Check_GitHub.cmd  any time to test again.
Everyone who opens the app gets the "Update now" window (also at Settings -> Updates -> Check for updates). No Git needed.

What must be on GitHub: public repo, branch main, and at the top of the repo:  app\  (with app\package.json),  setup\,  AxForge-Setup.exe
Nothing else (no Release, no Tag).  The update check reads only  app/package.json  -> its "version" must be HIGHER than the user's.
Quick manual test: open this link in a browser, it must show the new version:
  https://raw.githubusercontent.com/wwadewa17-netizen/AxForge/main/app/package.json

First time only: create a PUBLIC repo on GitHub named AxForge (branch: main).
Repo used by Setup + updater:  wwadewa17-netizen/AxForge  (main)
  -> if your account/repo is different, change it in setup\Setup.cs (Cfg.Repo) and app\main\updater.js (GH_REPO).

In the app:  Settings -> Updates  shows your version, its date, the latest version + its release date,
when it last checked, a "Check for updates" button and an "Update now" button.

Download safety: if GitHub is blocked/slow, Setup automatically tries a mirror (jsDelivr) and finally uses a copy of the app
embedded INSIDE AxForge-Setup.exe, so the last step no longer fails with the "internet / VPN" message.
The update check also tries several servers (GitHub, GitHub API, jsDelivr). Release notes: add them in app\package.json under "notes" (ar / en).

Updates only replace the  app  folder (small). Electron is downloaded once at install.
Your settings in %AppData%\AxForge are kept.
Note: GitHub's web upload adds/overwrites files but does not delete files you removed locally.

The voice-rooms library (ws) is bundled inside app\server\vendor\ws, so nothing has to be installed with npm.

C) Old local build (no updates)
-------------------------------
Build_AxForge.cmd still builds a portable "AxForge" folder for testing. The Update page cannot update there
(only a copy installed with AxForge-Setup.exe can update itself).

Folders
-------
app\       the program (package.json, main\, preload\, renderer\, server\, build\)  -> this is what updates replace
setup\     Setup.cs  (Setup + launcher + updater, built into AxForge-Setup.exe by Publish_Update.cmd)
publish.ps1 / Publish_Update.cmd / Check_GitHub.cmd   publishing tools
build.ps1 / Build_AxForge.cmd                          local test build
