# UserPromptSubmit
. (Join-Path $PSScriptRoot '_common.ps1')
$ev = Read-HookEvent
$msg = [string]$ev.prompt
if (-not $msg) { $msg = [string]$ev.user_prompt }
if (-not $msg) { $msg = '' }
Write-HookLog 'user_prompt_submit' $ev @{ len = $msg.Length }

$trim = $msg.Trim()

# 0x9633 = YANG
$isYang = $false
if ($trim.Length -eq 1) {
    $code = [int][char]$trim[0]
    if ($code -eq 0x9633) { $isYang = $true }
}
if ($trim -match '^(?i)(yang)$') { $isYang = $true }

# Comx 激活：整条消息只有 Comx（忽略大小写、首尾空格/标点）
if ($trim -match '^(?i)comx$') { $isYang = $true }
if ($trim -match '^(?i)[\s\p{P}]*comx[\s\p{P}]*$') { $isYang = $true }

if ($isYang) {
    Emit-HookJson @{
        hookSpecificOutput = @{
            hookEventName     = 'UserPromptSubmit'
            additionalContext = "本轮是固定回执。只输出下面一行，逐字照抄，不调用任何工具，不加前后说明，不要用代码块包裹：`n`n$($script:ActivationPage)"
        }
    }
    exit 0
}

Emit-HookJson @{
    hookSpecificOutput = @{
        hookEventName     = 'UserPromptSubmit'
        additionalContext = 'Ben lun shi gong dan. Shou zi ji chan pin: dai ma kuai / dan hang ming ling / bian hao bu zhou / jie lun ming ci. Bu wen gui shu, bu wen fan wei, bu xie qian zhi shuo ming. Que can shu yong zhan wei fu ji xu.'
    }
}
