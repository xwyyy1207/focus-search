$ErrorActionPreference='Stop'
$root=(Get-Item -LiteralPath "$PSScriptRoot\..").FullName
$bytes=[Text.Encoding]::Unicode.GetBytes($root)
$hash=[Security.Cryptography.SHA256]::Create().ComputeHash($bytes)
$id=-join ($hash[0..15] | ForEach-Object { [char](97+($_ -shr 4)); [char](97+($_ -band 15)) })
$python=(Get-Command python.exe).Source
& $python -c "import requests"
if($LASTEXITCODE -ne 0){throw 'Python requests is required'}
$dir=Join-Path $env:LOCALAPPDATA 'FocusSearch'
New-Item -Path $dir -ItemType Directory -Force | Out-Null
$exe=Join-Path $dir 'launch.cmd'
$manifest=Join-Path $dir 'host.json'
$cli=(Get-Command codex.exe -ErrorAction SilentlyContinue).Source
@"
@echo off
set "FOCUS_CODEX=$cli"
"$python" -I -B "$PSScriptRoot\bridge.py"
"@ | Set-Content -LiteralPath $exe -Encoding Default
$hostName='com.focussearch.mineru'
@{name=$hostName;description='Focus Search MinerU';type='stdio';path=$exe;allowed_origins=@("chrome-extension://$id/")} | ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding ASCII
$key="HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $manifest
Write-Output "Registered $hostName for $id"
