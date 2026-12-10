import crypto from "crypto";
import { cookies } from "next/headers";

export const PATIENT_COOKIE_NAME = "phc_patient_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 hari

export interface PatientRecordRef {
  klinik_id: string;
  nama_klinik: string;
  No_MR: string;
}

export interface PatientSession {
  account_id?: number;
  email?: string;
  identifier: string;
  nama_pasien: string;
  no_peserta: string | null;
  no_identitas: string | null;
  records: PatientRecordRef[];
  exp: number;
}

function getSecret(): string {
  return process.env.PATIENT_AUTH_SECRET || "phc-care-mobile-pwa-secret-key-2026";
}

export function signPatientSession(data: Omit<PatientSession, "exp">): string {
  const payload: PatientSession = {
    ...data,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifyPatientSession(token: string | undefined | null): PatientSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as PatientSession;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!Array.isArray(parsed.records)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getPatientSession(): Promise<PatientSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PATIENT_COOKIE_NAME)?.value;
  return verifyPatientSession(token);
}

export function calcAgeLabel(tglLahirStr: string | null | undefined): string {
  if (!tglLahirStr) return "-";
  const dob = new Date(tglLahirStr);
  if (Number.isNaN(dob.getTime())) return "-";
  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  if (now.getDate() < dob.getDate()) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return "-";
  if (years === 0) return `${months} bln`;
  return months > 0 ? `${years} thn ${months} bln` : `${years} thn`;
}

export function formatIsoDate(val: unknown, withTime = false): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const iso = val.toISOString();
    return withTime ? iso.slice(0, 16).replace("T", " ") : iso.slice(0, 10);
  }
  const s = String(val);
  return withTime ? s.slice(0, 16).replace("T", " ") : s.slice(0, 10);
}
