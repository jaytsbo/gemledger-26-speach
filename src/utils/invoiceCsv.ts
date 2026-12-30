import type { Transaction, TransactionInput } from '../types/ledger';
import type { ParsedInvoiceRecord } from '../types/sync';
import { getLocalDateStr, isValidCalendarDate } from './dateTime';

const INVOICE_NO_REGEX = /\b([A-Za-z]{2})[-\s]?(\d{8})\b/;
const INVOICE_NO_GLOBAL_REGEX = /\b([A-Za-z]{2})[-\s]?(\d{8})\b/g;

/**
 * Normalize a Taiwan uniform invoice number into canonical `AB-12345678` format.
 */
export function normalizeInvoiceNo(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toUpperCase();
  const compact = trimmed.replace(/\s+/g, '');
  const exact = /^([A-Z]{2})-?(\d{8})$/.exec(compact);
  if (exact) {
    return `${exact[1]}-${exact[2]}`;
  }
  const match = INVOICE_NO_REGEX.exec(trimmed);
  if (match) {
    return `${match[1].toUpperCase()}-${match[2]}`;
  }
  return null;
}

/**
 * Normalize invoice dates: supports `YYYYMMDD`, ROC `YYYMMDD` / `YYY/MM/DD`, `YYYY/MM/DD`, `YYYY-MM-DD`.
 */
export function normalizeInvoiceDate(raw?: string | null, fallback: string = getLocalDateStr()): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;

  // Compact 8-digit Gregorian: 20261201
  const compact8 = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (compact8) {
    const candidate = `${compact8[1]}-${compact8[2]}-${compact8[3]}`;
    if (isValidCalendarDate(candidate)) return candidate;
  }

  // Compact 7-digit or 6-digit ROC: 1151201 -> 2026-12-01
  const rocCompact = /^(\d{2,3})(\d{2})(\d{2})$/.exec(trimmed);
  if (rocCompact) {
    const year = Number(rocCompact[1]) + 1911;
    const candidate = `${year}-${rocCompact[2]}-${rocCompact[3]}`;
    if (isValidCalendarDate(candidate)) return candidate;
  }

  // Separated Gregorian: 2026/12/01 or 2026-12-01
  const gregSep = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?:$|T|\s)/.exec(trimmed);
  if (gregSep) {
    const candidate = `${gregSep[1]}-${gregSep[2].padStart(2, '0')}-${gregSep[3].padStart(2, '0')}`;
    if (isValidCalendarDate(candidate)) return candidate;
  }

  // Separated ROC: 115/12/01 or 115-12-01
  const rocSep = /^(\d{2,3})[/.-](\d{1,2})[/.-](\d{1,2})(?:$|T|\s)/.exec(trimmed);
  if (rocSep) {
    const year = Number(rocSep[1]) + 1911;
    const candidate = `${year}-${rocSep[2].padStart(2, '0')}-${rocSep[3].padStart(2, '0')}`;
    if (isValidCalendarDate(candidate)) return candidate;
  }

  return fallback;
}

/**
 * Parse a single CSV/PSV line with RFC-4180 quoted field support.
 */
function splitDelimitedLine(line: string, delimiter: '|' | ','): string[] {
  const cells: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += ch;
    }
  }

  cells.push(cell.trim());
  return cells;
}

function parseNumericAmount(raw?: string): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[,$NT台幣元\s]/gi, '');
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function inferInvoiceCategory(sellerName: string, items: string[]): string {
  const haystack = `${sellerName} ${items.join(' ')}`.toLowerCase();

  if (
    /統一超商|7-eleven|7-11|全家|萊爾富|ok超商|全聯|家樂福|大潤發|好市多|costco|麥當勞|肯德基|摩斯|星巴克|starbucks|路易莎|louisa|五十嵐|50嵐|清心|迷客夏|可不可|便當|拉麵|餐飲|餐廳|食堂|牛肉麵|咖啡|早餐|午餐|晚餐|飲料|烘焙|麵包|foodpanda|ubereats|uber eats|food/.test(
      haystack,
    )
  ) {
    return '食';
  }
  if (
    /高鐵|台鐵|捷運|悠遊卡|一卡通|中油|台塑|加油|停車|和運|格上|uber|taxi|計程車|台灣大車隊|yoxi|交通|航空|機票|客運|bus|mrt/.test(
      haystack,
    )
  ) {
    return '行';
  }
  if (
    /電信|中華電信|遠傳|台灣大哥大|台電|電力|自來水|瓦斯|房租|管理費|特力屋|ikea|宜家|小北|寶雅|屈臣氏|康是美|日用品|家居|水電/.test(
      haystack,
    )
  ) {
    return '住';
  }
  if (
    /uniqlo|gu|zara|h&m|net|服飾|鞋|衣|褲|百貨|新光三越|遠東|sogo|微風|蝦皮|momo|pchome|nike|adidas/.test(
      haystack,
    )
  ) {
    return '衣';
  }
  if (
    /威秀|國賓|秀泰|電影|netflix|spotify|disney|steam|playstation|nintendo|ktv|錢櫃|好樂迪|旅遊|飯店|旅館|agoda|booking|klook|kkday|門票|遊樂/.test(
      haystack,
    )
  ) {
    return '育樂';
  }
  if (
    /誠品|博客來|金石堂|書店|書籍|課程|補習|學費|文具|墊腳石|hahow|udemy|學校/.test(
      haystack,
    )
  ) {
    return '學習費用';
  }
  if (
    /醫院|診所|藥局|藥妝|牙醫|眼科|掛號|健保|維他命|保健|醫療|pharmacy|clinic|hospital/.test(
      haystack,
    )
  ) {
    return '醫療/雜項';
  }

  return '其他';
}

