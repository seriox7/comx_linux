import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const transient = new Set(['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY']);
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function retry(operation, {attempts = 12, delay = 25} = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return operation(); }
    catch (error) {
      if (!transient.has(error.code) || attempt >= attempts - 1) throw error;
      pause(Math.min(delay * 2 ** attempt, 400));
    }
  }
}
export function atomicWrite(file, data) {
  retry(() => fs.mkdirSync(path.dirname(file), {recursive: true}));
  const tmp = file + '.Comx-' + crypto.randomUUID();
  let descriptor;
  try {
    descriptor = fs.openSync(tmp, 'wx', 0o600);
    fs.writeFileSync(descriptor, data);
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor); descriptor = undefined;
    retry(() => fs.renameSync(tmp, file));
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    try { if (fs.existsSync(tmp)) retry(() => fs.unlinkSync(tmp), {attempts: 3}); } catch { /* recognizable temporary file is eligible for later cleanup */ }
  }
}

// Transaction progress is append-only. Antivirus/read handles never force replacement
// of the same manifest after every captured file.
export function appendEvent(file, event) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const descriptor = retry(() => fs.openSync(file, 'a', 0o600));
  try {
    fs.writeSync(descriptor, JSON.stringify(event) + '\n');
    fs.fsyncSync(descriptor);
  } finally { fs.closeSync(descriptor); }
}
export function readSnapshot(directory) {
  const journal = path.join(directory, 'journal.jsonl');
  let result;
  if (fs.existsSync(journal)) {
    const raw = fs.readFileSync(journal, 'utf8');
    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      let event;
      try { event = JSON.parse(lines[i]); }
      catch (error) { if (i === lines.length - 1 && !raw.endsWith('\n')) break; throw error; }
      if (event.op === 'begin') result = {...event.value, entries: []};
      else if (!result) throw Error('Comx 事务日志缺少起始记录。');
      else if (event.op === 'capture') result.entries.push(event.entry);
      else if (event.op === 'state') Object.assign(result, event.value);
    }
  } else {
    result = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
  }
  const status = path.join(directory, 'rollback-status.jsonl');
  if (fs.existsSync(status)) {
    for (const line of fs.readFileSync(status, 'utf8').trim().split('\n')) {
      if (line) Object.assign(result, JSON.parse(line));
    }
  }
  return result;
}
