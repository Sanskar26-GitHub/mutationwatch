import { PrioritizedMutation } from './priority-engine';
import { createHash } from 'crypto';

export interface Task {
  taskId: string;
  mutationId: string;
  sourceFile: string;
  originalCode: string;
  replacementCode: string;
  priority: string;
  priorityReason: string;
  status: 'PENDING';
}

export function generateTasks(mutants: PrioritizedMutation[]): Task[] {
  return mutants.map(m => {
    const fingerprint = createHash('sha256')
      .update(m.filePath + m.id + m.originalCode + m.replacement)
      .digest('hex')
      .substring(0, 16);

    return {
      taskId: `TASK-${fingerprint}`,
      mutationId: m.id,
      sourceFile: m.filePath,
      originalCode: m.originalCode,
      replacementCode: m.replacement,
      priority: m.priority,
      priorityReason: m.priorityExplanation,
      status: 'PENDING'
    };
  });
}
