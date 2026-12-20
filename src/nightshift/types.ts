export type ShiftStatus =
  | "CREATED"
  | "RUNNING"
  | "PAUSING"
  | "PAUSED"
  | "RECOVERING"
  | "STOPPING"
  | "COMPLETED"
  | "WORK_EXHAUSTED"
  | "FAILED"
  | "CANCELLED";

export interface ShiftConfig {
  durationHours: number;
  maxTasks: number;
  interactions?: boolean;
  auditOnly?: boolean;
  retryLimit: number;
}

export interface ShiftState {
  shiftId: string;
  status: ShiftStatus;
  config: ShiftConfig;
  startTime: number;
  lastUpdated: number;
  completedTasks: string[];
  failedTasks: string[];
  currentTaskId?: string;
  currentRunId?: string;
  acceptedTasks: string[];
  rejectedTasks: string[];
  attemptCounts: Record<string, number>;
  originalScore: number;
  currentScore: number;
  acceptedTests: string[];
  lastHeartbeat: number;
  endTime?: number;
  activeDurationMs: number;
  baselineId: string;
}
