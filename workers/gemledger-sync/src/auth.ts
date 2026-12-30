import type {
  AuthProvider,
  AuthSuccessResponse,
  Env,
  JwtPayload,
  MagicLinkRequestResponse,
  MagicLinkRow,
  UserDTO,
  UserRow,
} from './types';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const DEFAULT_JWT_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const MAGIC_LINK_TTL_MS = 15 * 60 * 1000; // 15 minutes
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------------------------------------------------------------------------
// Helpers (Pure Web Crypto / Fetch)
// ---------------------------------------------------------------------------

export function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

export async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function textToBase64Url(text: string): string {
  return bytesToBase64Url(encoder.encode(text));
}

function base64UrlToText(input: string): string {
  return decoder.decode(base64UrlToBytes(input));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeProvider(raw: string): AuthProvider {
  return raw === 'google' ? 'google' : 'magic_link';
}

function toUserDTO(row: UserRow, env: Env): UserDTO {
  const invoiceDomain = env.INVOICE_DOMAIN?.trim().toLowerCase() || undefined;
  const invoiceEmail = invoiceDomain ? `${row.invoice_alias}@${invoiceDomain}` : undefined;
  return {
    id: row.id,
    email: row.email,
    provider: normalizeProvider(row.provider),
    invoiceAlias: row.invoice_alias,
    ...(invoiceDomain ? { invoiceDomain } : {}),
    ...(invoiceEmail ? { invoiceEmail } : {}),
    createdAt: row.created_at,
  };
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

// ---------------------------------------------------------------------------
// HS256 JWT Sign & Verify
// ---------------------------------------------------------------------------

export async function signJwt(
  claims: Omit<JwtPayload, 'iat' | 'exp'>,
  secret: string,
  ttlSeconds = DEFAULT_JWT_TTL_SECONDS
): Promise<string> {
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: JwtPayload = {
    ...claims,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const headerSegment = textToBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadSegment = textToBase64Url(JSON.stringify(fullPayload));
  const signingInput = `${headerSegment}.${payloadSegment}`;

  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  const signatureSegment = bytesToBase64Url(new Uint8Array(signature));

  return `${signingInput}.${signatureSegment}`;
}

export async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
  if (!secret || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerSegment, payloadSegment, sigSegment] = parts;
  if (!headerSegment || !payloadSegment || !sigSegment) return null;

  try {
    const header = JSON.parse(base64UrlToText(headerSegment)) as { alg?: unknown };
    if (header.alg !== 'HS256') return null;

    const signingInput = `${headerSegment}.${payloadSegment}`;
    const key = await importHmacKey(secret);
    const expectedSig = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput))
    );
    const actualSig = base64UrlToBytes(sigSegment);

    if (!constantTimeEqual(expectedSig, actualSig)) return null;

    const payload = JSON.parse(base64UrlToText(payloadSegment)) as Partial<JwtPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.invoiceAlias !== 'string' ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp) ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      email: payload.email,
      provider: normalizeProvider(String(payload.provider ?? 'magic_link')),
      invoiceAlias: payload.invoiceAlias,
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// User Upsert & Deterministic Invoice Alias
// ---------------------------------------------------------------------------

async function deriveInvoiceAlias(email: string, attempt = 0): Promise<string> {
  const seed = attempt === 0 ? `gemledger:${email}` : `gemledger:${email}:${attempt}`;
  const hash = await sha256Hex(seed);
  return `inv-${hash.slice(0, 10)}`;
}

async function upsertUser(env: Env, rawEmail: string, provider: AuthProvider): Promise<UserDTO> {
  const email = normalizeEmail(rawEmail);
  const existing = await env.DB.prepare(
    'SELECT id, email, provider, invoice_alias, created_at FROM users WHERE email = ?'
  )
    .bind(email)
    .first<UserRow>();

  if (existing) {
    console.log(`[auth/upsertUser] Existing user - id=${existing.id}, provider=${provider}`);
    return toUserDTO(existing, env);
  }

  const now = new Date().toISOString();
  const userId = crypto.randomUUID();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const alias = await deriveInvoiceAlias(email, attempt);
    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO users (id, email, provider, invoice_alias, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(userId, email, provider, alias, now)
      .run();

    if ((result.meta?.changes ?? 0) === 1) {
      console.log(`[auth/upsertUser] Created user - id=${userId}, alias=${alias}, provider=${provider}`);
      return toUserDTO(
        { id: userId, email, provider, invoice_alias: alias, created_at: now },
        env
      );
    }

    // Either email was concurrently inserted or alias collided; check by email first.
    const concurrent = await env.DB.prepare(
      'SELECT id, email, provider, invoice_alias, created_at FROM users WHERE email = ?'
    )
      .bind(email)
      .first<UserRow>();
    if (concurrent) {
      console.log(`[auth/upsertUser] Concurrent user resolved - id=${concurrent.id}`);
      return toUserDTO(concurrent, env);
    }
  }

  throw new Error('Failed to allocate a unique invoice_alias');
}

