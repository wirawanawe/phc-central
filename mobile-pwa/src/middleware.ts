import { NextRequest, NextResponse } from "next/server";

const PATIENT_COOKIE_NAME = "phc_patient_session";

function getSecret(): string {
  return process.env.PATIENT_AUTH_SECRET || "phc-care-mobile-pwa-secret-key-2026";
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function isValidPatientCookie(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  try {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(getSecret()),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const sigBytes = base64UrlToBytes(sigB64);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      enc.encode(payloadB64)
    );
    if (!ok) return false;
    const json = new TextDecoder().decode(base64UrlToBytes(payloadB64));
    const parsed = JSON.parse(json) as { exp?: number; records?: unknown[] };
    return Boolean(
      parsed.exp &&
        parsed.exp > Math.floor(Date.now() / 1000) &&
        Array.isArray(parsed.records)
    );
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname === "/manifest.json" ||
    pathname === "/sw.js" ||
    pathname === "/favicon.ico" ||
    /\.(?:png|jpg|jpeg|svg|ico|webp)$/i.test(pathname) ||
    pathname === "/api/patient/login" ||
    pathname === "/api/patient/register" ||
    pathname === "/api/patient/verify-otp" ||
    pathname === "/api/patient/resend-otp" ||
    pathname === "/api/patient/logout"
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(PATIENT_COOKIE_NAME)?.value;
  const authenticated = await isValidPatientCookie(token);

  if (pathname === "/login" || pathname === "/register") {
    if (authenticated) return NextResponse.redirect(new URL("/", req.url));
    return NextResponse.next();
  }

  if (!authenticated) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sesi berakhir. Silakan masuk kembali." }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
