/**
 * Pure MIME + Taiwan MOF e-Invoice CSV Parser.
 * Zero Node-only imports — runs identically in Cloudflare Workers and Node/tsx.
 */
import type { InvoiceLineItem, ParsedInvoice } from './types';

const INVOICE_NO_PATTERN = /^[A-Z]{2}-?\d{8}$/i;
const VOID_KEYWORDS = ['作廢', 'VOID', 'CANCEL'];

// ---------------------------------------------------------------------------
// Text & Transfer-Encoding Decoders
// ---------------------------------------------------------------------------

function parseCharsetFromContentType(contentType: string): string {
  const match = /charset\s*=\s*"?([^";\s]+)"?/i.exec(contentType);
  return match ? match[1].trim().toLowerCase() : 'utf-8';
}

function decodeBytes(bytes: Uint8Array, preferredCharset = 'utf-8'): string {
  const normalizedCharset = preferredCharset.replace(/[^a-z0-9_-]/g, '');
  if (normalizedCharset && normalizedCharset !== 'utf-8' && normalizedCharset !== 'utf8') {
    try {
      return new TextDecoder(normalizedCharset).decode(bytes);
    } catch {
      // Fallback below if runtime lacks charset decoder.
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('big5').decode(bytes);
    } catch {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  }
}

function decodeBase64(input: string, charset: string): string {
  const cleaned = input.replace(/\s+/g, '');
  if (!cleaned) return '';
  try {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return decodeBytes(bytes, charset);
  } catch {
    console.warn('[invoiceEmailParser/decodeBase64] Failed to decode base64 payload');
    return '';
  }
}

function decodeQuotedPrintable(input: string, charset: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];

  for (let i = 0; i < unfolded.length; i += 1) {
    const ch = unfolded[i];
    if (ch === '=' && i + 2 < unfolded.length) {
      const hex = unfolded.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    const code = unfolded.charCodeAt(i);
    if (code <= 0xff) {
      bytes.push(code);
    } else {
      const encoded = new TextEncoder().encode(ch);
      for (const b of encoded) bytes.push(b);
    }
  }

  return decodeBytes(new Uint8Array(bytes), charset);
}

function decodeBodyByEncoding(body: string, encoding: string, contentType: string): string {
  const charset = parseCharsetFromContentType(contentType);
  const enc = encoding.trim().toLowerCase();
  if (enc === 'base64') {
    return decodeBase64(body, charset);
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintable(body, charset);
  }
  return body;
}

// ---------------------------------------------------------------------------
// MIME Multipart Extractor
// ---------------------------------------------------------------------------

function splitHeadersAndBody(rawPart: string): { headers: Map<string, string>; body: string } {
  const normalized = rawPart.replace(/^\r?\n/, '');
  const match = /\r?\n\r?\n/.exec(normalized);
  if (!match) {
    return { headers: new Map(), body: normalized };
  }

  const rawHeaders = normalized.slice(0, match.index).replace(/\r?\n[ \t]+/g, ' ');
  const body = normalized.slice(match.index + match[0].length);
  const headers = new Map<string, string>();

  for (const line of rawHeaders.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (headers.has(key)) {
      headers.set(key, `${headers.get(key)}; ${val}`);
    } else {
      headers.set(key, val);
    }
  }

  return { headers, body };
}

function extractBoundary(contentType: string): string | null {
  const match = /boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  return match ? (match[1] ?? match[2] ?? null) : null;
}

function hasMofRows(text: string): boolean {
  return /(^|\r?\n)\s*M[|,]/m.test(text);
}

function isCandidateCsvPart(contentType: string, contentDisposition: string): boolean {
  const ct = contentType.toLowerCase();
  const cd = contentDisposition.toLowerCase();
  if (
    ct.includes('text/csv') ||
    ct.includes('application/csv') ||
    ct.includes('application/vnd.ms-excel')
  ) {
    return true;
  }
  if (/filename\*?=\s*"?[^";\r\n]*\.csv"?/i.test(cd) || /name=\s*"?[^";\r\n]*\.csv"?/i.test(ct)) {
    return true;
  }
  return false;
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/**
 * Extracts decoded CSV text parts from a raw RFC-5322 email (including nested MIME multiparts,
 * base64 CSV attachments, quoted-printable text, and inline MOF CSV bodies).
 */
export function extractCsvPartsFromRawEmail(rawEmail: string): string[] {
  if (!rawEmail) return [];
  const csvParts: string[] = [];

  const visitPart = (rawPart: string): void => {
    const { headers, body } = splitHeadersAndBody(rawPart);
    const contentType = headers.get('content-type') ?? 'text/plain; charset=utf-8';
    const contentDisposition = headers.get('content-disposition') ?? '';
    const transferEncoding = headers.get('content-transfer-encoding') ?? '';

    const boundary = extractBoundary(contentType);
    if (boundary && /multipart\//i.test(contentType)) {
      const marker = `--${boundary}`;
      const segments = body.split(marker);
      for (let i = 1; i < segments.length; i += 1) {
        const segment = segments[i];
        if (segment.startsWith('--')) break; // closing boundary
        const trimmed = segment.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
        if (trimmed.length > 0) {
          visitPart(trimmed);
        }
      }
      return;
    }

    const decoded = stripBom(decodeBodyByEncoding(body, transferEncoding, contentType)).trim();
    if (!decoded) return;

    if (isCandidateCsvPart(contentType, contentDisposition)) {
      csvParts.push(decoded);
      return;
    }

    // Fallback: inline MOF CSV inside text/plain or unnamed octet-stream attachment.
    if (hasMofRows(decoded)) {
      csvParts.push(decoded);
    }
  };

  visitPart(rawEmail);

  // If raw email has no headers at all (e.g. caller passed plain CSV directly), keep it.
  if (csvParts.length === 0 && hasMofRows(stripBom(rawEmail))) {
    csvParts.push(stripBom(rawEmail).trim());
  }

  console.log(`[invoiceEmailParser/extractCsvPartsFromRawEmail] Extracted parts - count=${csvParts.length}`);
  return csvParts;
}

// ---------------------------------------------------------------------------
// Taiwan MOF e-Invoice CSV Parser (M| header / D| detail)
// ---------------------------------------------------------------------------

export function normalizeInvoiceNo(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!INVOICE_NO_PATTERN.test(cleaned)) return null;
  if (cleaned.includes('-')) return cleaned;
  return `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
}

export function normalizeInvoiceDate(raw: string): string {
  const trimmed = raw.trim();
  // YYYYMMDD
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  // ROC YYYMMDD (e.g. 1150115 -> 2026-01-15)
  if (/^\d{7}$/.test(trimmed)) {
    const year = Number(trimmed.slice(0, 3)) + 1911;
    return `${year}-${trimmed.slice(3, 5)}-${trimmed.slice(5, 7)}`;
  }
  // YYYY/MM/DD or YYYY-MM-DD
  const slashMatch = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(trimmed);
  if (slashMatch) {
    return `${slashMatch[1]}-${slashMatch[2].padStart(2, '0')}-${slashMatch[3].padStart(2, '0')}`;
  }
  // ROC YYY/MM/DD
  const rocSlashMatch = /^(\d{2,3})[/-](\d{1,2})[/-](\d{1,2})/.exec(trimmed);
  if (rocSlashMatch) {
    const year = Number(rocSlashMatch[1]) + 1911;
    return `${year}-${rocSlashMatch[2].padStart(2, '0')}-${rocSlashMatch[3].padStart(2, '0')}`;
  }
  return trimmed;
}

function parseNumberSafe(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[,\s$NT]/gi, '').trim();
  if (!cleaned) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
}

function splitCsvLine(line: string, delimiter: '|' | ','): string[] {
  if (delimiter === '|') {
    return line.split('|').map((col) => col.trim().replace(/^"|"$/g, ''));
  }

  // RFC-4180 comma splitting with quoted field support.
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current.trim());
  return fields;
}

function detectDelimiter(lines: string[]): '|' | ',' {
  let pipeScore = 0;
  let commaScore = 0;
  for (const line of lines) {
    if (/^[MD]\|/.test(line)) pipeScore += 2;
    else if (/^[MD],/.test(line)) commaScore += 2;
    else {
      pipeScore += line.includes('|') ? 1 : 0;
      commaScore += line.includes(',') ? 1 : 0;
    }
  }
  return pipeScore >= commaScore ? '|' : ',';
}

function isVoidLine(cols: string[]): boolean {
  return cols.some((col) => {
    const upper = col.toUpperCase();
    return VOID_KEYWORDS.some((kw) => upper.includes(kw));
  });
}

function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Parses Taiwan MOF carrier CSV text containing `M|...` (master/header) and
 * `D|...` (detail/line item) rows. Handles pipe/comma delimiters, negative
 * discounts/allowances, void invoices, line-item summation fallback, and
 * strict deduplication by normalized `invoiceNo`.
 */
export function parseMofInvoiceCsvText(csvText: string): ParsedInvoice[] {
  const cleaned = stripBom(csvText).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines);
  const byInvoiceNo = new Map<string, ParsedInvoice>();
  const duplicateHeaders = new Set<string>();
  const orphanDetails = new Map<string, InvoiceLineItem[]>();
  let currentInvoiceNo: string | null = null;

  for (const line of lines) {
    const cols = splitCsvLine(line, delimiter);
    const rowType = (cols[0] ?? '').toUpperCase();

    if (rowType === 'M') {
      // Standard MOF layout:
      // M|carrierType|carrierNo|invoiceDate|sellerTaxId|sellerName|invoiceNo|amount|status|...
      let invoiceNo: string | null = null;
      let invoiceNoIdx = -1;

      if (cols[6]) {
        const candidate = normalizeInvoiceNo(cols[6]);
        if (candidate) {
          invoiceNo = candidate;
          invoiceNoIdx = 6;
        }
      }
      if (!invoiceNo) {
        for (let i = 1; i < cols.length; i += 1) {
          const candidate = normalizeInvoiceNo(cols[i]);
          if (candidate) {
            invoiceNo = candidate;
            invoiceNoIdx = i;
            break;
          }
        }
      }

      if (!invoiceNo) continue;

      currentInvoiceNo = invoiceNo;
      if (byInvoiceNo.has(invoiceNo)) {
        duplicateHeaders.add(invoiceNo);
        continue;
      }

      const rawDate = cols[3] || cols[2] || '';
      const sellerName =
        (cols[5] && !/^\d{8}$/.test(cols[5]) ? cols[5] : '') ||
        (cols[4] && !/^\d{8}$/.test(cols[4]) ? cols[4] : '') ||
        '未知商家';
      const amountColIdx = invoiceNoIdx >= 0 && cols[invoiceNoIdx + 1] !== undefined ? invoiceNoIdx + 1 : 7;
      const parsedAmount = parseNumberSafe(cols[amountColIdx]);
      const isVoid = isVoidLine(cols);

      const pendingDetails = orphanDetails.get(invoiceNo) ?? [];
      orphanDetails.delete(invoiceNo);

      byInvoiceNo.set(invoiceNo, {
        invoiceNo,
        invoiceDate: normalizeInvoiceDate(rawDate),
        sellerName,
        amount: isVoid ? 0 : roundAmount(parsedAmount),
        items: pendingDetails,
        rawCsvLine: line,
        ...(isVoid ? { isVoid: true } : {}),
      });
      continue;
    }

    if (rowType === 'D') {
      // Standard MOF detail layout: D|invoiceNo|amount|itemName
      // Extended detail layout:     D|invoiceNo|seq|itemName|qty|unitPrice|amount
      const detailInvoiceNo = normalizeInvoiceNo(cols[1] ?? '') ?? currentInvoiceNo;
      if (!detailInvoiceNo) continue;

      // Skip detail rows belonging to a duplicate header so items aren't double-counted.
      if (duplicateHeaders.has(detailInvoiceNo)) continue;

      let item: InvoiceLineItem;
      if (cols.length >= 7) {
        const name = cols[3] || '品項';
        const quantity = parseNumberSafe(cols[4]) || 1;
        const unitPrice = parseNumberSafe(cols[5]);
        const amount = parseNumberSafe(cols[6]);
        item = { name, quantity, unitPrice, amount: roundAmount(amount) };
      } else {
        const name = cols[3] || cols[2] || '品項';
        const amount = parseNumberSafe(cols[2]);
        item = { name, quantity: 1, amount: roundAmount(amount) };
      }

      const target = byInvoiceNo.get(detailInvoiceNo);
      if (target) {
        target.items.push(item);
      } else {
        const list = orphanDetails.get(detailInvoiceNo) ?? [];
        list.push(item);
        orphanDetails.set(detailInvoiceNo, list);
      }
    }
  }

  const parsed: ParsedInvoice[] = [];
  for (const invoice of byInvoiceNo.values()) {
    if (!invoice.isVoid && invoice.items.length > 0) {
      const lineSum = roundAmount(invoice.items.reduce((sum, item) => sum + item.amount, 0));
      // Use summed line items if the header amount was absent/zero while details are non-zero.
      if (invoice.amount === 0 && lineSum !== 0) {
        invoice.amount = lineSum;
      }
    }
    parsed.push(invoice);
  }

  console.log(
    `[invoiceEmailParser/parseMofInvoiceCsvText] Parsed CSV - delimiter="${delimiter}", lines=${lines.length}, invoices=${parsed.length}, dupHeaders=${duplicateHeaders.size}`
  );
  return parsed;
}

/**
 * Full email-to-invoice pipeline: extracts all CSV parts (MIME/base64/QP/inline),
 * parses MOF `M`/`D` records, and deduplicates across all parts by `invoiceNo`.
 */
export function parseInvoiceEmail(rawEmail: string): ParsedInvoice[] {
  const parts = extractCsvPartsFromRawEmail(rawEmail);
  const deduped = new Map<string, ParsedInvoice>();

  for (const part of parts) {
    const invoices = parseMofInvoiceCsvText(part);
    for (const inv of invoices) {
      if (!deduped.has(inv.invoiceNo)) {
        deduped.set(inv.invoiceNo, inv);
      }
    }
  }

  const results = Array.from(deduped.values());
  console.log(
    `[invoiceEmailParser/parseInvoiceEmail] Completed - parts=${parts.length}, uniqueInvoices=${results.length}`
  );
  return results;
}