async function issueAuthResponse(user: UserDTO, env: Env): Promise<Response> {
  const token = await signJwt(
    {
      sub: user.id,
      email: user.email,
      provider: user.provider,
      invoiceAlias: user.invoiceAlias,
    },
    env.JWT_SECRET
  );
  const body: AuthSuccessResponse = { token, user };
  return jsonResponse(body, 200);
}

// ---------------------------------------------------------------------------
// Route Handlers
// ---------------------------------------------------------------------------

export async function handleMagicLinkRequest(request: Request, env: Env): Promise<Response> {
  const body = await readJsonBody<{ email?: unknown }>(request);
  const email = typeof body?.email === 'string' ? normalizeEmail(body.email) : '';

  if (!EMAIL_PATTERN.test(email)) {
    console.log('[auth/handleMagicLinkRequest] Rejected invalid email');
    return jsonResponse({ error: 'Invalid email address' }, 400);
  }

  const rawTokenBytes = new Uint8Array(32);
  crypto.getRandomValues(rawTokenBytes);
  const rawToken = bytesToBase64Url(rawTokenBytes);
  const tokenHash = await sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MS).toISOString();

  await env.DB.prepare(
    `INSERT INTO magic_links (token_hash, email, expires_at, used_at)
     VALUES (?, ?, ?, NULL)`
  )
    .bind(tokenHash, email, expiresAt)
    .run();

  if (!env.RESEND_API_KEY) {
    console.log(
      `[auth/handleMagicLinkRequest] Stored magic link (dev mode, email not sent) - expiresAt=${expiresAt}`
    );
    const devResponse: MagicLinkRequestResponse = {
      ok: true,
      sent: false,
      devMode: true,
      expiresAt,
      message: 'RESEND_API_KEY is not configured; token created in D1 without sending email.',
    };
    return jsonResponse(devResponse, 200);
  }

  const fromAddress = env.MAGIC_LINK_FROM?.trim() || 'GemLedger <noreply@gemledger.app>';
  const urlBase = env.MAGIC_LINK_URL_BASE?.trim() || 'https://gemledger-26.pages.dev/settings';
  const separator = urlBase.includes('?') ? '&' : '?';
  const verifyLink = `${urlBase}${separator}magicToken=${encodeURIComponent(rawToken)}`;

  const resendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [email],
      subject: 'GemLedger-26 登入驗證連結（15 分鐘有效）',
      text: [
        '點擊以下連結完成 GemLedger-26 雲端同步登入：',
        verifyLink,
        '',
        '或在 App 的「雲端 E2E 同步」畫面貼上此一次性驗證碼：',
        rawToken,
        '',
        '此驗證連結將於 15 分鐘後失效。若非本人操作請忽略本信。',
      ].join('\n'),
    }),
  });

  if (!resendRes.ok) {
    const errText = await resendRes.text().catch(() => '');
    console.error(
      `[auth/handleMagicLinkRequest] Resend delivery failed - status=${resendRes.status}, body=${errText.slice(0, 200)}`
    );
    return jsonResponse({ error: 'Failed to send verification email' }, 502);
  }

  console.log(`[auth/handleMagicLinkRequest] Magic link email sent - expiresAt=${expiresAt}`);
  const okResponse: MagicLinkRequestResponse = {
    ok: true,
    sent: true,
    expiresAt,
    message: 'Verification email sent.',
  };
  return jsonResponse(okResponse, 200);
}

export async function handleMagicLinkVerify(request: Request, env: Env): Promise<Response> {
  if (!env.JWT_SECRET) {
    console.error('[auth/handleMagicLinkVerify] Missing JWT_SECRET binding');
    return jsonResponse({ error: 'Server auth is not configured' }, 500);
  }

  const body = await readJsonBody<{ token?: unknown }>(request);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';

  if (!token) {
    return jsonResponse({ error: 'Verification token is required' }, 400);
  }

  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await env.DB.prepare(
    'SELECT token_hash, email, expires_at, used_at FROM magic_links WHERE token_hash = ?'
  )
    .bind(tokenHash)
    .first<MagicLinkRow>();

  if (!row || row.used_at !== null || row.expires_at <= nowIso) {
    console.log(
      `[auth/handleMagicLinkVerify] Rejected token - found=${Boolean(row)}, used=${Boolean(row?.used_at)}`
    );
    return jsonResponse({ error: 'Invalid or expired verification token' }, 401);
  }

  // Atomic single-use consumption to prevent replay under concurrent requests.
  const consumeResult = await env.DB.prepare(
    `UPDATE magic_links
     SET used_at = ?
     WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`
  )
    .bind(nowIso, tokenHash, nowIso)
    .run();

  if ((consumeResult.meta?.changes ?? 0) !== 1) {
    console.log('[auth/handleMagicLinkVerify] Token already consumed concurrently');
    return jsonResponse({ error: 'Verification token already used or expired' }, 401);
  }

  const user = await upsertUser(env, row.email, 'magic_link');
  console.log(`[auth/handleMagicLinkVerify] Verified magic link - userId=${user.id}`);
  return issueAuthResponse(user, env);
}

