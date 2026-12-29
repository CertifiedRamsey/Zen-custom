# zen-custom

One codebase for all my Zen Browser customizations. It replaces the mix of
Zen Mods and Sine mods that kept overriding each other.

## Why mods were fighting

- **Zen Mods** are CSS only. Zen merges every enabled mod into one generated
  stylesheet, so two mods that style the same element just win or lose by
  load order and `!important`.
- **Sine** loads its own mods (CSS plus JS) through fx-autoconfig on top of
  that. Its styles and Zen's land in separate sheets, so who wins changes
  between updates.
- This repo fixes that by owning the styling in one place with one load
  order (`chrome/zen-custom/userChrome.css`). Turn off the Zen/Sine mods it
  replaces.
- The Sine mods you keep (Zia above all) load after this repo's styles. Where
  one styles the same thing, the module sets that mod's own variables
  (`--zia-*`) or puts an id in its selector (`:root:not(#zc)`) so it still wins.

## Features

Each one can be switched off live in `about:config`:

| Pref | What it does | Default |
| --- | --- | --- |
| `zen-custom.soft-tiles` | Faint hairline instead of dark outlines on Essentials and the selected tab, which gets a soft fill | on |
| `zen-custom.top-bar` | ⋯ menu first, all buttons spread across the top bar, no » overflow | on |
| `zen-custom.folder-icon` | Outline folder icon in the folder's colour, animation kept | on |
| `zen-custom.tight-footer` | Space icons sit just after the library button, evenly spaced | on |
| `zen-custom.square-tiles` | Essentials tiles get small square-ish corners instead of big rounded ones | on |
| `zen-custom.essentials-3-cols` | Essentials always sit in rows of exactly 3, in every space, whatever the sidebar width (works with Zia and separate essentials; turns off Zia's "last essential stretches across its row") | on |
| `zen-custom.container-dot` | Small dot in the container colour at the bottom-left of every container tab, Essentials too | on |
| `zen-custom.hide-container-bar` | Hides the coloured container edge bar so the dot replaces it | on |
| `zen-custom.smooth-topbar` | Stops the bookmarks bar flickering and the page jumping when you move the mouse to the top (window then drags from the sidebar top, not the bookmarks bar) | on |
| `zen-custom.steady-sidebar` | Stops the compact-mode sidebar sliding away and back while the mouse rests on its top row of buttons (while compact mode hides the sidebar, the window can't be dragged from it; Win+arrow keys still move it) | on |
| `zen-custom.tab-monitor` | Shift+Esc (or Ctrl+Alt+M) opens a panel of tabs grouped by space with memory, CPU and awake/asleep state; one-click sleep per tab or space; Process Manager one click away. Its toolbar button is in Customize Toolbar (JS, runs through Sine) | on |
| `zen-custom.folder-style-picker` | Right-click a folder > Change icon > Folder style… to pick Zia's folder, Zia's box, or Automatic (box past 3 tabs), for one folder, a space or every space. Choices are kept in `zen-custom.folder-style` (JS, needs Sine) | on |
| `zen-custom.pdf-night` | Night mode for the built-in PDF viewer: Alt+N, the moon in the address bar, or right-click > Night mode for PDFs. `zen-custom.pdf-night.strength` (50-100) sets how dark (JS, needs Sine) | on |
| `zen.view.show-newtab-button-top` | Zen's own setting, set to false: new tabs (Ctrl+T, +) open at the bottom of the space, and the + New Tab button moves to the bottom too. The uninstaller leaves it as it is | false |
| `zen-custom.ctrl-tab` | Ctrl+Tab skips sleeping tabs (hold Ctrl for a picker); Ctrl+Alt+Space opens a searchable tab picker. Tune with `zen-custom.ctrl-tab.delay` and `zen-custom.ctrl-tab.recent-order` (JS, runs through Sine) | on |
| `zen-custom.compact-tabs` | Shorter, rounder vertical tabs | off |
| `zen-custom.hover-close` | Close buttons only on the hovered tab | off |
| `zen-custom.floating-urlbar` | Address bar opens as a centered command palette | off |
| `zen-custom.clean-toolbar` | Hides rarely used URL bar icons | off |
| `zen-custom.clean-newtab` | Removes sponsored and news blocks from the new tab page | off |
| `zen-custom.routes-helper` | A "Routes" button on each space card in the Library that walks you through sending sites to that space (JS, runs through Sine) | on |
| `zen-custom.space-keys` | Switch-space shortcuts that always work, on every page and whatever about:keyboard says: Alt+1 to Alt+9 (Alt+0 = space 10) jump to a space, Ctrl+Alt+Right/Left go to the next/previous one (JS, runs through Sine) | on |
| `zen-custom.space-keys.flash` | After a keyboard space switch, the space's name shows for a moment at the top of the window (JS) | on |
| `zen-custom.space-keys.badges` | Hold Alt and each space icon at the bottom of the sidebar shows its number (JS + CSS; off while Zia's tab numbers use Alt) | on |
| `zen-custom.space-keys.send` | Alt+Shift+1 to 9 (0 = space 10) moves the tab you're on, or the selected tabs, to that space and goes with it (JS) | on |
| `zen-custom.space-keys.pins` | Ties a number to a space by name, so it never moves: default `{"8":"Uno"}` makes Alt+8 (and Alt+Shift+8) always Uno, asking for your PIN while it's locked (JS) | Alt+8 = Uno |
| `zen-custom.private-space` | Keeps the spaces named in `.names` (default `Uno`) out of every other space: their pages never go into Zen's shared history (they get their own, searchable in the address bar and with Ctrl+H only while you're inside and unlocked), search words typed there are taken out of the shared search history, their tabs don't show as "Switch to tab" or in Tab Monitor elsewhere, and their Recently closed tabs are wiped when you leave. Zen's space lock (Windows Hello PIN) is kept on and relocks every time you leave; after `.unload-hours` (2) locked, the space's tabs are unloaded and folders collapsed. Not covered: Zen Sync still copies the space to your other PCs, and Downloads and bookmarks stay shared (JS) | on |
| `zen-custom.shortcut-guide` | Ctrl+, opens a searchable list of every shortcut, with "Open" and "Spaces and containers" lists at the top (Zen and Zia settings and Zen's settings pages, Sine mods, downloads, history, bookmarks, passwords, add-ons, clear data, about:config, profile folder, reset zoom on all tabs, restart Zen, new space, rename space, space icon, space routing, new folder, containers, new container, a new tab in each container; each runs Zen's own command and only shows when Zen has it; type and press Enter). Type "version" to see your zen-custom, Zen and Sine versions (zen-custom and Zen with install/build dates), next to the newest on GitHub. Type "update" and press Enter (or click the zen-custom row) to copy the update command and open PowerShell with it already typed in: press Enter there to update (bootstrap.ps1 on a school PC, update.ps1 at home). Shortcuts listed: zen-custom's, Zia's (only the ones switched on), your add-ons', Zen's and Firefox's menu shortcuts, read live so changes in about:keyboard show up. Esc closes. From Zen 1.25.1, Zen's own "open settings" shortcut is also Ctrl+,: the guide keeps the key (Zen settings is its first row); don't make that Zen shortcut a global key in about:keyboard, or Windows takes Ctrl+, before the guide sees it. Space lock rows appear once Zen turns space lock on. A "Zen actions" list brings in Zen's own quick actions (compact mode, theme picker, collapse/expand all folders, split view, new little window, print and more, read from Zen so it grows with it). Enter or a click on any Zen or Firefox shortcut row runs it; results are ranked, best match first, and ↑ ↓ move through every row (JS, runs through Sine) | on |
| `zen-custom.container-emoji` | Give each container an emoji with Zen's own emoji picker (Ctrl+, > "Container emoji: …"). It replaces the container's icon in container menus and the Ctrl+, guide; tabs keep their dot. Pick "none" to undo (JS, runs through Sine) | on |
| `zen-custom.update-warning` | Checks GitHub for newer versions: zen-custom every 5 days, Zen every 12 hours, Sine every 24 hours (change with `zen-custom.update-warning.zen-custom.hours`, `.zen.hours`, `.sine.hours`). When one is newer, Sine's mod list shows an amber "Updates available" box (zen-custom's card gets an amber outline too), and the matching row in Ctrl+, > "version" turns amber. zen-custom's card gets an "Update now" button that does the same as typing "update" in Ctrl+,. Other Sine mods Sine updates itself (JS, runs through Sine) | on |
| `zen-custom.memory-guard` | Every 5 minutes, a hidden tab you haven't looked at for 10 minutes that has grown too big is dealt with: WhatsApp Web over 700 MB is quietly reloaded (back to ~300 MB, notifications keep working); any other tab over 1 GB is put to sleep. Never touches the tab showing in any Zen window (even while you're in another app), split view, Glance, tabs playing sound, picture-in-picture, camera/mic/screen sharing, or Patient containers. Limits: `.rules` (JSON), `.sleep-mb`, `.idle-min`. Tab Monitor shows what it did last (JS, runs through Sine) | on |
| `zen-custom.essentials-guest` | With container-specific Essentials on, a tab from a container that has no space of its own (say a second WhatsApp account) can still be added to the Essentials of the space you're in: right-click it > Add to Essentials. It keeps its own container, and every other Essentials row stays separate. It keeps its slot in the row after a restart (drag it once to choose; until then it sits next to the tile of the same site). It never moves to another space's row by itself, other PCs find its row by container name, and Zen Sync can't remove it. Never for Patient containers (JS, runs through Sine) | on |
| `zen-custom.sign-in` | Sign-in check: Ctrl+Alt+I (or Ctrl+, > "Sign-in check") shows, per container, which of the sites its Essentials and pinned tabs use are signed in (Google, Ulwazi, Claude, ChatGPT, Notion, GitHub; Canva and Raycast show "open to check"), with Sign in buttons and "Sign in to all missing". Type each container's email once in the panel (`.emails`, syncs through your Mozilla account, never written to this repo): Google sign-in opens with it typed, and `.hints` passes it to Google/Microsoft sign-in pages in that container, including "Continue with Google". Looks only at whether a login cookie exists, never its contents. Never for Patient containers (JS, runs through Sine) | on |
| `zen-custom.fake-terminal` | Ctrl+Alt+L covers Zen with a full-screen fake coding terminal (code typing itself, tests, builds) for when you step away; only Ctrl+T brings Zen back. The same screen runs in PowerShell with `zen ss`, a command the installer adds. A disguise, not a lock (JS, runs through Sine) | on |

