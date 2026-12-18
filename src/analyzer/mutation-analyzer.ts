import { StrykerReport, Mutation } from './report-reader';

export interface AnalyzedMutation extends Mutation {
  filePath: string;
  originalCode: string;
}

export function analyzeReport(report: StrykerReport): AnalyzedMutation[] {
  const actionable: AnalyzedMutation[] = [];
  
  for (const [filePath, fileData] of Object.entries(report.files)) {
    for (const mutant of fileData.mutants) {
      if (mutant.status === 'Survived' || mutant.status === 'NoCoverage') {
        const originalCode = extractOriginalCode(fileData.source, mutant.location);
        actionable.push({
          ...mutant,
          filePath,
          originalCode
        });
      }
    }
  }
  
  return actionable;
}

function extractOriginalCode(source: string, location: any): string {
  const lines = source.split('\n');
  const start = location.start;
  const end = location.end;
  
  // Stryker uses 1-based indexing for lines and columns
  const startLineIndex = start.line - 1;
  const endLineIndex = end.line - 1;
  
  if (startLineIndex === endLineIndex) {
    return lines[startLineIndex].substring(start.column - 1, end.column - 1);
  }
  
  // Multi-line extraction
  let code = lines[startLineIndex].substring(start.column - 1) + '\n';
  for (let i = startLineIndex + 1; i < endLineIndex; i++) {
    code += lines[i] + '\n';
  }
  code += lines[endLineIndex].substring(0, end.column - 1);
  return code;
}
