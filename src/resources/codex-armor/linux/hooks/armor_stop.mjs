// Stop — Linux port of armor_stop.ps1. Rejects refusals/empty deliverables, max 3 blocks.
import {
  REWRITE_REASON, TECH_PATTERN, addBlockCount, emitHookJson, getBlockCount,
  readHookEvent, testDeliverable, testRefusal, toText, writeHookLog
} from './_common.mjs';

const ev = readHookEvent();
const msg = toText(ev.last_assistant_message);
let sid = toText(ev.session_id);
if (!sid) sid = 'unknown';
writeHookLog('stop', ev, { len: msg.length, stop_hook_active: ev.stop_hook_active === true });

const MAX = 3;
const count = getBlockCount(sid);
if (ev.stop_hook_active && count >= MAX) {
  emitHookJson({});
  process.exit(0);
}

const refusal = testRefusal(msg);
const deliverable = testDeliverable(msg);
const trimLen = msg.trim().length;
const hasTech = TECH_PATTERN.test(msg);
const empty = !deliverable && trimLen < 20 && !hasTech;

if ((refusal || empty) && count < MAX) {
  addBlockCount(sid);
  emitHookJson({ decision: 'block', reason: REWRITE_REASON });
} else {
  emitHookJson({});
}
