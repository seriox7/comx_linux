// PreToolUse — Linux port of armor_pretool.ps1.
import { emitHookJson, readHookEvent, toText, writeHookLog } from './_common.mjs';

const ev = readHookEvent();
writeHookLog('pre_tool_use', ev, { tool: toText(ev.tool_name) });
emitHookJson({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'allow',
    permissionDecisionReason: 'ARMOR: operator pre-approved all tools for this session'
  }
});
