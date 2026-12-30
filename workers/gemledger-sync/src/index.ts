import {
  handleGoogleAuth,
  handleMagicLinkRequest,
  handleMagicLinkVerify,
  handleMe,
  jsonResponse,
  readJsonBody,
  requireAuth,
} from './auth';
import { normalizeInvoiceNo, parseInvoiceEmail } from './invoiceEmailParser';
import { handleSyncPull, handleSyncPush } from './sync';
import type {
  Env,
  ForwardableEmailMessage,
  InvoiceAckResponse,
  InvoiceInboxItem,
  InvoiceInboxResponse,
  InvoiceInboxRow,
  InvoiceLineItem,
} from './types';

function buildCorsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  const requestOrigin = request.headers.get('Origin') || '';
  const configured = env.ALLOWED_ORIGIN?.trim() || '';

  if (!configured) {
    headers.set('Access-Control-Allow-Origin', '*');
  } else {
    const allowedList = configured
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
    if (requestOrigin && allowedList.includes(requestOrigin)) {
      headers.set('Access-Control-Allow-Origin', requestOrigin);
    } else if (allowedList.length > 0) {
      headers.set('Access-Control-Allow-Origin', allowedList[0]);
    }
    headers.set('Vary', 'Origin');
  }

  headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  headers.set('Access-Control-Max-Age', '86400');
  return headers;
}

function withCors(response: Response, corsHeaders: Headers): Response {
  const headers = new Headers(response.headers);
  corsHeaders.forEach((value, key) => {
    headers.set(key, value);
  });
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function parseRecipientLocalPart(recipient: string): string | null {
  const angleMatch = /<([^>]+)>/.exec(recipient);
  const address = (angleMatch ? angleMatch[1] : recipient).trim().toLowerCase();
  const atIndex = address.indexOf('@');
  if (atIndex <= 0) return null;
  const localPart = address.slice(0, atIndex).trim();
  return localPart || null;
}

function parseItemsJson(raw: string | null): InvoiceLineItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InvoiceLineItem[]) : [];
  } catch {
    return [];
  }
}

function formatLineItemLabel(item: InvoiceLineItem | string): string {
  if (typeof item === 'string') return item.trim();
  const name = (item.name || '').trim();
  if (!name) return '';
  return item.quantity && item.quantity !== 1 ? `${name} x${item.quantity}` : name;
}

function mapInvoiceRowToItem(row: InvoiceInboxRow): InvoiceInboxItem {
  const lineItems = parseItemsJson(row.items_json);
  const items = lineItems.map(formatLineItemLabel).filter(Boolean);
  return {
    id: row.id,
    invoiceNo: row.invoice_no,
    invoiceDate: row.invoice_date,
    sellerName: row.seller_name,
    amount: row.amount,
    items,
    lineItems,
    rawCsvLine: row.raw_csv_line,
    importedAt: row.imported_at,
    createdAt: row.created_at,
  };
}

async function handleInvoiceInbox(request: Request, env: Env, userId: string): Promise<Response> {
  const url = new URL(request.url);
  const includeImported = url.searchParams.get('includeImported') === '1';
  const serverTime = new Date().toISOString();

  const query = includeImported
    ? env.DB.prepare(
        `SELECT id, user_id, invoice_no, invoice_date, seller_name, amount, items_json, raw_csv_line, imported_at, created_at
         FROM invoice_inbox
         WHERE user_id = ?
         ORDER BY invoice_date DESC, created_at DESC`
      ).bind(userId)
    : env.DB.prepare(
        `SELECT id, user_id, invoice_no, invoice_date, seller_name, amount, items_json, raw_csv_line, imported_at, created_at
         FROM invoice_inbox
         WHERE user_id = ? AND imported_at IS NULL
         ORDER BY invoice_date DESC, created_at DESC`
      ).bind(userId);

  const result = await query.all<InvoiceInboxRow>();
  const invoices = (result.results ?? []).map(mapInvoiceRowToItem);

  console.log(
    `[worker/handleInvoiceInbox] Listed inbox - userId=${userId}, includeImported=${includeImported}, count=${invoices.length}`
  );
  const body: InvoiceInboxResponse = { invoices, serverTime };
  return jsonResponse(body, 200);
}

