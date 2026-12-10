import { NextRequest, NextResponse } from "next/server";
import { runDirectSync } from "@/lib/syncService";
import { getSyncJobState, updateSyncJobState } from "@/lib/syncState";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const current = getSyncJobState();
    if (current.running) {
      return NextResponse.json(
        { alreadyRunning: true, state: current },
        { status: 202 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const klinikId = body.klinikId ? String(body.klinikId) : "ALL";
    const daysBack = Math.min(Math.max(Number(body.daysBack ?? 90) || 90, 1), 3650);

    const initialState = updateSyncJobState({
      running: true,
      status: "RUNNING",
      cycleId: null,
      daysBack,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      totalClinics: 0,
      totalSteps: 0,
      completedSteps: 0,
      percent: 0,
      currentClinic: null,
      currentTable: "Menyiapkan koneksi...",
      totalRows: 0,
      error: null,
      results: [],
    });

    // Jalankan proses sinkronisasi di background agar tidak terhenti saat user berpindah halaman
    void (async () => {
      try {
        const summary = await runDirectSync(
          { klinikId, daysBack },
          {
            onInit: ({ cycleId, totalClinics, totalSteps }) => {
              updateSyncJobState({ cycleId, totalClinics, totalSteps });
            },
            onStepStart: ({ klinikId: kid, tableName }) => {
              updateSyncJobState({ currentClinic: kid, currentTable: tableName });
            },
            onStepComplete: ({ rowsAffected, stepsIncrement = 1 }) => {
              const st = getSyncJobState();
              updateSyncJobState({
                completedSteps: st.completedSteps + stepsIncrement,
                totalRows: st.totalRows + rowsAffected,
              });
            },
          }
        );

        updateSyncJobState({
          running: false,
          status: "COMPLETED",
          finishedAt: new Date().toISOString(),
          percent: 100,
          currentClinic: null,
          currentTable: null,
          results: summary.results,
        });
      } catch (err) {
        updateSyncJobState({
          running: false,
          status: "FAILED",
          finishedAt: new Date().toISOString(),
          currentClinic: null,
          currentTable: null,
          error: err instanceof Error ? err.message : "Sinkronisasi gagal",
        });
      }
    })();

    return NextResponse.json(
      { started: true, state: initialState },
      { status: 202 }
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown sync error";
    return NextResponse.json(
      { error: "Gagal memulai sinkronisasi data", detail },
      { status: 500 }
    );
  }
}
