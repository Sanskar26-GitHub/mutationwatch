import { readStrykerReport, analyzeReport, prioritize, generateTasks, generateSummary, saveBaseline } from '../analyzer/index.js';
import { createHash } from 'crypto';

function runAnalysis() {
  const reportPath = 'reports/mutation/mutation.json';
  const report = readStrykerReport(reportPath);
  
  // Calculate total
  let total = 0;
  for (const f of Object.values(report.files)) {
    total += f.mutants.length;
  }
  
  const analyzed = analyzeReport(report);
  const prioritized = prioritize(analyzed);
  const tasks = generateTasks(prioritized);
  const summary = generateSummary(report, total);
  
  const fingerprint = createHash('sha256').update(JSON.stringify(report)).digest('hex').substring(0, 8);
  saveBaseline(fingerprint, summary, analyzed, tasks);
  
  console.log(`Analysis complete. Baseline ID: ${fingerprint}`);
}

runAnalysis();
