import { readFileSync } from 'fs';


export interface Mutation {
  id: string;
  mutatorName: string;
  replacement: string;
  status: string;
  statusReason?: string;
  location: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  };
  // Add other fields as needed
}

export interface StrykerReport {
  files: {
    [filePath: string]: {
      mutants: Mutation[];
      source: string;
    };
  };
}

export function readStrykerReport(reportPath: string): StrykerReport {
  try {
    const data = readFileSync(reportPath, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error reading or parsing report at ${reportPath}:`, error);
    throw error;
  }
}
