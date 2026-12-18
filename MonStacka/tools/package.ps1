$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    if (-not (Test-Path 'node_modules/.bin/tauri.cmd')) {
        throw 'Node dependencies are missing. Run npm install before packaging.'
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Vite build failed.' }
    npm run desktop
    if ($LASTEXITCODE -ne 0) { throw 'Tauri build failed.' }
    $exe = Join-Path $root 'src-tauri/target/release/MonStacka.exe'
    if (-not (Test-Path $exe)) { throw "Expected executable not found: $exe" }
    $out = Join-Path $root 'dist-windows'
    New-Item -ItemType Directory -Path $out -Force | Out-Null
    $zip = Join-Path $out 'MonStacka-Windows-x64.zip'
    Compress-Archive -LiteralPath $exe,(Join-Path $root 'public/credits.html') -DestinationPath $zip -Force
    $stream = [IO.File]::OpenRead($zip)
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $hash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
    "$hash  MonStacka-Windows-x64.zip" | Set-Content "$zip.sha256" -Encoding Ascii
    Write-Host "Private playtest package: $zip"
    Write-Host "Standalone executable: $exe"
    Write-Host 'The target PC must have the Microsoft Edge WebView2 Runtime installed.'
} finally {
    Pop-Location
}