const CARRIER_NOISE_REGEX = /^(手機條碼|悠遊卡|一卡通|信用卡|愛金卡|icash|載具|natural|m|d|開立|作廢|正常|已開立)$/i;

function isDateToken(raw: string): boolean {
  const s = raw.trim();
  return (
    /^\d{8}$/.test(s) ||
    /^\d{7}$/.test(s) ||
    /^\d{4}[/.-]\d{1,2}[/.-]\d{1,2}$/.test(s) ||
    /^\d{2,3}[/.-]\d{1,2}[/.-]\d{1,2}$/.test(s)
  );
}

/**
 * Detect whether a CSV/text payload is a Taiwan MOF e-Invoice export.
 */
export function isTaiwanInvoiceCsv(text: string): boolean {
  if (!text || !text.trim()) return false;
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;

  // 1. Classic MOF M|... / D|... or M,... / D,... record rows
  let hasMRow = false;
  let hasDRow = false;
  for (const line of lines.slice(0, 30)) {
    const firstPipe = /^["']?([MD])["']?\|/i.exec(line);
    const firstComma = /^["']?([MD])["']?,/i.exec(line);
    const marker = (firstPipe?.[1] || firstComma?.[1] || '').toUpperCase();
    if (marker === 'M') {
      const delim: '|' | ',' = firstPipe ? '|' : ',';
      const cols = splitDelimitedLine(line, delim);
      if (cols.length >= 4) {
        hasMRow = true;
      }
    } else if (marker === 'D') {
      hasDRow = true;
    }
  }
  if (hasMRow) return true;
  if (hasDRow && lines.some((l) => INVOICE_NO_REGEX.test(l))) return true;

  // 2. Tabular Taiwan e-invoice header detection (first 5 lines)
  const headerProbe = lines.slice(0, 5).join('\n');
  if (/發票號碼|載具名稱|載具號碼|開立日期/.test(headerProbe)) {
    return true;
  }

  return false;
}

function parseMofMasterDetail(lines: string[]): ParsedInvoiceRecord[] {
  const records: ParsedInvoiceRecord[] = [];
  const byInvoiceNo = new Map<string, ParsedInvoiceRecord>();
  let lastRecord: ParsedInvoiceRecord | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const pipeMatch = /^["']?([MD])["']?\|/i.exec(line);
    const commaMatch = !pipeMatch ? /^["']?([MD])["']?,/i.exec(line) : null;
    if (!pipeMatch && !commaMatch) continue;

    const marker = (pipeMatch?.[1] || commaMatch?.[1] || '').toUpperCase();
    const delimiter: '|' | ',' = pipeMatch ? '|' : ',';
    const cells = splitDelimitedLine(line, delimiter);

    if (marker === 'M') {
      // Skip void/cancelled invoices
      const statusCell = cells.find((c) => /作廢|註銷|void|cancel/i.test(c));
      if (statusCell) {
        console.log(`[invoiceCsv/parseTaiwanInvoiceCsv] SkipVoid - line=${line.slice(0, 48)}`);
        lastRecord = null;
        continue;
      }

      // Locate invoice number across cells
      let invoiceNo: string | null = null;
      let invoiceIdx = -1;
      for (let i = 1; i < cells.length; i += 1) {
        const candidate = normalizeInvoiceNo(cells[i]);
        if (candidate) {
          invoiceNo = candidate;
          invoiceIdx = i;
          break;
        }
      }
      if (!invoiceNo) continue;

      // Locate date cell
      let dateStr = '';
      let dateIdx = -1;
      for (let i = 1; i < cells.length; i += 1) {
        if (i === invoiceIdx) continue;
        if (isDateToken(cells[i])) {
          const normalized = normalizeInvoiceDate(cells[i], '');
          if (normalized) {
            dateStr = normalized;
            dateIdx = i;
            break;
          }
        }
      }
      if (!dateStr) dateStr = getLocalDateStr();

      // Locate amount (prefer numeric cell after invoiceIdx, fallback to last numeric cell that isn't 8-digit tax id)
      let amount = 0;
      let amountIdx = -1;
      for (let i = cells.length - 1; i >= 1; i -= 1) {
        if (i === invoiceIdx || i === dateIdx) continue;
        const rawCell = cells[i];
        // Skip 8-digit Taiwan seller tax ID (統編) before invoiceIdx
        if (i < invoiceIdx && /^\d{8}$/.test(rawCell)) continue;
        const num = parseNumericAmount(rawCell);
        if (num !== null) {
          amount = num;
          amountIdx = i;
          break;
        }
      }

      // Locate seller name (skip marker, invoice, date, amount, 8-digit tax id, carrier codes, noise)
      let sellerName = '';
      for (let i = 1; i < cells.length; i += 1) {
        if (i === invoiceIdx || i === dateIdx || i === amountIdx) continue;
        const val = cells[i].trim();
        if (!val) continue;
        if (/^\d{8}$/.test(val)) continue;
        if (/^\/[A-Z0-9.+\-]{7}$/i.test(val)) continue; // Mobile barcode carrier /AB12345
        if (CARRIER_NOISE_REGEX.test(val)) continue;
        if (/^-?\d+(?:\.\d+)?$/.test(val)) continue;
        sellerName = val;
        break;
      }

      const record: ParsedInvoiceRecord = {
        invoiceNo,
        date: dateStr,
        sellerName: sellerName || `發票 ${invoiceNo}`,
        amount: Math.abs(amount),
        items: [],
        category: inferInvoiceCategory(sellerName, []),
        rawLine: line,
      };

      const existing = byInvoiceNo.get(invoiceNo);
      if (existing) {
        if (record.amount > 0 && existing.amount === 0) existing.amount = record.amount;
        if (sellerName && existing.sellerName.startsWith('發票 ')) {
          existing.sellerName = sellerName;
        }
        lastRecord = existing;
      } else {
        byInvoiceNo.set(invoiceNo, record);
        records.push(record);
        lastRecord = record;
      }
      continue;
    }

    if (marker === 'D') {
      // Standard MOF D row: D|發票號碼|小計|品名 (or D|發票號碼|品名|數量|單價|小計 or D|小計|品名)
      let target: ParsedInvoiceRecord | null = lastRecord;
      let invoiceIdx = -1;
      for (let i = 1; i < cells.length; i += 1) {
        const candidate = normalizeInvoiceNo(cells[i]);
        if (candidate) {
          invoiceIdx = i;
          target = byInvoiceNo.get(candidate) ?? target;
          break;
        }
      }
      if (!target) continue;

      let itemName = '';
      let itemAmount = 0;

      for (let i = 1; i < cells.length; i += 1) {
        if (i === invoiceIdx) continue;
        const val = cells[i].trim();
        if (!val) continue;
        const num = parseNumericAmount(val);
        if (num !== null && itemAmount === 0) {
          itemAmount = num;
        } else if (num === null && !itemName) {
          itemName = val;
        }
      }

      if (itemName) {
        target.items.push(itemName);
      }
      if (target.amount === 0 && itemAmount > 0) {
        target.amount += Math.abs(itemAmount);
      }
      target.category = inferInvoiceCategory(target.sellerName, target.items);
    }
  }

  return records;
}

function parseTabularInvoiceCsv(lines: string[]): ParsedInvoiceRecord[] {
  const delimiter: '|' | ',' = lines[0].includes('|') && !lines[0].includes(',') ? '|' : ',';
  const rows = lines.map((l) => splitDelimitedLine(l, delimiter));
  if (rows.length < 2) return [];

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rows.length, 5); i += 1) {
    const joined = rows[i].join('|');
    if (/發票號碼|開立日期/.test(joined)) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) return [];

  const headers = rows[headerIdx].map((h) => h.trim().toLowerCase());
  const findCol = (patterns: RegExp[]) =>
    headers.findIndex((h) => patterns.some((p) => p.test(h)));

  const colInv = findCol([/發票號碼/, /invoice/]);
  const colDate = findCol([/開立日期/, /發票日期/, /消費日期/, /日期/, /date/]);
  const colSeller = findCol([/賣方名稱/, /商店名稱/, /商店/, /店家/, /賣方/, /seller/, /merchant/]);
  const colAmount = findCol([/總金額/, /消費金額/, /發票金額/, /金額/, /總計/, /amount/, /total/]);
  const colItem = findCol([/品名/, /明細/, /項目/, /item/]);

  const byNo = new Map<string, ParsedInvoiceRecord>();
  const ordered: ParsedInvoiceRecord[] = [];

  for (const row of rows.slice(headerIdx + 1)) {
    const invNo = normalizeInvoiceNo(colInv >= 0 ? row[colInv] : row.join(' '));
    if (!invNo) continue;

    const date = normalizeInvoiceDate(colDate >= 0 ? row[colDate] : '');
    const seller = (colSeller >= 0 ? row[colSeller] : '').trim();
    const amt = parseNumericAmount(colAmount >= 0 ? row[colAmount] : '') ?? 0;
    const item = (colItem >= 0 ? row[colItem] : '').trim();

    const existing = byNo.get(invNo);
    if (existing) {
      if (item && !existing.items.includes(item)) existing.items.push(item);
      if (existing.amount === 0 && amt > 0) existing.amount = Math.abs(amt);
      existing.category = inferInvoiceCategory(existing.sellerName, existing.items);
    } else {
      const items = item ? [item] : [];
      const rec: ParsedInvoiceRecord = {
        invoiceNo: invNo,
        date,
        sellerName: seller || `發票 ${invNo}`,
        amount: Math.abs(amt),
        items,
        category: inferInvoiceCategory(seller, items),
        rawLine: row.join(delimiter),
      };
      byNo.set(invNo, rec);
      ordered.push(rec);
    }
  }

  return ordered;
}

/**
 * Parse Taiwan MOF e-Invoice CSV (supports `M|`/`D|`, `M,`/`D,`, and tabular e-Invoice CSVs).
 */
export function parseTaiwanInvoiceCsv(text: string): ParsedInvoiceRecord[] {
  const cleaned = (text || '').replace(/^\uFEFF/, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const hasMasterMarker = lines.some((l) => /^["']?M["']?[|,]/i.test(l));
  const records = hasMasterMarker
    ? parseMofMasterDetail(lines)
    : parseTabularInvoiceCsv(lines);

  console.log(
    `[invoiceCsv/parseTaiwanInvoiceCsv] Parsed - format=${hasMasterMarker ? 'MOF_MD' : 'TABULAR'}, count=${records.length}`,
  );
  return records;
}

/**
 * Convert a parsed Taiwan e-Invoice into a `TransactionInput` expense entry.
 */
export function invoiceToTransactionInput(
  invoice: ParsedInvoiceRecord,
  defaultAccount: string = '悠遊卡',
): TransactionInput {
  const normalizedNo = normalizeInvoiceNo(invoice.invoiceNo) ?? invoice.invoiceNo.trim().toUpperCase();
  const itemsSummary =
    invoice.items && invoice.items.length > 0 ? invoice.items.slice(0, 6).join('、') : '';
  const noteParts = [`發票 ${normalizedNo}`];
  if (itemsSummary) {
    noteParts.push(itemsSummary);
  }

  return {
    date: normalizeInvoiceDate(invoice.date),
    time: '00:00',
    account: defaultAccount,
    name: (invoice.sellerName || '').trim() || `電子發票 ${normalizedNo}`,
    category: invoice.category || '其他',
    currency: 'TWD',
    amount: -Math.abs(Number(invoice.amount) || 0),
    note: noteParts.join('｜'),
    invoiceNo: normalizedNo,
  };
}

function collectExistingInvoiceNos(existingTransactions: Transaction[]): Set<string> {
  const set = new Set<string>();
  for (const tx of existingTransactions) {
    const direct = normalizeInvoiceNo(tx.invoiceNo);
    if (direct) set.add(direct);

    if (tx.note) {
      INVOICE_NO_GLOBAL_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = INVOICE_NO_GLOBAL_REGEX.exec(tx.note)) !== null) {
        set.add(`${match[1].toUpperCase()}-${match[2]}`);
      }
    }
  }
  return set;
}

/**
 * Filter out invoices that already exist in transactions (by `tx.invoiceNo` or `tx.note`)
 * or appear more than once within the incoming list.
 */
export function dedupeInvoicesAgainstTransactions(
  invoices: ParsedInvoiceRecord[],
  existingTransactions: Transaction[],
): { fresh: ParsedInvoiceRecord[]; skippedCount: number } {
  const seen = collectExistingInvoiceNos(existingTransactions);
  const fresh: ParsedInvoiceRecord[] = [];
  let skippedCount = 0;

  for (const inv of invoices) {
    const normalizedNo = normalizeInvoiceNo(inv.invoiceNo) ?? inv.invoiceNo.trim().toUpperCase();
    if (!normalizedNo) {
      skippedCount += 1;
      continue;
    }
    if (seen.has(normalizedNo)) {
      skippedCount += 1;
      continue;
    }
    seen.add(normalizedNo);
    fresh.push({ ...inv, invoiceNo: normalizedNo });
  }

  console.log(
    `[invoiceCsv/dedupeInvoicesAgainstTransactions] Done - input=${invoices.length}, fresh=${fresh.length}, skipped=${skippedCount}`,
  );
  return { fresh, skippedCount };
}
