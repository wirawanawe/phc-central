import { NextRequest, NextResponse } from "next/server";
import { getClinicHealthState, runAllClinicHealthChecks } from "@/lib/clinicHealth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const shouldCheck = searchParams.get("check") === "1";
    const force = searchParams.get("force") === "1";

    if (shouldCheck) {
      const state = await runAllClinicHealthChecks(force);
      return NextResponse.json(state);
    }

    return NextResponse.json(getClinicHealthState());
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal memeriksa status koneksi server klinik", detail },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const state = await runAllClinicHealthChecks(true);
    return NextResponse.json(state);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { error: "Gagal memeriksa status koneksi server klinik", detail },
      { status: 500 }
    );
  }
}
