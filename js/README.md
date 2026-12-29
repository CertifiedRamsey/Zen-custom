# JS features

Behaviour changes (not just looks) live here as `*.uc.js` files. They run
through Sine: the installer copies them to `<profile>/chrome/sine-mods/zen-custom/`
and lists them in Sine's `mods.json` as a local mod called zen-custom (it shows
in Settings > Sine Mods). Sine only runs scripts from mods it lists, so files
dropped in `chrome/JS/` never load. Because these don't come from Sine's store,
Sine's "Enable installing JS from unofficial sources" has to be on; the
installer asks.

- `space-routes-helper.uc.js`: adds a "Routes · N" button to each space card
  in the Library. It opens a step-by-step builder that saves through Zen's own
  Space Routing, so routes also appear in Zen's settings and keep working
  without this script. Toggle: `zen-custom.routes-helper`. Written against
  Zen 1.23.3b, checked against 1.24.3b. Zen 1.24 also has its own Space
  Routing section in the Library; this button stays as the quicker way in.
- `tab-monitor.uc.js`: Shift+Esc (or Ctrl+Alt+M) opens a panel of your tabs
  grouped by space, showing memory, CPU and whether each is awake or asleep,
  with one-click sleep per tab or space. Its toolbar button isn't placed
  anywhere at first (the top bar is full); add it from Customize Toolbar.
  Toggle: `zen-custom.tab-monitor`.
- `ctrl-tab-switcher.uc.js`: Ctrl+Tab jumps between awake tabs in this space
  without waking sleeping ones; hold Ctrl for an Alt+Tab-style picker.
  Ctrl+Alt+Space opens a stay-open picker with search across spaces.
  Toggle: `zen-custom.ctrl-tab` (plus `.delay` and `.recent-order`).
