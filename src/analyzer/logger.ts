import { appendFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export function saveJson(dir: string, name: string, data: unknown) {
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, name + '.' + randomUUID() + '.tmp');
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  // Retry transient Windows sharing violations without unlinking the last good checkpoint.
  const target = join(dir, name);
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(tmp, target);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 15 || !code || !['EPERM', 'EBUSY', 'EACCES'].includes(code)) throw error;
      Atomics.wait(wait, 0, 0, Math.min(1000, 25 * 2 ** attempt));
    }
  }
}
export function logExecution(dir: string, entry: object) {
  mkdirSync(dir, { recursive: true });
  appendFileSync(
    join(dir, 'execution.jsonl'),
    JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n',
  );
}
