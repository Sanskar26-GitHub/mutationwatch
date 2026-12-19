import { AgentWorkflowRunner, createOmega, type AgentWorkflowCheckpoint } from '@future-agi/omega-core';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeTask, makeWorkflow } from './agent-defs.js';
import { askTirion, provider, type Respond } from './tirion-worker.js';
import { logExecution, saveJson } from './logger.js';
import { type Context, runVerification } from './verifier.js';

export const live: Respond = async (_, prompt) => askTirion(prompt);

// Explicitly offline test input. Never used as a fallback for provider failure.
export const fixture: Respond = async (id) => {
  if (id === 'analysis')
    return 'With an unsupported shipping method the original throws; a constant true branch returns a shipping cost.';
  if (id === 'generation')
    return JSON.stringify({ cases: [{ args: [100, 'overnight'], throws: 'Unsupported shipping type' }] });
  throw new Error('Unexpected agent ' + id);
};

export async function executeTask(
  ctx: Context,
  respond: Respond,
  resume = false,
  verify: typeof runVerification = runVerification,
) {
  const { runId, dir, task } = ctx;
  const details = describeTask(ctx);
  const input = { context: JSON.stringify(details) };
  const checkpointFile = join(dir, 'checkpoint.json');
  const saved: AgentWorkflowCheckpoint | undefined =
    resume && existsSync(checkpointFile) ? JSON.parse(readFileSync(checkpointFile, 'utf8')) : undefined;
  if (saved && JSON.stringify(saved.state.input) !== JSON.stringify(input))
    throw new Error('Checkpoint input changed. Start a new run.');
  if (saved?.phase === 'finished')
    return JSON.parse(readFileSync(join(dir, 'verification.json'), 'utf8')) as Awaited<
      ReturnType<typeof runVerification>
    >;

  // Capture the test data, including in failed runs, without saving raw commands.
  const graph = makeWorkflow(ctx, verify);
  const app = createOmega({ providers: [provider(respond)], tools: graph.tools });
  const runner = new AgentWorkflowRunner({
    runtime: app.runtime,
    journal: false,
    onEvent(e) {
      if (e.kind === 'workflow.checkpointed' && e.checkpoint)
        saveJson(dir, 'checkpoint.json', e.checkpoint);
      if (e.kind === 'workflow.step.finished' && e.nodeId === 'generation' && e.step?.output)
        saveJson(dir, 'generation.json', e.step.output);
      if (e.kind === 'workflow.step.started') console.log('[Omega] ' + e.nodeId);
      logExecution(dir, {
        runId,
        taskId: task.taskId,
        workflowRunId: e.workflowRunId,
        kind: e.kind,
        node: e.nodeId,
        status: e.step?.status,
        error: e.error,
      });
    },
  });
  console.log(`[${runId}] ${task.taskId} | mutation ${details.mutationId} in ${details.sourceFile}`);
  const result = saved
    ? await runner.resume(graph.workflow, { input }, { checkpoint: saved })
    : await runner.run(graph.workflow, { input });
  if (result.status !== 'succeeded') {
    const bad = result.steps.find((s) => s.status === 'failed');
    throw new Error(
      `Omega ${bad?.nodeId ?? result.status}: ${bad?.error ?? result.statusReason ?? 'see execution.jsonl'}`,
    );
  }
  const output = result.output;
  if (
    !output ||
    typeof output !== 'object' ||
    Array.isArray(output) ||
    (output.status !== 'ACCEPTED' && output.status !== 'REJECTED') ||
    output.taskId !== task.taskId
  )
    throw new Error('Missing verification result from Omega');
  return output as Awaited<ReturnType<typeof runVerification>>;
}