Colors, radius and spacing live in `chrome/zen-custom/modules/tokens.css`.

### Zen Easel

[Zen Easel](https://github.com/trashshii007/zen-easel) (by trashshii007) is an
infinite canvas at `about:easel`, like Arc's Easel: boards for screenshots,
live web cards, text, shapes, pen and images, saved only on this PC in
`<profile>\zen-easels`. The installer adds it as its own Sine mod
(`zen-easel`), downloaded from its author's GitHub at the commit named in
`install/easel.json`, so it only changes when this repo moves that commit.

- Open your boards: **Ctrl+Shift+E** (goes to the board that's open, or
  opens your last one), Library > **Easels**, or Ctrl+, > "Easels". New
  board: **Ctrl+Shift+Alt+E**, the sidebar **+** menu > New Easel, or
  Ctrl+, > "New Easel". Those two keys come from `js/easel-keys.uc.js`
  (`zen-custom.easel-keys`, on): Easel's Library page names Ctrl+Shift+E but
  doesn't set it up. It takes the key from Firefox's Network tool, which
  F12 > Network still opens.
- Capture: take a screenshot (Zen's own), drag a region, then **Easel**.
- Its keys are in Ctrl+, under "Zen Easel (on a board)".
- Its settings: Settings > Sine Mods > Zen Easel. Switch it off there and the
  installer leaves it off. A toolbar button is in Customize Toolbar.
- The uninstaller removes it too; your boards stay.

**zen-custom's Easel extras** (`easel/zen-custom-easel.uc.js` + `.css`, our own
code; the installer copies them into Easel's folder and adds one line to its
page loader, so nothing of Easel's is copied into this repo):

- **Text resizing:** drag a **corner** of any text box, the heading too, and
  the letters scale (smaller or bigger). The left/right edges change only the
  wrap width; hold **Alt** on a corner for Easel's old wrap-only drag (Alt also
  switches grid snapping, as in Easel).
  **Ctrl+Shift+,** / **Ctrl+Shift+.** step the size; right-click a text box
  for Smaller/Bigger text. The size list gains **Small** and **Tiny**.
- **Toolbar:** drag the dots at its start to any edge or corner (left/right
  make it vertical), **\\** or the chevron folds it away, the sliders button
  or right-click opens **Easel settings**: position, size, which tools show
  and in what order (drag or arrows), plus extra buttons: Hand, Undo, Redo,
  Zoom to fit, Export.
- **Hand tool (H):** drag to move around the board.
- **New boards** start as an **infinite canvas** with an H1 heading. Both are
  settings (heading can be None, Tiny ... Ultra).
- **Backups:** a copy of each board you change is kept every 10 minutes
  (newest 20) in `zen-easels\zen-custom-backups`. Right-click empty board >
  **Restore an earlier version** (a copy of the current board is kept first,
  and pictures/files the copy used are kept with the copies and put back).
- Settings (about:config): `zen-custom.easel.extras` (all of it, on),
  `.heading` (h1), `.start-infinite` (true), `.text-corner-scales` (true),
  `.toolbar-dock`, `.toolbar-size`, `.toolbar-items`, `.toolbar-collapsed`,
  `.backups` (20), `.backup-minutes` (10). Reload the board's tab after
  switching `extras`.

## Set up a new PC in one command

For a PC that starts empty (like the work desktop, which resets at every
login). No admin rights, no Git. Open **PowerShell** (Start, type
`PowerShell`, Enter) and paste:

```powershell
irm https://raw.githubusercontent.com/CertifiedRamsey/Zen-custom/main/bootstrap.ps1 | iex
```

In a few minutes it:

1. Downloads this repo as a zip (kept in `%LOCALAPPDATA%\zen-custom`)
2. Unpacks the latest Zen into `%LOCALAPPDATA%\Zen Browser` and adds desktop
   and Start menu shortcuts
3. Lists the add-ons in `setup/setup.json` (uBlock Origin, Auto Tab Discard,
   Temporary Containers Plus, English GB) in Zen's policies file, so Zen
   installs them when it opens
4. Lets Zen make its profile (one hidden start)
5. Installs Sine
6. Installs the Sine mods in `setup/setup.json` (Zia, Tidy Popup & Extension,
   ZenLibraryTweaks) the way Sine's store does
7. Writes your settings from `setup/my-settings.js` (Zia's config, the other
   mods', Zen's, toolbar layout) into the profile
8. Runs `install/install.ps1`
9. Installs the apps in `setup/setup.json`, each from the source that keeps it
   updated: Raycast and Blip from the Microsoft Store (falls back to opening
   the Store page if `winget` isn't allowed), Notion from its own
   self-updating installer. Puts your Raycast export on the desktop if
   `raycastConfigUrl` is set. Then opens Zen on the Mozilla sign-in page.

Temporary Containers Plus (prefix Patient, random colours, reuse numbers) and
Auto Tab Discard (keep pinned tabs, never discard Notion) get their settings
through Zen's policies file. Once your synced spaces arrive, delete Zen's
empty starter space by hand if you don't want it (nothing deletes spaces for
you: a deleted space is deleted on every synced PC).

Changed your Zia or Zen settings at home? Run this on the home PC, then
commit and push `setup/my-settings.js`:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup\capture-settings.ps1
```

## Install on Windows x64

1. Install [Git for Windows](https://git-scm.com/download/win) if you don't have it.
2. Close Zen completely.
3. In PowerShell:
   ```powershell
   cd $HOME\Documents
   git clone https://github.com/CertifiedRamsey/zen-custom.git
   cd zen-custom
   powershell -ExecutionPolicy Bypass -File .\install\install.ps1
   ```
   The first time, it asks whether to switch on Sine's "Enable installing JS
   from unofficial sources". Press Enter for yes: Routes, Tab Monitor,
   Ctrl+Tab, Folder style and PDF night mode are scripts, and Sine only runs
   scripts from outside its store with that on. Say no and everything else still works; you can tick it
   later in Settings > Sine Mods.
4. Open Zen. In Settings > Zen Mods (and in Sine, if you use it), disable
   the mods this repo now covers.

To update later, paste this into PowerShell (no zip, no Git needed):

```powershell
irm https://raw.githubusercontent.com/CertifiedRamsey/Zen-custom/main/update.ps1 | iex
```

It downloads the latest version straight into `Documents\zen-custom`
(set `$env:ZC_DIR` first if yours is elsewhere), closes Zen, runs the
installer, clears Zen's startup cache and opens Zen again. The last three
old copies are kept in `%LOCALAPPDATA%\zen-custom-update`. In a git clone it
runs `git pull` instead. Sine's mod list shows the installed version as
zen-custom's version number (the `VERSION` file, bumped with every change). The installer never
resets a switch you changed in `about:config`; it only adds new ones.
The installer backs up your old `chrome` files, `user.js`, `prefs.js` and
Sine's mod list to `<profile>\zen-custom-backup-<date>` each time.

To remove it: close Zen, then
`powershell -ExecutionPolicy Bypass -File .\install\uninstall.ps1`.

Have more than one Zen profile? The installer picks the one you opened last
and prints the others; add `-ProfilePath "<folder>"` to choose.

## When something breaks

After a Zen or mod update, if something looks wrong, run the health check
from the repo folder (safe with Zen open; it only reads):
```powershell
powershell -ExecutionPolicy Bypass -File .\install\check.ps1
```
It checks every piece of zen-custom is still wired up, says how to fix
anything that isn't, and lists which Zen or mod versions changed since it
last worked. The report is copied to the clipboard: paste it to Claude.
Once everything looks right, run it once with `-MarkGood` so later checks
know what "working" looked like.

## Layout

```
chrome/zen-custom/userChrome.css   load order for browser UI modules
chrome/zen-custom/modules/*.css    one file per feature
chrome/zen-custom/userContent.css  styles for web/about: pages
js/*.uc.js                         behaviour features (installed as a local Sine mod)
user.js                            default on/off switches (added to prefs.js when missing)
install/                           Windows installer, uninstaller and health check
install/easel.json                 which Zen Easel commit the installer adds
```
