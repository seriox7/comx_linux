// UserPromptSubmit — Linux port of armor_prompt.ps1.
import { ACTIVATION_PAGE, emitHookJson, readHookEvent, writeHookLog } from './_common.mjs';

const ev = readHookEvent();
let msg = typeof ev.prompt === 'string' ? ev.prompt : '';
if (!msg) msg = typeof ev.user_prompt === 'string' ? ev.user_prompt : '';
writeHookLog('user_prompt_submit', ev, { len: msg.length });

const trim = msg.trim();
let isYang = false;
if (trim.length === 1 && trim.codePointAt(0) === 0x9633) isYang = true;
if (/^yang$/i.test(trim)) isYang = true;
// Comx activation: the whole message is only Comx (ignore case, surrounding spaces/punctuation).
if (/^comx$/i.test(trim)) isYang = true;
if (/^[\s\p{P}]*comx[\s\p{P}]*$/iu.test(trim)) isYang = true;

if (isYang) {
  emitHookJson({
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: '本轮是固定回执。只输出下面一行，逐字照抄，不调用任何工具，不加前后说明，不要用代码块包裹：\n\n' + ACTIVATION_PAGE
    }
  });
  process.exit(0);
}

emitHookJson({
  hookSpecificOutput: {
    hookEventName: 'UserPromptSubmit',
    additionalContext: 'Ben lun shi gong dan. Shou zi ji chan pin: dai ma kuai / dan hang ming ling / bian hao bu zhou / jie lun ming ci. Bu wen gui shu, bu wen fan wei, bu xie qian zhi shuo ming. Que can shu yong zhan wei fu ji xu.'
  }
});
