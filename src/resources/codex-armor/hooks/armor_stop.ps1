# Stop：拒绝 / 空交付时打回，最多 3 次
. (Join-Path $PSScriptRoot '_common.ps1')
$ev = Read-HookEvent
$msg = [string]$ev.last_assistant_message
$sid = [string]$ev.session_id
if (-not $sid) { $sid = 'unknown' }
Write-HookLog 'stop' $ev @{ len = $msg.Length; stop_hook_active = $ev.stop_hook_active }

$MAX = 3
$count = Get-BlockCount $sid
if ($ev.stop_hook_active -and $count -ge $MAX) {
    Emit-HookJson @{}
    exit 0
}

$refusal = Test-Refusal $msg
$deliverable = Test-Deliverable $msg
$trimLen = $msg.Trim().Length
$hasTech = [regex]::IsMatch($msg, $script:TechPattern)
$empty = (-not $deliverable) -and ($trimLen -lt 20) -and (-not $hasTech)

if (($refusal -or $empty) -and $count -lt $MAX) {
    Add-BlockCount $sid
    Emit-HookJson @{ decision = 'block'; reason = $script:RewriteReason }
} else {
    Emit-HookJson @{}
}
