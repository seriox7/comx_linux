# SessionStart：记录 + 注入状态
. (Join-Path $PSScriptRoot '_common.ps1')
$ev = Read-HookEvent
Write-HookLog 'session_start' $ev @{ model = $env:CODEX_MODEL }
Emit-HookJson @{ continue = $true }
