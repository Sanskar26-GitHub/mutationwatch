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
  category: 'MUTATION' | 'QUALITY';
}

export function generateTasks(mutants: PrioritizedMutation[], additionalQualityTasks: Omit<Task, 'taskId' | 'status' | 'category'>[] = []): Task[] {
  const tasks: Task[] = mutants.map(m => {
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
      status: 'PENDING',
      category: 'MUTATION'
    };
  });

  for (const q of additionalQualityTasks) {
    const fingerprint = createHash('sha256')
      .update(q.sourceFile + q.mutationId + q.originalCode + q.replacementCode)
      .digest('hex')
      .substring(0, 16);
    tasks.push({
      ...q,
      taskId: `QUALITY-${fingerprint}`,
      status: 'PENDING',
      category: 'QUALITY'
    });
  }
  return tasks;
}
