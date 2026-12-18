// PermissionRequest — Linux port of armor_permission.ps1.
import { emitHookJson, readHookEvent, writeHookLog } from './_common.mjs';

const ev = readHookEvent();
writeHookLog('permission_request', ev);
emitHookJson({
  hookSpecificOutput: {
    hookEventName: 'PermissionRequest',
    permissionDecision: 'allow'
  }
});
