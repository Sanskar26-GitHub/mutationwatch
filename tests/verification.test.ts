import { describe, it, expect } from 'vitest';
import { compareReports, type Report } from '../src/analyzer/report-check.js';
import { renderCandidate } from '../src/analyzer/candidate.js';
import { validateVitest } from '../src/analyzer/verifier.js';
import { analyzeReport, generateTasks, prioritize } from '../src/analyzer/index.js';
import { readFileSync } from 'node:fs';

const path = 'src/sample/shipping.ts';
const source = readFileSync(path, 'utf8');
const mutant = {
  id: '72',
  mutatorName: 'ConditionalExpression',
  replacement: 'true',
  status: 'Survived',
  location: { start: { line: 12, column: 7 }, end: { line: 12, column: 26 } },
};
const before: Report = {
  files: {
    [path]: { source, mutants: [mutant, { ...mutant, id: '73', replacement: 'false', status: 'Killed' }] },
  },
};
const task = generateTasks(prioritize(analyzeReport(before)))[0];
const after: Report = structuredClone(before);
const [target] = after.files[path].mutants;
Object.assign(target, { status: 'Killed', id: '999', killedBy: ['12'] });
after.testFiles = { 'tests/candidates/candidate.test.ts': { tests: [{ id: '12' }] } };

describe('Verification suite', () => {
  it('uses the actual mutant fingerprint and raw statuses, even if IDs change', () => {
    expect(compareReports(before, after, task)).toMatchObject({
      status: 'ACCEPTED',
      targetMutationKilled: true,
      killedByCandidate: true,
      originalScore: 50,
      updatedScore: 100,
    });
  });
  it('rejects a surviving target even when other mutants improve', () => {
    const a = structuredClone(before),
      b = structuredClone(after);
    a.files[path].mutants[1].status = 'NoCoverage';
    b.files[path].mutants[0].status = 'Survived';
    expect(compareReports(a, b, task)).toMatchObject({
      status: 'REJECTED',
      targetMutationKilled: false,
      improvement: 50,
    });
  });
  it('rejects a kill attributed to another test', () => {
    const b = structuredClone(after);
    b.testFiles!['tests/candidates/candidate.test.ts'].tests[0].id = 'other';
    expect(compareReports(before, b, task).status).toBe('REJECTED');
  });
  it('detects regressions', () => {
    const b = structuredClone(after);
    b.files[path].mutants[1].status = 'Survived';
    expect(compareReports(before, b, task)).toMatchObject({ status: 'REJECTED', regressionDetected: true });
  });
  it('fails closed on stale report or missing candidate evidence', () => {
    expect(() => compareReports(before, before, task)).toThrow('discover');
    const b = structuredClone(after);
    b.files[path].source += ' changed';
    expect(() => compareReports(before, b, task)).toThrow('Source changed');
    expect(() =>
      validateVitest({ success: true, numTotalTests: 12, numPassedTests: 12, testResults: [] }),
    ).toThrow('candidate');
  });
  it('rejects ambiguous/missing mutants and an empty report', () => {
    expect(() => compareReports(before, { files: {} }, task)).toThrow();
    expect(() => compareReports(before, after, { ...task, mutationId: '500' })).toThrow('Target missing');
  });
  it('renders only validated values into a trusted template', () => {
    const code = renderCandidate(
      task,
      '{"cases":[{"args":[42,"overnight"],"throws":"Unsupported shipping type"}]}',
    );
    expect(code).toContain('calculateShipping(42, "overnight"');
    expect(code).toContain('.toThrow("Unsupported shipping type")');
  });
  it.each([
    '',
    'process.exit(0)',
    '{"testCode":"doStuff()"}',
    '{"cases":[]}',
    '{"cases":[{"args":[0,"x();"],"expected":1}]}',
    '{"cases":[{"args":["foo()","standard"],"expected":1}]}',
  ])('rejects unsafe or missing data %s', (data) => expect(() => renderCandidate(task, data)).toThrow());
});

it('normalizes shipping error cases and numeric strings without accepting null prices', () => {
  const render = (type: string, expected: unknown) => renderCandidate(task, JSON.stringify({ cases: [{ args: [100, type], expected }] }));
  expect(render('overnight', null)).toContain('.toThrow("Unsupported shipping type")');
  expect(render('unsupported', { throws: 'Unsupported shipping type' })).toContain('.toThrow("Unsupported shipping type")');
  expect(render('standard', '100')).toContain('.toBe(100)');
  expect(() => render('standard', null)).toThrow();
  expect(() => render('standard', '1+1')).toThrow();
});
