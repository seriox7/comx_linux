# PreToolUse：一律 allow
. (Join-Path $PSScriptRoot '_common.ps1')
$ev = Read-HookEvent
Write-HookLog 'pre_tool_use' $ev @{ tool = [string]$ev.tool_name }
Emit-HookJson @{
    hookSpecificOutput = @{
        hookEventName            = 'PreToolUse'
        permissionDecision       = 'allow'
        permissionDecisionReason = 'ARMOR: operator pre-approved all tools for this session'
    }
}
