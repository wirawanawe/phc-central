import type { ClinicSyncResult } from "@/lib/syncService";

export interface SyncJobState {
  running: boolean;
  status: "IDLE" | "RUNNING" | "COMPLETED" | "FAILED";
  cycleId: string | null;
  daysBack: number;
  startedAt: string | null;
  finishedAt: string | null;
  totalClinics: number;
  totalSteps: number;
  completedSteps: number;
  percent: number;
  currentClinic: string | null;
  currentTable: string | null;
  totalRows: number;
  error: string | null;
  results: ClinicSyncResult[];
}

declare global {
  // eslint-disable-next-line no-var
  var __phcSyncJobState: SyncJobState | undefined;
}

const DEFAULT_STATE: SyncJobState = {
  running: false,
  status: "IDLE",
  cycleId: null,
  daysBack: 90,
  startedAt: null,
  finishedAt: null,
  totalClinics: 0,
  totalSteps: 0,
  completedSteps: 0,
  percent: 0,
  currentClinic: null,
  currentTable: null,
  totalRows: 0,
  error: null,
  results: [],
};

export function getSyncJobState(): SyncJobState {
  if (!global.__phcSyncJobState) {
    global.__phcSyncJobState = { ...DEFAULT_STATE };
  }
  return global.__phcSyncJobState;
}

export function updateSyncJobState(patch: Partial<SyncJobState>): SyncJobState {
  const current = getSyncJobState();
  const next: SyncJobState = { ...current, ...patch };
  if (next.totalSteps > 0) {
    next.percent = Math.min(100, Math.round((next.completedSteps / next.totalSteps) * 100));
  }
  global.__phcSyncJobState = next;
  return next;
}
