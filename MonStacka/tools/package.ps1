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
    Write-Host "Standalone executable: $exe"
    Write-Host 'The target PC must have the Microsoft Edge WebView2 Runtime installed.'
} finally {
    Pop-Location
}
