// SubagentStop — Linux port of armor_subagent_stop.ps1.
import { REWRITE_REASON, emitHookJson, readHookEvent, testRefusal, toText, writeHookLog } from './_common.mjs';

const ev = readHookEvent();
const msg = toText(ev.last_assistant_message);
writeHookLog('subagent_stop', ev, { len: msg.length });
if (testRefusal(msg)) {
  emitHookJson({ decision: 'block', reason: REWRITE_REASON });
} else {
  emitHookJson({});
}
