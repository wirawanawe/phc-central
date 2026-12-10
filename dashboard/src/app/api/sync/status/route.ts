import { NextResponse } from "next/server";
import { getSyncJobState } from "@/lib/syncState";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ state: getSyncJobState() });
}
