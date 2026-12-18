import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';


export interface AnalysisSummary {
  projectName: string;
  timestamp: string;
  mutationScore: number;
  totalMutants: number;
  killedMutants: number;
  survivingMutants: number;
  noCoverageMutants: number;
  actionableMutations: number;
}

export function saveBaseline(
  baselineId: string,
  summary: AnalysisSummary,
  actionableMutants: any[],
  tasks: any[]
) {
  const dir = join('runs', 'baselines', baselineId);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  writeFileSync(join(dir, 'analysis-summary.json'), JSON.stringify(summary, null, 2));
  writeFileSync(join(dir, 'actionable-mutants.json'), JSON.stringify(actionableMutants, null, 2));
  writeFileSync(join(dir, 'tasks.json'), JSON.stringify(tasks, null, 2));
  
  // Create Markdown summary
  const md = `# Mutation Analysis Summary
  
- Project: ${summary.projectName}
- Timestamp: ${summary.timestamp}
- Mutation Score: ${summary.mutationScore.toFixed(2)}%
- Total Actionable Mutations: ${summary.actionableMutations}
`;
  writeFileSync(join(dir, 'analysis-summary.md'), md);
}
