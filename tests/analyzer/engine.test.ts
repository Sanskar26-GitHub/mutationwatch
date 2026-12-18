import { describe, it, expect } from 'vitest';
import { readStrykerReport } from '../../src/analyzer/report-reader';
import { analyzeReport } from '../../src/analyzer/mutation-analyzer';

describe('Analyzer', () => {
  it('should parse valid report', () => {
    // Small valid fixture
    const report = {
      files: {
        'test.ts': {
          source: 'const a = 1;',
          mutants: [{ id: '0', mutatorName: 'Equality', replacement: '2', status: 'Survived', location: { start: { line: 1, column: 7 }, end: { line: 1, column: 8 } } }]
        }
      }
    };
    
    const actionable = analyzeReport(report as any);
    expect(actionable.length).toBe(1);
    expect(actionable[0].id).toBe('0');
  });

  it('should exclude Killed mutations', () => {
    const report = {
      files: {
        'test.ts': {
          source: 'const a = 1;',
          mutants: [{ id: '0', mutatorName: 'Equality', replacement: '2', status: 'Killed', location: { start: { line: 1, column: 7 }, end: { line: 1, column: 8 } } }]
        }
      }
    };
    
    const actionable = analyzeReport(report as any);
    expect(actionable.length).toBe(0);
  });
});
