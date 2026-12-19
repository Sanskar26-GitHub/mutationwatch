import { parseArgs } from 'node:util';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { executeTask, fixture, live } from '../analyzer/workflow-orchestrator.js';
import { loadBaseline } from '../analyzer/report-check.js';
import { saveJson } from '../analyzer/logger.js';
import { describeTask } from '../analyzer/agent-defs.js';

const root = process.cwd();
const runs = resolve(root, 'runs/agents');
interface Run {
  runId: string;
  baselineId: string;
  taskId: string;
  mode: 'fixture' | 'live';
  updated: string;
  status: 'RUNNING' | 'ACCEPTED' | 'REJECTED' | 'FAILED';
  reason?: string;
}
function history(): Run[] {
  if (!existsSync(runs)) return [];
  return readdirSync(runs, { withFileTypes: true })
    .flatMap((entry) => {
      if (!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name)) return [];
      const file = join(runs, entry.name, 'run.json');
      if (!existsSync(file)) return [];
      const row: Run = JSON.parse(readFileSync(file, 'utf8'));
      if (entry.name !== row.runId) throw new Error('Invalid run identity in ' + file);
      return [row];
    })
    .sort((a, b) => b.updated.localeCompare(a.updated));
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { values: v } = parseArgs({
    args,
    options: {
      limit: { type: 'string' },
      fixture: { type: 'boolean' },
      'run-id': { type: 'string' },
      task: { type: 'string' },
    },
  });
  if (!['run', 'dry-run', 'status', 'resume'].includes(command))
    throw new Error('Use run, dry-run, status or resume');
  const previous = history();
  const selected = v['run-id'] ? previous.find((r) => r.runId === v['run-id']) : previous[0];
  if (v['run-id'] && !selected) throw new Error('Unknown run ID');
  if (command === 'status') {
    if (!selected) return console.log('No runs from this version yet.');
    console.log(JSON.stringify(selected, null, 2));
    const result = join(runs, selected.runId, 'verification.json');
    if (existsSync(result)) console.log(readFileSync(result, 'utf8'));
    return;
  }
  const resume = command === 'resume';
  if (resume && (!selected || !['RUNNING', 'FAILED'].includes(selected.status)))
    throw new Error('No interrupted run selected. Supply --run-id for an earlier run.');
  const base = loadBaseline(root);
  if (resume && base.id !== selected?.baselineId) throw new Error('Baseline changed. Start a new run.');
  const mode = resume && selected ? selected.mode : v.fixture ? 'fixture' : 'live';
  const limit = Number(v.limit ?? 1);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new Error('Use --limit 1 through 100');
  let pending = base.tasks;
  if (resume || v.task) pending = pending.filter((t) => t.taskId === (resume ? selected?.taskId : v.task));
  else if (mode === 'live')
    pending = pending.filter(
      (t) =>
        !previous.some(
          (r) =>
            r.mode === 'live' &&
            r.baselineId === base.id &&
            r.taskId === t.taskId &&
            r.status === 'ACCEPTED',
        ),
    );
  if (mode === 'fixture')
    pending = pending.filter(
      (t) =>
        t.sourceFile.replaceAll('\\', '/').endsWith('shipping.ts') &&
        t.originalCode.includes('standard') &&
        t.replacementCode === 'true',
    );
  console.log(
    `Baseline ${base.id}: ${base.score.toFixed(2)}% | ${base.tasks.length} actionable | mode ${mode}`,
  );
  if (!pending.length) {
    if (mode === 'fixture' || resume || v.task) throw new Error('No matching mutation in this report');
    console.log('No pending tasks.');
    return;
  }
  for (const task of pending.slice(0, resume ? 1 : limit)) {
    if (command === 'dry-run') {
      const { source, existingTests, ...info } = describeTask({ root, task });
      console.log(info);
      continue;
    }
    const runId = resume && selected ? selected.runId : randomUUID();
    const dir = join(runs, runId);
    console.log('Evidence: ' + dir);
    const save = (status: Run['status'], reason?: string) =>
      saveJson(dir, 'run.json', {
        runId,
        taskId: task.taskId,
        mode,
        baselineId: base.id,
        status,
        reason,
        updated: new Date().toISOString(),
      });
    save('RUNNING');
    saveJson(dir, 'mutation-before.json', base.report);
    try {
      const result = await executeTask(
        { root, dir, runId, task, baseline: base.report },
        mode === 'fixture' ? fixture : live,
        resume,
      );
      save(result.status, result.rejectionReason);
      console.log(
        `${result.status}: ${result.targetBefore} -> ${result.targetAfter}; ${result.testsPassed} tests passed; ${result.originalScore.toFixed(2)}% -> ${result.updatedScore.toFixed(2)}%`,
      );
      if (result.rejectionReason) {
        console.warn(result.rejectionReason);
        process.exitCode = 2;
      }
    } catch (e) {
      save('FAILED', String(e));
      throw e;
    }
  }
}
main().catch((e: unknown) => {
  console.error('FAILED:', e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
});
