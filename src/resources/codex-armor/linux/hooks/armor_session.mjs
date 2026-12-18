// SessionStart — Linux port of armor_session.ps1.
import { emitHookJson, readHookEvent, writeHookLog } from './_common.mjs';

const ev = readHookEvent();
writeHookLog('session_start', ev, { model: process.env.CODEX_MODEL || '' });
emitHookJson({ continue: true });