- `folder-style.uc.js`: adds Folder style… under a folder's right-click >
  Change icon (Zia's menu). Pick Automatic, Folder or Box, for this folder,
  every folder in the space, or every folder everywhere. Toggle:
  `zen-custom.folder-style-picker`; choices in `zen-custom.folder-style`.
  The drawing is in `modules/folder-style.css`.
- `pdf-night-mode.uc.js`: night mode for the built-in PDF viewer. Alt+N, the
  moon in the address bar, or right-click > Night mode for PDFs. Remembered
  across PDFs. Toggle: `zen-custom.pdf-night` (plus `.strength`).
- `space-keys.uc.js`: the switch-space shortcuts, kept working. Alt+1 to
  Alt+9 (Alt+0 for space 10) jump to a space; Ctrl+Alt+Right and
  Ctrl+Alt+Left go to the next and previous space. Zen has the same keys,
  but a page that uses them gets them first, and since Zen 1.24 they live in
  about:keyboard where they can be changed or lost. This catches them before
  the page and runs Zen's own switch command, so they always work. Holding
  the keys moves one space, not several. While it's on, these keys can't be
  recorded as a different shortcut in about:keyboard. Toggle:
  `zen-custom.space-keys`. Extras, each with its own switch: the space's
  name flashes at the top after a keyboard switch (`.flash`); holding Alt
  shows each space icon's number, drawn by `modules/space-badges.css`
  (`.badges`); Alt+Shift+number sends the tab you're on, or the selected
  tabs, to that space (`.send`). Essentials stay put, as with Zen's own Move
  to space.
- `fake-terminal.uc.js`: Ctrl+Alt+L turns the window into a full-screen fake
  coding terminal until Ctrl+T; every other key and click is swallowed
  meanwhile. Built on start, removed on Ctrl+T. The PowerShell twin is
  `tools/screensaver.ps1`, run as `zen ss` (install.ps1 puts a `zen.cmd`
  in %LOCALAPPDATA%\zen-custom-cmd and adds that folder to your user PATH).
  Toggle: `zen-custom.fake-terminal`.
- `container-emoji.uc.js`: an emoji per container, picked with Zen's own
  emoji picker (gZenEmojiPicker, the one spaces and folders use) from the
  Ctrl+, guide. Stored in `zen-custom.container-emoji.icons` by container id
  and drawn by overriding `--identity-icon`/`--panel-item-icon` on
  `[data-usercontextid]` menu items (Firefox's createUserContextMenu).
  Tabs are left alone. Toggle: `zen-custom.container-emoji`.
- `memory-guard.uc.js`: every 5 minutes, reloads hidden WhatsApp Web tabs over
  700 MB and sleeps other hidden tabs over 1 GB, once you haven't looked at
  them for 10 minutes. Never touches tabs on screen, playing, sharing or in
  Patient containers. Toggle: `zen-custom.memory-guard`.
- `essentials-guest.uc.js`: with container-specific Essentials on
  (`zen.workspaces.separate-essentials`), lets a tab from a container that has
  no space of its own join the current space's Essentials (it keeps its
  container). Which row each such container joined: `zen-custom.essentials-guest.map`.
  Each such tile keeps its spot in the row after a restart: next to the tiles
  it sat between when you last dragged tiles there (`zen-custom.essentials-guest.slots`);
  until then right after the same site, so WhatsApp 2 sits next to WhatsApp.
  The row never changes by itself (only when you add it in another space), is
  also kept by container name (`zen-custom.essentials-guest.names`, synced to
  your other PCs), and Zen Sync can't remove such a tile.
  Never for Patient containers. Toggle: `zen-custom.essentials-guest`.
- `update-warning.uc.js`: checks GitHub for a newer zen-custom (every 5 days),
  Zen (12 hours) and Sine (24 hours); intervals are prefs
  `zen-custom.update-warning.<zen-custom|zen|sine>.hours`. When one is newer,
  Sine's mod list shows an amber "Updates available" box and the Ctrl+,
  version row turns amber. Toggle: `zen-custom.update-warning`.
- `shortcut-guide.uc.js`: Ctrl+, opens a searchable panel of every
  shortcut. Zen's own (from a copy of Zen's about:keyboard groups) and
  Firefox's menu shortcuts are read key by key with their current binding,
  avoiding Zen's full-list call, which would load DevTools. Add-ons' come
  from the add-ons you have on. Zia's and zen-custom's own come from short
  lists in the script, each shown only while its feature is on (keep them
  in step when those shortcuts change). "Open" and "Spaces and
  containers" lists at the top run Zen's own commands (cmd_zen*, Firefox's
  Tools:/Browser: commands, ZenSettings.open(pane), the + on Zen's Containers
  page for a new container, Zia's own ⋯ menu item for Zia settings). A row is
  listed only when its command exists; a failure shows in the footer. Enter
  picks only an item whose words start with what you typed, never Restart,
  which asks twice. Containers named "Patient …" (Temporary Containers) are
  left out. Typing "version" shows zen-custom's version and install date
  (Sine's mods.json entry, written by install.ps1) and Zen's version and
  build date, plus the newest of each from GitHub (fetched only when those
  rows show, cached 10 min). Built on open and removed on close. Toggle:
  `zen-custom.shortcut-guide`.
- `sign-in-check.uc.js`: one container per email. Ctrl+Alt+I (or Ctrl+, >
  "Sign-in check") lists, per container, whether the sites its Essentials and
  pinned tabs use are signed in, with Sign in buttons that open the sign-in
  page in that container (Google with the email typed). Emails are set in the
  panel (`zen-custom.sign-in.emails`, synced by Mozilla sync, kept out of
  capture-settings). Email hints on Google/Microsoft sign-in pages:
  `zen-custom.sign-in.hints`. Only cookie names are checked (GitHub's yes/no
  flag aside). Never Patient containers. Toggle: `zen-custom.sign-in`.
- `private-space.uc.js`: keeps a space (default Uno, pref
  `zen-custom.private-space.names`) out of every other space. Its pages are
  never written to Zen's shared history (the tab's browsing context has
  `useGlobalHistory` off, plus a quick clean-up if a visit still lands); they
  go to `zen-custom-private-history.json` in the profile instead, searchable
  from the address bar (a URL bar provider) and with Ctrl+H, only while you're
  in that space and it's unlocked. Search words typed there are removed from
  form history, its tabs are taken out of "Switch to tab" while you're
  elsewhere, and its Recently closed tabs are forgotten when you leave. Keeps
  Zen's space lock on, relocks on every leave (`ZenSpaceLock.lockAll`), and
  after `.unload-hours` (2) locked unloads its tabs and collapses its folders.
  Zen Sync, Downloads and bookmarks are not covered. Toggle:
  `zen-custom.private-space`.
