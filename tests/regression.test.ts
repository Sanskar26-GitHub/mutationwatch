import { test, expect } from 'vitest';
import { runVerification } from '../src/analyzer/verifier.js';
import { loadBaseline } from '../src/analyzer/report-check.js';
import { join } from 'node:path';

test('processOrder generates correct JSON schema', async () => {
    const baseline = loadBaseline(process.cwd());
    const task = baseline.tasks.find(t => t.sourceFile.endsWith('order.ts'));
    if (!task) throw new Error('Task not found');
    
    // Simulate generation result for processOrder with invalid quantity (regression test)
    const answer = '{"cases":[{"args":[{"quantity":0,"unitPrice":100},"standard"],"throws":"Invalid quantity"}]}';
    
    // If the fix is correct, this should not throw during generation/validation
    // The verifier handles the candidate rendering and runs the test
    const result = await runVerification({
        root: process.cwd(),
        dir: join(process.cwd(), '.mw-temp', 'test-reg'),
        runId: 'test-reg',
        task,
        baseline: baseline.report
    }, answer);
    
    expect(result.status).toBe('ACCEPTED');
}, 600000);
