import crypto from 'node:crypto';
import type { AstroCookies } from 'astro';

export interface VerifiedSession {
  id: string;
  role: 'admin' | 'guru' | 'siswa';
  tag: string;
  exp: number;
  isAdmin: boolean;
  isStaff: boolean;
  isKepsek: boolean;
  isWaka: boolean;
  isPureAdmin: boolean;
}

const TOKEN_COOKIE = 'auth_token';
const SESSION_TTL_SEC = 86400; // 24 jam

function getSecret(): string {
  const metaEnv = (import.meta as any).env || {};
  const explicitSecret = metaEnv.SESSION_SECRET || process.env.SESSION_SECRET;
  if (explicitSecret) return explicitSecret;

  if (process.env.VERCEL && process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET environment variable is required in production.');
  }

  return (
    metaEnv.TURSO_AUTH_TOKEN ||
    process.env.TURSO_AUTH_TOKEN ||
    'smk-maarif-attendance-session-secret-v1'
  );
}

function signPayload(dataB64: string): string {
  return crypto.createHmac('sha256', getSecret()).update(dataB64).digest('base64url');
}

export function createSessionToken(payload: {
  id: string;
  role: 'admin' | 'guru' | 'siswa';
  tag?: string;
}): string {
  const data = {
    id: payload.id,
    role: payload.role,
    tag: payload.tag || '',
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const dataB64 = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = signPayload(dataB64);
  return `${dataB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): VerifiedSession | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [dataB64, sig] = parts;
  if (!dataB64 || !sig) return null;

  const expectedSig = signPayload(dataB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(dataB64, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    const role = parsed.role === 'admin' || parsed.role === 'guru' ? parsed.role : 'siswa';
    const tag = String(parsed.tag || '');
    const isAdmin = role === 'admin';
    const isKepsek = tag === 'kepsek';
    const isWaka = tag === 'waka';
    const isPureAdmin = isAdmin && !isKepsek && !isWaka;
    const isStaff = isAdmin || role === 'guru';

    return {
      id: parsed.id,
      role,
      tag,
      exp: parsed.exp,
      isAdmin,
      isStaff,
      isKepsek,
      isWaka,
      isPureAdmin,
    };
  } catch {
    return null;
  }
}

function parseCookieFromHeader(cookieHeader: string, name: string): string | null {
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function getVerifiedSession(request: Request, cookies?: AstroCookies): VerifiedSession | null {
  let token = cookies?.get(TOKEN_COOKIE)?.value || null;
  if (!token) {
    const cookieHeader = request.headers.get('cookie') || '';
    token = parseCookieFromHeader(cookieHeader, TOKEN_COOKIE);
  }
  return verifySessionToken(token);
}

export function createAuthTokenCookieHeader(payload: {
  id: string;
  role: 'admin' | 'guru' | 'siswa';
  tag?: string;
}): string {
  const token = createSessionToken(payload);
  const secure = process.env.NODE_ENV === 'production' && !process.env.ALLOW_INSECURE_COOKIE ? '; Secure' : '';
  return `${TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`;
}

export function clearAuthTokenCookieHeader(): string {
  return `${TOKEN_COOKIE}=; Path=/; HttpOnly; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
}

export function isAuthorizedAdminOrCron(request: Request, cookies?: AstroCookies): boolean {
  const session = getVerifiedSession(request, cookies);
  if (session?.isAdmin) return true;
  const metaEnv = (import.meta as any).env || {};
  const cronSecret = metaEnv.CRON_SECRET || process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader === `Bearer ${cronSecret}`) return true;
  const urlSecret = new URL(request.url).searchParams.get('secret') || '';
  return urlSecret === cronSecret;
}

export function jsonAuthError(message: string, status: 401 | 403 = 401): Response {
  return new Response(JSON.stringify({ status: 'error', message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
