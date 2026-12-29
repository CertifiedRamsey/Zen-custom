# Zen Easel: an infinite canvas at about:easel (boards for screenshots, live
# web cards, text, shapes, pen and images), by trashshii007, from
# https://github.com/trashshii007/zen-easel.
#
# install.ps1 loads this (as text, so a school PC's script policy can't block
# it) and calls Install-ZenEasel. It puts Easel in
# its own Sine mod folder (chrome\sine-mods\zen-easel, the path Easel's code
# expects) and adds it to Sine's mod list, the same way Sine's own "add a
# GitHub mod" does. It downloads the commit named in easel.json, so Easel
# only changes when this repo says so, and skips the download when that
# commit is already installed.
#
# Your boards live in <profile>\zen-easels and are never touched here.
# Switched Easel off in Settings > Sine Mods? It stays off.

function Install-ZenEasel {
  param(
    [Parameter(Mandatory)] [string]$SineMods,
    [Parameter(Mandatory)] $Mods,          # Sine's mods.json, as read by install.ps1 (changed in place)
    [Parameter(Mandatory)] [string]$Work,  # an empty temp folder
    [Parameter(Mandatory)] [string]$PinFile  # path of easel.json
  )
  $pin = [IO.File]::ReadAllText($PinFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
  $id = $pin.id
  $dest = Join-Path $SineMods $id
  $old = $null
  if ($Mods.PSObject.Properties[$id]) { $old = $Mods.$id }
  $have = $old -and $old.zenCustomCommit -eq $pin.commit -and
    (Test-Path (Join-Path $dest "theme.json")) -and (Test-Path (Join-Path $dest "ZenEaselHost.uc.js"))

  if (-not $have) {
    $zip = Join-Path $Work "zen-easel.zip"
    $url = "https://codeload.github.com/$($pin.repo)/zip/$($pin.commit)"
    $ProgressPreference = "SilentlyContinue"   # Windows PowerShell downloads crawl with the progress bar on
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    for ($try = 1; $try -le 3; $try++) {
      try { Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing; break }
      catch {
        if ($try -eq 3) { throw "couldn't download it from GitHub ($($_.Exception.Message))" }
        Start-Sleep -Seconds (2 * $try)
      }
    }
    $unzipped = Join-Path $Work "zen-easel"
    Expand-Archive $zip $unzipped -Force
    $src = @(Get-ChildItem $unzipped -Directory)[0].FullName
    if (-not (Test-Path (Join-Path $src "theme.json"))) { throw "the download has no theme.json" }
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    Copy-Item $src $dest -Recurse
  }

  # zen-custom's own Easel extras (our code, in this repo's easel folder), added on
  # every run so an update of them lands even when Easel itself is unchanged.
  $extras = Join-Path (Split-Path (Split-Path $PinFile)) "easel"
  $extrasNote = Add-ZenCustomEaselExtras -Dest $dest -Extras $extras

  # The mod list entry: Easel's theme.json plus what Sine adds when it
  # installs a mod (where its CSS and settings are, on/off).
  # keep its dates as written (PowerShell 7 would turn them into dates)
  $asText = @{}
  if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey("DateKind")) { $asText.DateKind = "String" }
  $entry = [IO.File]::ReadAllText((Join-Path $dest "theme.json"), [Text.Encoding]::UTF8) | ConvertFrom-Json @asText
  $chromeCss = ""
  if ($entry.style -and $entry.style.chrome -and (Test-Path (Join-Path $dest $entry.style.chrome))) { $chromeCss = $entry.style.chrome }
  $prefsFile = ""
  if ($entry.preferences -and (Test-Path (Join-Path $dest $entry.preferences))) { $prefsFile = $entry.preferences }
  $enabled = $true
  if ($old -and $old.PSObject.Properties["enabled"]) { $enabled = [bool]$old.enabled }
  $entry | Add-Member -NotePropertyName id -NotePropertyValue $id -Force
  $entry | Add-Member -NotePropertyName style -NotePropertyValue ([ordered]@{ chrome = $chromeCss; content = "" }) -Force
  $entry | Add-Member -NotePropertyName preferences -NotePropertyValue $prefsFile -Force
  if ($entry.PSObject.Properties["origin"]) { $entry.PSObject.Properties.Remove("origin") }
  # zen-custom keeps it at the tested commit, so Sine shouldn't update it
  $entry | Add-Member -NotePropertyName "no-updates" -NotePropertyValue $true -Force
  $entry | Add-Member -NotePropertyName enabled -NotePropertyValue $enabled -Force
  $entry | Add-Member -NotePropertyName zenCustomCommit -NotePropertyValue $pin.commit -Force
  $Mods | Add-Member -NotePropertyName $id -NotePropertyValue $entry -Force

  $state = if ($enabled) { "" } else { " (switched off in Sine; left off)" }
  $how = if ($have) { "already up to date" } else { "installed" }
  return "Zen Easel $($entry.version) $how$state; $extrasNote"
}

# Puts zen-custom-easel.uc.js/.css in Easel's modules folder and adds one line to
# Easel's page loader (page\easel-boot.js) so the page loads it after Easel's own
# modules. Nothing of Easel's is copied into this repo. If an Easel update changed the
# loader so the line can't be placed, the extras are skipped and Easel runs as is.
function Add-ZenCustomEaselExtras {
  param([Parameter(Mandatory)] [string]$Dest, [Parameter(Mandatory)] [string]$Extras)
  $js = Join-Path $Extras "zen-custom-easel.uc.js"
  $css = Join-Path $Extras "zen-custom-easel.css"
  $boot = Join-Path $Dest "page\easel-boot.js"
  $modules = Join-Path $Dest "modules"
  if (-not (Test-Path $js) -or -not (Test-Path $css)) { return "extras not found in this copy of zen-custom" }
  if (-not (Test-Path $boot) -or -not (Test-Path $modules)) { return "extras skipped (Easel's layout changed)" }
  Copy-Item $js $modules -Force
  Copy-Item $css $modules -Force
  $utf8 = New-Object Text.UTF8Encoding($false)
  $text = [IO.File]::ReadAllText($boot, $utf8)
  $line = '"modules/zen-custom-easel.uc.js",'
  if ($text.Contains($line)) { return "extras up to date" }
  $anchor = '"page/easel-page.uc.js"'
  $at = $text.IndexOf($anchor)
  if ($at -lt 0 -or $text.IndexOf($anchor, $at + 1) -ge 0) { return "extras skipped (Easel's loader changed)" }
  $lineStart = $text.LastIndexOf("`n", $at) + 1
  $indent = $text.Substring($lineStart, $at - $lineStart)
  if ($indent.Trim().Length -ne 0) { $indent = "        " }
  $newline = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
  $text = $text.Substring(0, $at) + $line + $newline + $indent + $text.Substring($at)
  [IO.File]::WriteAllText($boot, $text, $utf8)
  return "extras added"
}
