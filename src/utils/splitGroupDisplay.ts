import { CurrencyCode, ExchangeRates, Transaction } from '../types/ledger';
import { DateGroupedSection } from './analytics';
import { convertCurrency } from './currency';

export interface SplitGroupDisplayItem {
  kind: 'splitGroup';
  key: string;
  splitGroupId: string;
  date: string;
  time: string;
  items: Transaction[];
  title: string;
  subtitle: string;
  sharedNote: string;
  account: string;
  currency: string;
  isMixedCurrency: boolean;
  totalAmount: number;
  convertedTotalAmount: number;
  pendingCount: number;
  categories: string[];
}

export interface SingleDisplayItem {
  kind: 'single';
  key: string;
  transaction: Transaction;
}

export type LedgerDisplayRow = SingleDisplayItem | SplitGroupDisplayItem;

export interface DisplayDateSection {
  date: string;
  data: LedgerDisplayRow[];
}

const INVOICE_TOKEN_RE = /\b[A-Z]{2}[- ]?\d{8}\b/gi;

function stripInvoiceToken(text: string): string {
  return text.replace(INVOICE_TOKEN_RE, '').replace(/\s+/g, ' ').trim();
}

function deriveGroupTitle(items: Transaction[]): string {
  const names = items.map((it) => (it.name || '').trim()).filter(Boolean);
  if (names.length === items.length && new Set(names).size === 1) {
    return `${names[0]}（${items.length} 項）`;
  }

  const strippedNotes = items
    .map((it) => stripInvoiceToken(it.note || ''))
    .filter(Boolean);
  if (strippedNotes.length === items.length && new Set(strippedNotes).size === 1) {
    return `${strippedNotes[0]}（${items.length} 項）`;
  }

  const firstName = names[0] || '拆帳明細';
  return `${firstName} 等 ${items.length} 項`;
}

function deriveSharedNote(items: Transaction[], title: string): string {
  const notes = items.map((it) => (it.note || '').trim()).filter(Boolean);
  if (notes.length === items.length && new Set(notes).size === 1) {
    const identicalNote = notes[0];
    if (identicalNote && identicalNote !== title && !title.startsWith(identicalNote)) {
      return identicalNote;
    }
  }
  const invoiceNo = items.map((it) => (it.invoiceNo || '').trim()).find(Boolean);
  return invoiceNo ? `發票 ${invoiceNo}` : '';
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function buildSingleKey(tx: Transaction, index: number): string {
  if (tx.id !== undefined && tx.id !== null && String(tx.id).trim() !== '') {
    return `tx-${tx.id}`;
  }
  if (tx.rowNumber !== undefined) {
    return `row-${tx.rowNumber}`;
  }
  return `tx-idx-${tx.date}-${index}`;
}

export function groupTransactionsForDisplay(
  sections: DateGroupedSection[],
  baseCurrency: CurrencyCode | string = 'TWD',
  exchangeRates?: ExchangeRates | Record<string, number>,
): DisplayDateSection[] {
  const safeBaseCurrency = (baseCurrency || 'TWD').toUpperCase();

  return sections.map((section) => {
    const counts = new Map<string, number>();
    const buckets = new Map<string, Transaction[]>();

    for (const tx of section.data) {
      const gid = (tx.splitGroupId || '').trim();
      if (!gid) continue;
      counts.set(gid, (counts.get(gid) ?? 0) + 1);
      const list = buckets.get(gid);
      if (list) {
        list.push(tx);
      } else {
        buckets.set(gid, [tx]);
      }
    }

    const emitted = new Set<string>();
    const rows: LedgerDisplayRow[] = [];

    section.data.forEach((tx, index) => {
      const gid = (tx.splitGroupId || '').trim();
      if (!gid || (counts.get(gid) ?? 0) < 2) {
        rows.push({
          kind: 'single',
          key: buildSingleKey(tx, index),
          transaction: tx,
        });
        return;
      }

      if (emitted.has(gid)) return;
      emitted.add(gid);

      const items = buckets.get(gid) ?? [tx];
      const title = deriveGroupTitle(items);
      const sharedNote = deriveSharedNote(items, title);
      const accounts = Array.from(
        new Set(items.map((it) => (it.account || '').trim()).filter(Boolean)),
      );
      const account = accounts.length === 1 ? accounts[0] : '多帳戶';
      const categories = Array.from(
        new Set(items.map((it) => (it.category || '').trim()).filter(Boolean)),
      );
      const time = items.map((it) => (it.time || '').trim()).find(Boolean) || '';
      const subtitleParts: string[] = [];
      if (time) subtitleParts.push(time);
      if (categories.length > 0) subtitleParts.push(categories.join(' · '));
      const subtitle = subtitleParts.join(' · ');

      const currencies = Array.from(
        new Set(items.map((it) => (it.currency || safeBaseCurrency).toUpperCase())),
      );
      const convertedTotalAmount = round2(
        items.reduce(
          (sum, it) =>
            sum + convertCurrency(it.amount, it.currency, safeBaseCurrency, exchangeRates),
          0,
        ),
      );
      const isMixedCurrency = currencies.length > 1;
      const currency = isMixedCurrency ? safeBaseCurrency : currencies[0] || safeBaseCurrency;
      const totalAmount = isMixedCurrency
        ? convertedTotalAmount
        : round2(items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0));
      const pendingCount = items.filter((it) => it.reimbursementStatus === 'pending').length;

      rows.push({
        kind: 'splitGroup',
        key: `split-${section.date}-${gid}`,
        splitGroupId: gid,
        date: section.date,
        time,
        items,
        title,
        subtitle,
        sharedNote,
        account,
        currency,
        isMixedCurrency,
        totalAmount,
        convertedTotalAmount,
        pendingCount,
        categories,
      });
    });

    return {
      date: section.date,
      data: rows,
    };
  });
}
