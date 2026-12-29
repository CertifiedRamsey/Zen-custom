# Easel extras test bench

Runs Zen Easel's real page (about:easel) in headless Chromium with small stand-ins
for Firefox's privileged APIs (shim/shims.js), so `easel/zen-custom-easel.uc.js` can
be tested without Zen. Easel's own code is not in this repo; get it first.

```bash
git clone https://github.com/trashshii007/zen-easel /tmp/easel-upstream
git -C /tmp/easel-upstream checkout "$(jq -r .commit install/easel.json)"
# an installed copy: Easel + our extras, as install/easel.ps1 does it
pwsh -c '. ([scriptblock]::Create((Get-Content -Raw install/easel.ps1))); $m=[pscustomobject]@{}; md /tmp/sm,/tmp/w -Force | Out-Null; Install-ZenEasel -SineMods /tmp/sm -Mods $m -Work /tmp/w -PinFile install/easel.json'
cd tests/easel
EASEL=/tmp/sm/zen-easel PORT=8765 node server.js &      # Easel + extras
EASEL=/tmp/easel-upstream PORT=8767 node server.js &     # plain Easel (for t-old.js)
node t-all.js && node t-old.js
```

Needs Node and Playwright with Chromium. Gecko-only parts (live web cards,
capture, clipboard, file pickers) are not exercised.
