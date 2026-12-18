import { AnalyzedMutation } from './mutation-analyzer';

export type MutationCategory =
  | 'Boundary condition'
  | 'Arithmetic operation'
  | 'Conditional logic'
  | 'Boolean logic'
  | 'Equality comparison'
  | 'Error handling'
  | 'String or message mutation'
  | 'Return value'
  | 'Uncovered logic'
  | 'Other';

export function classifyMutation(mutant: AnalyzedMutation): MutationCategory {
  const name = mutant.mutatorName.toLowerCase();
  
  if (name.includes('conditional')) return 'Conditional logic';
  if (name.includes('logical')) return 'Boolean logic';
  if (name.includes('arithmetic')) return 'Arithmetic operation';
  if (name.includes('equality')) return 'Equality comparison';
  if (name.includes('block')) return 'Error handling';
  if (name.includes('string')) return 'String or message mutation';
  if (name.includes('boolean')) return 'Boolean logic';
  
  return 'Other';
}
