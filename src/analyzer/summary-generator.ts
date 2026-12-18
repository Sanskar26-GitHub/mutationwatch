import { StrykerReport } from './report-reader.js';

export function generateSummary(report: StrykerReport, total: number): any {
  let detected = 0;
  let surviving = 0;
  let noCoverage = 0;
  
  for (const f of Object.values(report.files)) {
    for (const m of f.mutants) {
      if (m.status === 'Killed' || m.status === 'Timeout') detected++;
      else if (m.status === 'Survived') surviving++;
      else if (m.status === 'NoCoverage') noCoverage++;
    }
  }
  
  const undetected = surviving + noCoverage;
  const valid = detected + undetected;
  const score = valid === 0 ? 0 : (detected / valid) * 100;
  
  return {
    projectName: 'MutationWatch',
    timestamp: new Date().toISOString(),
    mutationScore: score,
    totalMutants: total,
    killedMutants: detected,
    survivingMutants: surviving,
    noCoverageMutants: noCoverage,
    actionableMutations: undetected
  };
}
