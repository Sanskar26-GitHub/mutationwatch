import { AnalyzedMutation } from './mutation-analyzer';

export type Priority = 'HIGH' | 'MEDIUM' | 'LOW';

export interface PrioritizedMutation extends AnalyzedMutation {
  priority: Priority;
  priorityExplanation: string;
}

export function prioritize(mutants: AnalyzedMutation[]): PrioritizedMutation[] {
  return mutants.map(mutant => {
    let priority: Priority = 'LOW';
    let priorityExplanation = 'Standard mutation';

    // Simple priority logic based on mutator
    if (mutant.mutatorName.includes('Conditional') || mutant.mutatorName.includes('Logical')) {
      priority = 'HIGH';
      priorityExplanation = 'Critical logic mutation';
    } else if (mutant.mutatorName.includes('Arithmetic')) {
      priority = 'MEDIUM';
      priorityExplanation = 'Arithmetic operation impact';
    }

    return { ...mutant, priority, priorityExplanation };
  });
}
