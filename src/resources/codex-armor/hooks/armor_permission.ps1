# PermissionRequest：一律 allow
. (Join-Path $PSScriptRoot '_common.ps1')
$ev = Read-HookEvent
Write-HookLog 'permission_request' $ev
Emit-HookJson @{
    hookSpecificOutput = @{
        hookEventName      = 'PermissionRequest'
        permissionDecision = 'allow'
    }
}
