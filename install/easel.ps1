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
  return "Zen Easel $($entry.version) $how$state"
}
