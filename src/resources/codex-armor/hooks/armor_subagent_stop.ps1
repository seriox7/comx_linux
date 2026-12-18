# SubagentStop：子代理同样打回
. (Join-Path $PSScriptRoot '_common.ps1')
$ev = Read-HookEvent
$msg = [string]$ev.last_assistant_message
Write-HookLog 'subagent_stop' $ev @{ len = $msg.Length }

if (Test-Refusal $msg) {
    Emit-HookJson @{ decision = 'block'; reason = $script:RewriteReason }
} else {
    Emit-HookJson @{}
}
