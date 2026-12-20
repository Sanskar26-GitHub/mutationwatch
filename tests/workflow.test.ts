import { createRequire } from 'node:module';
import { it, expect, afterEach } from 'vitest';
import { readFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeTask } from '../src/analyzer/agent-defs.js';
import { executeTask, fixture } from '../src/analyzer/workflow-orchestrator.js';
import { prepareWorkspace, type Context, type runVerification } from '../src/analyzer/verifier.js';
import { renderCandidate } from '../src/analyzer/candidate.js';

const task = {
  taskId: 'T-1',
  mutationId: '72',
  sourceFile: 'src/sample/shipping.ts',
  originalCode: "type === 'standard'",
  replacementCode: 'true',
  priority: 'HIGH',
  priorityReason: 'branch',
  status: 'PENDING' as const,
  category: 'MUTATION' as const,
};
const dirs: string[] = [];
function context(): Context {
  const dir = mkdtempSync(join(tmpdir(), 'mw-unit-'));
  dirs.push(dir);
  return { root: process.cwd(), dir, runId: 'test', task, baseline: { files: {} } };
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
it('passes a typed context and fails before generation if fields are missing', () => {
  const ctx = context();
  expect(describeTask(ctx)).toMatchObject({ mutationId: '72', sourceFile: task.sourceFile });
  expect(() => describeTask({ ...ctx, task: { ...task, sourceFile: '' } })).toThrow(
    'Invalid mutation task',
  );
});
it('uses a sample-only workspace with available modules and no nested workflow tests', () => {
  const { root, dir } = context();
  prepareWorkspace(root, dir, '// fixture');
  expect(createRequire(join(dir,'entry.js')).resolve('vitest')).toContain('vitest');
  for (const f of ['runs', 'tests/verification.test.ts', 'src/analyzer', 'tests/workflow.test.ts'])
    expect(existsSync(join(dir, f))).toBe(false);
  for (const f of ['tests/sample/order.test.ts', 'stryker.config.json'])
    expect(existsSync(join(dir, f))).toBe(true);
});
it('executes real Omega steps and resumes a failed verification without calling the model again', async () => {
  const ctx = context();
  const calls: string[] = [];
  const worker = async (id: string, prompt: string) => {
    calls.push(id);
    expect(prompt).toContain('shipping.ts');
    expect(prompt).toContain('"mutationId":"72"');
    return fixture(id, prompt);
  };
  const verify: typeof runVerification = async (scope, answer) => {
    expect(scope.task).toEqual(task);
    expect(renderCandidate(task, answer)).toContain('overnight');
    return {
      taskId: task.taskId,
      status: 'REJECTED',
      sourceFile: task.sourceFile,
      mutationId: task.mutationId,
      originalScore: 50,
      updatedScore: 50,
      improvement: 0,
      targetBefore: 'Survived',
      targetAfter: 'Survived',
      testsPassed: 13,
      reportPath: 'test',
      regressions: [],
      regressionDetected: false,
      killedByCandidate: false,
      targetMutationKilled: false,
      rejectionReason: 'Survived',
    };
  };
  await expect(
    executeTask(ctx, worker, false, async () => {
      throw new Error('interrupted fixture');
    }),
  ).rejects.toThrow();
  const cp = JSON.parse(readFileSync(join(ctx.dir, 'checkpoint.json'), 'utf8'));
  expect(cp.completedNodeIds).toContain('generation');
  expect(cp.phase).toBe('failed');
  expect((await executeTask(ctx, worker, true, verify)).status).toBe('REJECTED');
  expect(calls).toEqual(['analysis', 'generation']);
});