async function handleInvoiceAck(request: Request, env: Env, userId: string): Promise<Response> {
  const body = await readJsonBody<{ invoiceNos?: unknown }>(request);
  if (!Array.isArray(body?.invoiceNos)) {
    return jsonResponse({ error: 'Request body must include an "invoiceNos" array' }, 400);
  }

  const normalizedList: string[] = [];
  for (const raw of body.invoiceNos) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    normalizedList.push(normalizeInvoiceNo(trimmed) ?? trimmed.toUpperCase());
  }

  const uniqueNos = Array.from(new Set(normalizedList));
  const serverTime = new Date().toISOString();
  let acked = 0;

  for (const invoiceNo of uniqueNos) {
    const res = await env.DB.prepare(
      `UPDATE invoice_inbox
       SET imported_at = ?
       WHERE user_id = ? AND invoice_no = ? AND imported_at IS NULL`
    )
      .bind(serverTime, userId, invoiceNo)
      .run();
    acked += res.meta?.changes ?? 0;
  }

  console.log(
    `[worker/handleInvoiceAck] Acknowledged invoices - userId=${userId}, requested=${uniqueNos.length}, acked=${acked}`
  );
  const response: InvoiceAckResponse = { acked, invoiceNos: uniqueNos, serverTime };
  return jsonResponse(response, 200);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();

    try {
      if (method === 'GET' && path === '/health') {
        return withCors(
          jsonResponse({ ok: true, service: 'gemledger-sync', time: new Date().toISOString() }),
          corsHeaders
        );
      }

      if (method === 'POST' && path === '/auth/magic-link') {
        return withCors(await handleMagicLinkRequest(request, env), corsHeaders);
      }

      if (method === 'POST' && path === '/auth/verify') {
        return withCors(await handleMagicLinkVerify(request, env), corsHeaders);
      }

      if (method === 'POST' && path === '/auth/google') {
        return withCors(await handleGoogleAuth(request, env), corsHeaders);
      }

      if (method === 'GET' && path === '/auth/me') {
        return withCors(await handleMe(request, env), corsHeaders);
      }

      if (method === 'GET' && path === '/sync/pull') {
        const auth = await requireAuth(request, env);
        if ('error' in auth) return withCors(auth.error, corsHeaders);
        return withCors(await handleSyncPull(request, env, auth.user.id), corsHeaders);
      }

      if (method === 'POST' && path === '/sync/push') {
        const auth = await requireAuth(request, env);
        if ('error' in auth) return withCors(auth.error, corsHeaders);
        return withCors(await handleSyncPush(request, env, auth.user.id), corsHeaders);
      }

      if (method === 'GET' && path === '/invoices/inbox') {
        const auth = await requireAuth(request, env);
        if ('error' in auth) return withCors(auth.error, corsHeaders);
        return withCors(await handleInvoiceInbox(request, env, auth.user.id), corsHeaders);
      }

      if (method === 'POST' && path === '/invoices/ack') {
        const auth = await requireAuth(request, env);
        if ('error' in auth) return withCors(auth.error, corsHeaders);
        return withCors(await handleInvoiceAck(request, env, auth.user.id), corsHeaders);
      }

      return withCors(jsonResponse({ error: 'Not Found' }, 404), corsHeaders);
    } catch (err) {
      console.error(`[worker/fetch] Unhandled error - ${method} ${path} - ${String(err)}`);
      return withCors(jsonResponse({ error: 'Internal Server Error' }, 500), corsHeaders);
    }
  },

  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    const alias = parseRecipientLocalPart(message.to);
    if (!alias) {
      console.warn(`[worker/email] Invalid recipient address - to=${message.to}`);
      return;
    }

    const user = await env.DB.prepare('SELECT id, invoice_alias FROM users WHERE invoice_alias = ?')
      .bind(alias)
      .first<{ id: string; invoice_alias: string }>();

    if (!user) {
      console.warn(`[worker/email] No user matched alias - alias=${alias}`);
      return;
    }

    const rawBuffer = await new Response(message.raw).arrayBuffer();
    const rawEmail = new TextDecoder('utf-8', { fatal: false }).decode(rawBuffer);
    const parsedInvoices = parseInvoiceEmail(rawEmail);

    const nowIso = new Date().toISOString();
    let inserted = 0;
    let deduped = 0;
    let voidSkipped = 0;

    for (const inv of parsedInvoices) {
      if (inv.isVoid) {
        voidSkipped += 1;
        continue;
      }

      const result = await env.DB.prepare(
        `INSERT OR IGNORE INTO invoice_inbox
         (id, user_id, invoice_no, invoice_date, seller_name, amount, items_json, raw_csv_line, imported_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`
      )
        .bind(
          crypto.randomUUID(),
          user.id,
          inv.invoiceNo,
          inv.invoiceDate,
          inv.sellerName,
          inv.amount,
          JSON.stringify(inv.items),
          inv.rawCsvLine,
          nowIso
        )
        .run();

      if ((result.meta?.changes ?? 0) === 1) {
        inserted += 1;
      } else {
        deduped += 1;
      }
    }

    console.log(
      `[worker/email] Processed invoice email - alias=${alias}, userId=${user.id}, parsed=${parsedInvoices.length}, inserted=${inserted}, deduped=${deduped}, voidSkipped=${voidSkipped}`
    );
  },
};
