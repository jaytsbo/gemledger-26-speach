import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CLOUD_SYNC_CONFIG_KEY,
  loadCloudSyncConfig,
  resolveSyncConflict,
  saveCloudSyncConfig,
  syncTransactionsEncrypted,
} from '../src/services/cloudSyncService';
import { decryptJson, encryptJson } from '../src/services/e2eCrypto';
import type { Transaction } from '../src/types/ledger';
import type { CloudSyncConfig, EncryptedSyncRecord, SyncConflictItem } from '../src/types/sync';
import { parseCsvTransactions } from '../src/utils/csvImport';
import {
  dedupeInvoicesAgainstTransactions,
  invoiceToTransactionInput,
  isTaiwanInvoiceCsv,
  normalizeInvoiceDate,
  normalizeInvoiceNo,
  parseTaiwanInvoiceCsv,
} from '../src/utils/invoiceCsv';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    get length() {
      return store.size;
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

const SAMPLE_TX: Transaction = {
  id: 'tx-001',
  date: '2026-12-30',
  time: '12:30',
  account: '永豐銀行',
  name: '秘密豚骨拉麵與溫泉蛋',
  category: '食',
  currency: 'TWD',
  amount: -320,
  note: '發票 AB-12345678｜加麵不加價',
  invoiceNo: 'AB-12345678',
  tags: ['台北', '午餐'],
  updatedAt: '2026-12-30T04:30:00.000Z',
};

describe('e2eCrypto (Web Crypto AES-256-GCM + PBKDF2)', () => {
  it('round-trips a Unicode Traditional Chinese transaction with unique IV and salt per call', async () => {
    const pass = '超級機密密碼-GemLedger-2026!';
    const enc1 = await encryptJson(SAMPLE_TX, pass);
    const enc2 = await encryptJson(SAMPLE_TX, pass);

    assert.ok(enc1.ciphertext.length > 0);
    assert.ok(enc1.iv.length > 0);
    assert.ok(enc1.salt.length > 0);

    // Must NOT contain plaintext
    assert.equal(enc1.ciphertext.includes('豚骨拉麵'), false);
    // Unique salt & IV per call
    assert.notEqual(enc1.salt, enc2.salt);
    assert.notEqual(enc1.iv, enc2.iv);
    assert.notEqual(enc1.ciphertext, enc2.ciphertext);

    const dec1 = await decryptJson<Transaction>(enc1, pass);
    const dec2 = await decryptJson<Transaction>(enc2, pass);
    assert.deepEqual(dec1, SAMPLE_TX);
    assert.deepEqual(dec2, SAMPLE_TX);
  });

  it('throws clear error on wrong passphrase', async () => {
    const enc = await encryptJson(SAMPLE_TX, 'correct-horse-battery');
    await assert.rejects(
      () => decryptJson(enc, 'wrong-passphrase'),
      /解密失敗|密碼錯誤/,
    );
  });

  it('throws clear error on tampered ciphertext', async () => {
    const enc = await encryptJson(SAMPLE_TX, 'correct-horse-battery');
    // Flip a character near the middle of the base64 ciphertext
    const mid = Math.floor(enc.ciphertext.length / 2);
    const replacement = enc.ciphertext[mid] === 'A' ? 'B' : 'A';
    const tampered = {
      ...enc,
      ciphertext:
        enc.ciphertext.slice(0, mid) + replacement + enc.ciphertext.slice(mid + 1),
    };
    await assert.rejects(
      () => decryptJson(tampered, 'correct-horse-battery'),
      /解密失敗|竄改/,
    );
  });
});

describe('invoiceCsv (Taiwan MOF e-Invoice CSV Parser)', () => {
  it('detects MOF M|/D|, M,/D,, and tabular invoice headers without false positives', () => {
    assert.equal(
      isTaiwanInvoiceCsv('M|手機條碼|/AB12345|20261201|12345678|統一超商|AB12345678|125|開立'),
      true,
    );
    assert.equal(
      isTaiwanInvoiceCsv('M,20261201,CD12345678,"全家便利商店, 信義店",165'),
      true,
    );
    assert.equal(
      isTaiwanInvoiceCsv('發票號碼,開立日期,賣方名稱,金額\nAB-12345678,2026-12-01,星巴克,155'),
      true,
    );
    assert.equal(
      isTaiwanInvoiceCsv('日期,時間,帳戶,項目名稱,分類,幣別,金額,備註\n2026-12-01,12:00,現金,午餐,食,TWD,-100,'),
      false,
    );
  });

  it('normalizes invoice numbers and Gregorian/ROC dates', () => {
    assert.equal(normalizeInvoiceNo('ab12345678'), 'AB-12345678');
    assert.equal(normalizeInvoiceNo('EF 87654321'), 'EF-87654321');
    assert.equal(normalizeInvoiceDate('20261205'), '2026-12-05');
    assert.equal(normalizeInvoiceDate('1151205'), '2026-12-05');
    assert.equal(normalizeInvoiceDate('115/03/28'), '2026-03-28');
  });

  it('parses MOF pipe-delimited M|/D| multi-item rows and skips void invoices', () => {
    const mof = [
      'M|手機條碼|/ABC1234|20261201|22555003|統一超商股份有限公司|ab12345678|145|開立',
      'D|ab12345678|85|經典大杯拿鐵',
      'D|ab12345678|60|御飯糰鮭魚',
      'M|手機條碼|/ABC1234|20261202|87654321|作廢商店|ZZ99999999|999|作廢',
      'D|ZZ99999999|999|已作廢商品',
      'M|悠遊卡|20261203|11223344|台灣高鐵|CD87654321|1490|開立',
      'D|CD87654321|1490|標準車廂台北左營',
    ].join('\n');

    const records = parseTaiwanInvoiceCsv(mof);
    assert.equal(records.length, 2);

    assert.equal(records[0].invoiceNo, 'AB-12345678');
    assert.equal(records[0].date, '2026-12-01');
    assert.equal(records[0].sellerName, '統一超商股份有限公司');
    assert.equal(records[0].amount, 145);
    assert.equal(records[0].category, '食');
    assert.deepEqual(records[0].items, ['經典大杯拿鐵', '御飯糰鮭魚']);

    assert.equal(records[1].invoiceNo, 'CD-87654321');
    assert.equal(records[1].date, '2026-12-03');
    assert.equal(records[1].category, '行');
    assert.equal(records[1].amount, 1490);

    const txInput = invoiceToTransactionInput(records[0], 'LINE Pay');
    assert.equal(txInput.amount, -145);
    assert.equal(txInput.account, 'LINE Pay');
    assert.equal(txInput.invoiceNo, 'AB-12345678');
    assert.ok(txInput.note?.includes('經典大杯拿鐵'));
    assert.ok(txInput.note?.includes('御飯糰鮭魚'));
  });

  it('parses MOF comma-delimited M,/D, with quoted fields and integrates with parseCsvTransactions', () => {
    const csv = [
      'M,20261210,EF11223344,"星巴克, 忠孝門市",310',
      'D,EF11223344,160,"那堤, 特大杯"',
      'D,EF11223344,150,藍莓貝果',
    ].join('\n');

    const records = parseTaiwanInvoiceCsv(csv);
    assert.equal(records.length, 1);
    assert.equal(records[0].invoiceNo, 'EF-11223344');
    assert.equal(records[0].date, '2026-12-10');
    assert.equal(records[0].sellerName, '星巴克, 忠孝門市');
    assert.equal(records[0].amount, 310);
    assert.equal(records[0].category, '食');
    assert.deepEqual(records[0].items, ['那堤, 特大杯', '藍莓貝果']);

    // Verify auto-detection inside csvImport.parseCsvTransactions
    const drafts = parseCsvTransactions(csv);
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].invoiceNo, 'EF-11223344');
    assert.equal(drafts[0].amount, -310);
    assert.equal(drafts[0].category, '食');
  });

  it('deduplicates invoices against tx.invoiceNo, tx.note, and incoming duplicates', () => {
    const existing: Transaction[] = [
      {
        id: '1',
        date: '2026-12-01',
        time: '00:00',
        account: '悠遊卡',
        name: '7-11',
        category: '食',
        currency: 'TWD',
        amount: -100,
        note: '早餐',
        invoiceNo: 'AA-11111111',
      },
      {
        id: '2',
        date: '2026-12-02',
        time: '00:00',
        account: '現金',
        name: '全家',
        category: '食',
        currency: 'TWD',
        amount: -80,
        note: '電子發票 BB22222222 茶葉蛋',
      },
    ];

    const incoming = [
      { invoiceNo: 'aa11111111', date: '2026-12-01', sellerName: '7-11', amount: 100, items: [], category: '食', rawLine: '' },
      { invoiceNo: 'BB-22222222', date: '2026-12-02', sellerName: '全家', amount: 80, items: [], category: '食', rawLine: '' },
      { invoiceNo: 'CC-33333333', date: '2026-12-03', sellerName: '全聯', amount: 250, items: [], category: '食', rawLine: '' },
      { invoiceNo: 'cc-33333333', date: '2026-12-03', sellerName: '全聯', amount: 250, items: [], category: '食', rawLine: '' },
    ];

    const result = dedupeInvoicesAgainstTransactions(incoming, existing);
    assert.equal(result.fresh.length, 1);
    assert.equal(result.fresh[0].invoiceNo, 'CC-33333333');
    assert.equal(result.skippedCount, 3);
  });
});

