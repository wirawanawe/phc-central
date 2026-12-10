import crypto from "crypto";
import { cookies } from "next/headers";
import { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getPool } from "@/lib/db";

export const SESSION_COOKIE_NAME = "phc_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 jam

export interface SessionUser {
  id: number;
  username: string;
  full_name: string;
  role: "ADMIN" | "OPERATOR" | "VIEWER";
  exp: number;
}

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || "phc-multi-klinik-default-session-secret-change-me";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function signSessionToken(user: Omit<SessionUser, "exp">): string {
  const payload: SessionUser = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as SessionUser;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

declare global {
  // eslint-disable-next-line no-var
  var __phcUsersTableReady: boolean | undefined;
}

export async function ensureUsersTable(): Promise<void> {
  if (global.__phcUsersTableReady) return;
  const pool = getPool();

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS app_users (
      id            INT          NOT NULL AUTO_INCREMENT,
      username      VARCHAR(50)  NOT NULL,
      full_name     VARCHAR(100) NOT NULL,
      role          ENUM('ADMIN', 'OPERATOR', 'VIEWER') NOT NULL DEFAULT 'OPERATOR',
      password_hash VARCHAR(255) NOT NULL,
      is_active     TINYINT(1)   NOT NULL DEFAULT 1,
      last_login_at DATETIME     NULL,
      created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_app_users_username (username)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS cnt FROM app_users`);
  if (Number(rows[0]?.cnt ?? 0) === 0) {
    const defaultHash = hashPassword("admin123");
    await pool.execute<ResultSetHeader>(
      `INSERT IGNORE INTO app_users (username, full_name, role, password_hash, is_active)
       VALUES ('admin', 'Administrator PHC', 'ADMIN', ?, 1)`,
      [defaultHash]
    );
  }

  global.__phcUsersTableReady = true;
}
