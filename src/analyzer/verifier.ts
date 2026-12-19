import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { saveJson } from './logger.js';
import { renderCandidate } from './candidate.js';
import { compareReports, type Report } from './report-check.js';
import type { Task } from './task-generator.js';

const exec = promisify(execFile);
export interface Context {
  root: string;
  dir: string;
  runId: string;
  task: Task;
  baseline: Report;
}
const tests = ['shipping', 'order', 'discount'];
export function prepareWorkspace(root: string, cwd: string, candidate: string) {
  for (const folder of ['src/sample', 'tests/sample', 'tests/candidates'])
    mkdirSync(join(cwd, folder), { recursive: true });
  for (const file of [
    'tsconfig.json',
    'package.json',
    'vitest.config.ts',
    'stryker.config.json',
    ...tests.flatMap((name) => [`src/sample/${name}.ts`, `tests/sample/${name}.test.ts`]),
  ])
    copyFileSync(join(root, file), join(cwd, file));
  const config = JSON.parse(readFileSync(join(cwd, 'stryker.config.json'), 'utf8'));
  // Stryker creates a sandbox below cwd. Module lookup can follow the parent junction.
  saveJson(cwd, 'stryker.config.json', {
    ...config,
    symlinkNodeModules: false,
    reporters: ['clear-text', 'json'],
    jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  });
  writeFileSync(join(cwd, 'tests/candidates/candidate.test.ts'), candidate, 'utf8');
  symlinkSync(
    join(root, 'node_modules'),
    join(cwd, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
}

export function validateVitest(data: {
  success: boolean;
  numTotalTests: number;
  numPassedTests: number;
  testResults: { name: string; assertionResults: { status: string }[] }[];
}) {
  const files = data.testResults;
  for (const path of ['candidates/candidate', ...tests.map((n) => 'sample/' + n)]) {
    const file = files.find((f) => f.name.replaceAll('\\', '/').endsWith('tests/' + path + '.test.ts'));
    if (!file?.assertionResults.length || file.assertionResults.some((t) => t.status !== 'passed'))
      throw new Error('Vitest did not run and pass ' + path);
  }
  if (!data.success || data.numTotalTests !== data.numPassedTests)
    throw new Error('Vitest suite incomplete');
  return data.numPassedTests;
}

export async function runVerification(ctx: Context, answer: string) {
  const { root, dir, task, baseline } = ctx;
  if (!ctx.runId || !root || !dir || !task) throw new Error('Missing run context');
  const candidate = renderCandidate(task, answer);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'candidate.test.ts'), candidate);
  const workspace = mkdtempSync(join(tmpdir(), 'mutationwatch-'));
  const log = (msg: string) => appendFileSync(join(dir, 'verification.log'), msg + '\n');
  // Invoke this project's pinned Node entry points. No shell or model-controlled commands.
  async function run(stage: string, binary: string, ...args: string[]) {
    console.log('[Verification] ' + stage);
    log(new Date().toISOString() + ' ' + stage);
    try {
      const { stdout, stderr } = await exec(
        process.execPath,
        [join(root, 'node_modules', binary), ...args],
        {
          cwd: workspace,
          windowsHide: true,
          timeout: stage === 'Stryker' ? 600000 : 120000,
          maxBuffer: 16 * 1024 * 1024,
          env: { ...process.env, CI: 'true', NO_COLOR: '1' },
        },
      );
      log(stdout + '\n' + stderr);
    } catch (e) {
      const failure = e as Error & { stdout?: string; stderr?: string; code?: string };
      const msg = [failure.stdout, failure.stderr].filter(Boolean).join('\n') || failure.message;
      log(msg);
      throw new Error(
        stage + ' failed (' + (failure.code ?? 'timeout or signal') + '): ' + msg.slice(-900),
      );
    }
  }
  try {
    prepareWorkspace(root, workspace, candidate);
    await run('TypeScript', 'typescript/bin/tsc', '--noEmit');
    const vitest = join(dir, 'vitest.json');
    rmSync(vitest, { force: true });
    await run('Vitest', 'vitest/vitest.mjs', 'run', '--reporter=json', '--outputFile=' + vitest);
    const passed = validateVitest(JSON.parse(readFileSync(vitest, 'utf8')));
    const report = join(workspace, 'reports/mutation/mutation.json');
    if (existsSync(report)) throw new Error('Unexpected pre-existing mutation report');
    await run('Stryker', '@stryker-mutator/core/bin/stryker.js', 'run');
    if (!existsSync(report)) throw new Error('Stryker exited without a new mutation report');
    const reportPath = join(dir, 'mutation-after.json');
    copyFileSync(report, reportPath);
    const after: Report = JSON.parse(readFileSync(reportPath, 'utf8'));
    const comparison = compareReports(baseline, after, task);
    saveJson(dir, 'comparison.json', comparison);
    const result = {
      ...comparison,
      taskId: task.taskId,
      mutationId: task.mutationId,
      sourceFile: task.sourceFile,
      testsPassed: passed,
      reportPath,
    };
    saveJson(dir, 'verification.json', result);
    return result;
  } catch (error) {
    saveJson(dir, 'verification.json', { status: 'FAILED', taskId: task.taskId, error: String(error) });
    throw error;
  } finally {
    // Remove only the fresh temp project, never follow the node_modules link.
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
  }
}