describe('cloudSyncService (encrypted sync & conflict resolver)', () => {
  it('never persists passphrase in localStorage config', () => {
    installMockLocalStorage();
    const cfg = {
      workerUrl: 'https://sync.example.com/',
      email: 'user@example.com',
      userId: 'u-1',
      token: 'jwt-token',
      invoiceAlias: 'inv-abc123',
      invoiceDomain: 'gemledger.app',
      passphrase: 'SHOULD_NEVER_BE_STORED',
    } as CloudSyncConfig & { passphrase: string };

    saveCloudSyncConfig(cfg);
    const raw = globalThis.localStorage.getItem(CLOUD_SYNC_CONFIG_KEY) ?? '';
    assert.equal(raw.includes('SHOULD_NEVER_BE_STORED'), false);

    const loaded = loadCloudSyncConfig();
    assert.equal(loaded?.workerUrl, 'https://sync.example.com');
    assert.equal(loaded?.invoiceAlias, 'inv-abc123');
  });

  it('resolves conflicts with keep_local, keep_remote, and keep_both (distinct IDs)', () => {
    const localTx: Transaction = { ...SAMPLE_TX, name: '本機修改版', amount: -300 };
    const remoteTx: Transaction = { ...SAMPLE_TX, name: '雲端修改版', amount: -350 };
    const conflict: SyncConflictItem = {
      recordId: String(SAMPLE_TX.id),
      localTx,
      remoteTx,
      remoteVersion: 3,
    };

    const keepLocal = resolveSyncConflict(conflict, 'keep_local');
    assert.equal(keepLocal.resolvedRecordId, 'tx-001');
    assert.equal(keepLocal.toUpsert.length, 1);
    assert.equal(keepLocal.toUpsert[0].name, '本機修改版');

    const keepRemote = resolveSyncConflict(conflict, 'keep_remote');
    assert.equal(keepRemote.resolvedRecordId, 'tx-001');
    assert.equal(keepRemote.toUpsert.length, 1);
    assert.equal(keepRemote.toUpsert[0].name, '雲端修改版');

    const keepBoth = resolveSyncConflict(conflict, 'keep_both');
    assert.equal(keepBoth.resolvedRecordId, 'tx-001');
    assert.equal(keepBoth.toUpsert.length, 2);
    assert.equal(keepBoth.toUpsert[0].id, 'tx-001');
    assert.notEqual(keepBoth.toUpsert[1].id, 'tx-001');
    assert.equal(keepBoth.toUpsert[1].name, '雲端修改版');
    assert.ok(keepBoth.toUpsert[1].note.includes('雲端衝突保留'));
  });

  it('encrypts wire payload (no plaintext leak) and round-trips conflict & pulled records via mocked fetch', async () => {
    const passphrase = 'sync-test-passphrase-2026';
    const config: CloudSyncConfig = {
      workerUrl: 'https://sync.example.workers.dev',
      email: 'alice@example.com',
      userId: 'u-alice',
      token: 'tok-abc',
      invoiceAlias: 'inv-alice',
      invoiceDomain: 'gemledger.app',
      lastSyncedAt: '2026-12-29T00:00:00.000Z',
    };

    const conflictTxLocal: Transaction = {
      ...SAMPLE_TX,
      id: 'tx-conflict',
      name: '秘密牛肉麵-本機',
      amount: -220,
    };
    const conflictTxRemote: Transaction = {
      ...SAMPLE_TX,
      id: 'tx-conflict',
      name: '秘密牛肉麵-雲端',
      amount: -260,
    };
    const remoteNewTx: Transaction = {
      ...SAMPLE_TX,
      id: 'tx-remote-new',
      name: '雲端新增抹茶拿鐵',
      amount: -140,
    };

    const serverConflictCipher = await encryptJson(conflictTxRemote, passphrase);
    const serverPulledCipher = await encryptJson(remoteNewTx, passphrase);

    let capturedPushBody = '';
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/sync/push')) {
        capturedPushBody = String(init?.body ?? '');
        const pushed = JSON.parse(capturedPushBody) as { records: EncryptedSyncRecord[] };

        // Assert zero plaintext leakage on the wire
        assert.equal(capturedPushBody.includes('秘密豚骨拉麵'), false);
        assert.equal(capturedPushBody.includes('秘密牛肉麵'), false);
        assert.equal(pushed.records.length, 2);

        const conflictClient = pushed.records.find((r) => r.recordId === 'tx-conflict')!;
        return new Response(
          JSON.stringify({
            accepted: [{ recordId: 'tx-001', version: 2 }],
            conflicts: [
              {
                recordId: 'tx-conflict',
                clientItem: conflictClient,
                serverItem: {
                  recordId: 'tx-conflict',
                  version: 5,
                  ...serverConflictCipher,
                  updatedAt: '2026-12-30T05:00:00.000Z',
                  deleted: false,
                },
              },
            ],
            serverTime: '2026-12-30T05:10:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/sync/pull')) {
        return new Response(
          JSON.stringify({
            records: [
              {
                recordId: 'tx-remote-new',
                version: 1,
                ...serverPulledCipher,
                updatedAt: '2026-12-30T05:05:00.000Z',
                deleted: false,
              },
            ],
            serverTime: '2026-12-30T05:12:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response('Not Found', { status: 404 });
    };

    const result = await syncTransactionsEncrypted({
      config,
      passphrase,
      localTransactions: [SAMPLE_TX, conflictTxLocal],
      localVersions: { 'tx-001': 1, 'tx-conflict': 4 },
      fetchImpl: mockFetch,
    });

    assert.equal(result.pushedCount, 1);
    assert.equal(result.updatedVersions['tx-001'], 2);
    assert.equal(result.updatedVersions['tx-remote-new'], 1);
    assert.equal(result.serverTime, '2026-12-30T05:12:00.000Z');

    assert.equal(result.pulledTransactions.length, 1);
    assert.equal(result.pulledTransactions[0].id, 'tx-remote-new');
    assert.equal(result.pulledTransactions[0].name, '雲端新增抹茶拿鐵');

    assert.equal(result.conflicts.length, 1);
    assert.equal(result.conflicts[0].recordId, 'tx-conflict');
    assert.equal(result.conflicts[0].remoteVersion, 5);
    assert.equal(result.conflicts[0].localTx.name, '秘密牛肉麵-本機');
    assert.equal(result.conflicts[0].remoteTx.name, '秘密牛肉麵-雲端');
  });
});