interface GoogleTokenInfo {
  aud?: string;
  email?: string;
  email_verified?: string | boolean;
  exp?: string | number;
  error_description?: string;
}

export async function handleGoogleAuth(request: Request, env: Env): Promise<Response> {
  if (!env.JWT_SECRET) {
    console.error('[auth/handleGoogleAuth] Missing JWT_SECRET binding');
    return jsonResponse({ error: 'Server auth is not configured' }, 500);
  }

  const body = await readJsonBody<{ idToken?: unknown; credential?: unknown }>(request);
  const idToken =
    typeof body?.idToken === 'string'
      ? body.idToken.trim()
      : typeof body?.credential === 'string'
        ? body.credential.trim()
        : '';

  if (!idToken) {
    return jsonResponse({ error: 'Google ID token is required' }, 400);
  }

  const tokenInfoUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  let info: GoogleTokenInfo;
  try {
    const res = await fetch(tokenInfoUrl, { method: 'GET' });
    if (!res.ok) {
      console.log(`[auth/handleGoogleAuth] Google tokeninfo rejected - status=${res.status}`);
      return jsonResponse({ error: 'Invalid Google ID token' }, 401);
    }
    info = (await res.json()) as GoogleTokenInfo;
  } catch (err) {
    console.error(`[auth/handleGoogleAuth] Google tokeninfo error - ${String(err)}`);
    return jsonResponse({ error: 'Failed to verify Google ID token' }, 502);
  }

  const isVerified = info.email_verified === true || info.email_verified === 'true';
  if (!info.email || !isVerified) {
    console.log('[auth/handleGoogleAuth] Rejected unverified Google email');
    return jsonResponse({ error: 'Google email is missing or not verified' }, 401);
  }

  if (env.GOOGLE_CLIENT_ID && info.aud !== env.GOOGLE_CLIENT_ID) {
    console.log('[auth/handleGoogleAuth] Rejected Google token audience mismatch');
    return jsonResponse({ error: 'Google token audience mismatch' }, 401);
  }

  if (info.exp !== undefined) {
    const expSec = Number(info.exp);
    if (!Number.isFinite(expSec) || expSec <= Math.floor(Date.now() / 1000)) {
      console.log('[auth/handleGoogleAuth] Rejected expired Google token');
      return jsonResponse({ error: 'Google ID token expired' }, 401);
    }
  }

  const user = await upsertUser(env, info.email, 'google');
  console.log(`[auth/handleGoogleAuth] Authenticated Google user - userId=${user.id}`);
  return issueAuthResponse(user, env);
}

export async function requireAuth(
  request: Request,
  env: Env
): Promise<{ user: UserDTO; payload: JwtPayload } | { error: Response }> {
  if (!env.JWT_SECRET) {
    console.error('[auth/requireAuth] Missing JWT_SECRET binding');
    return { error: jsonResponse({ error: 'Server auth is not configured' }, 500) };
  }

  const authHeader = request.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    return { error: jsonResponse({ error: 'Missing Bearer authorization token' }, 401) };
  }

  const payload = await verifyJwt(match[1].trim(), env.JWT_SECRET);
  if (!payload) {
    console.log('[auth/requireAuth] Invalid or expired JWT');
    return { error: jsonResponse({ error: 'Invalid or expired authorization token' }, 401) };
  }

  const row = await env.DB.prepare(
    'SELECT id, email, provider, invoice_alias, created_at FROM users WHERE id = ?'
  )
    .bind(payload.sub)
    .first<UserRow>();

  if (!row) {
    console.log(`[auth/requireAuth] User not found for JWT sub=${payload.sub}`);
    return { error: jsonResponse({ error: 'User account not found' }, 401) };
  }

  return { user: toUserDTO(row, env), payload };
}

export async function handleMe(request: Request, env: Env): Promise<Response> {
  const auth = await requireAuth(request, env);
  if ('error' in auth) return auth.error;
  console.log(`[auth/handleMe] Returning profile - userId=${auth.user.id}`);
  return jsonResponse({ user: auth.user }, 200);
}
