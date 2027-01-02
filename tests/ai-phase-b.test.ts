import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeAiChatMessages } from '../src/services/database';
import { fallbackParseTransaction } from '../src/services/fallbackParser';
import {
  callGeminiDirectWithKey,
  resetModelCapabilitiesCache,
} from '../src/services/geminiDirectService';
import type { CustomSettings } from '../src/types/ledger';

const BASE_SETTINGS: CustomSettings = {
  accounts: ['現金', 'LINE Pay', '永豐銀行'],
  categories: ['食', '衣', '住', '行', '醫療/雜項', '代墊款', '代墊回收', '收入'],
  currencies: ['TWD', 'JPY', 'USD'],
  baseCurrency: 'TWD',
  projects: [
    { id: 'proj_jp', name: '日本行', color: '#047857' },
    { id: 'proj_old', name: '舊專案', color: '#64748B', archived: true },
  ],
};

describe('AI Bookkeeping Phase B Support (Tags, Channel-Locked Projects, Split, Reimbursement)', () => {
  it('parses tags, forces locked projectId across all drafts (ignoring model guesses), maps shared splitGroupKey across >=2 drafts, and marks pending reimbursement in callGeminiDirectWithKey', async () => {
    resetModelCapabilitiesCache();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      const payload = {
        reply: '已拆分成 2 筆並標記代墊',
        transactions: [
          {
            name: '全聯食材',
            amount: -600,
            currency: 'TWD',
            category: '食',
            account: 'LINE Pay',
            date: '2026-12-30',
            time: '14:00',
            note: '超市',
            tags: ['#日本行', '超市', '超市'],
            projectId: '日本行',
            splitGroupKey: 'g1',
          },
          {
            name: '幫小明代墊日用品',
            amount: -400,
            currency: 'TWD',
            category: '代墊款',
            account: 'LINE Pay',
            date: '2026-12-30',
            time: '14:00',
            note: '幫小明墊',
            tags: ['日本行'],
            projectId: 'proj_jp',
            splitGroupKey: 'g1',
          },
          {
            name: '單筆咖啡',
            amount: -120,
            currency: 'TWD',
            category: '食',
            account: '現金',
            date: '2026-12-30',
            time: '14:10',
            note: '',
            tags: ['咖啡'],
            projectId: 'proj_old', // archived -> should be stripped
            splitGroupKey: 'solo', // only 1 item -> should be ignored
          },
        ],
      };
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const res = await callGeminiDirectWithKey(
        'test-api-key-123456',
        '全聯1000拆600食400代墊',
        null,
        null,
        BASE_SETTINGS,
        '2026-12-30',
        '14:00',
        ['gemini-3.5-flash-lite'],
        { retryDelayMs: 0, forcedProjectId: 'proj_jp' },
      );

      assert.equal(res.isFallback, undefined);
      assert.equal(res.parsedTransactions.length, 3);

      const [t1, t2, t3] = res.parsedTransactions;
      assert.deepEqual(t1.tags, ['日本行', '超市']);
      assert.equal(t1.projectId, 'proj_jp');
      assert.ok(t1.splitGroupId);
      assert.equal(t1.splitGroupId, t2.splitGroupId);
      assert.equal(t1.reimbursementStatus, undefined);

      assert.equal(t2.projectId, 'proj_jp');
      assert.equal(t2.category, '代墊款');
      assert.equal(t2.reimbursementStatus, 'pending');

      assert.deepEqual(t3.tags, ['咖啡']);
      // Channel lock overrides any model-supplied projectId (even archived)
      assert.equal(t3.projectId, 'proj_jp');
      assert.equal(t3.splitGroupId, undefined);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('extracts #tags, ignores project auto-match in general channel, and honors forcedProjectId in fallbackParseTransaction (single)', () => {
    const generalRes = fallbackParseTransaction(
      '居酒屋幫小明代墊 1200 LINE Pay #日本行 #晚餐',
      BASE_SETTINGS,
      '2026-12-30',
      '19:00',
      { code: 'KEY_MISSING' },
    );

    assert.equal(generalRes.isFallback, true);
    assert.equal(generalRes.parsedTransactions.length, 1);
    const generalTx = generalRes.parsedTransactions[0];
    assert.equal(generalTx.amount, -1200);
    assert.equal(generalTx.account, 'LINE Pay');
    assert.equal(generalTx.category, '代墊款');
    assert.equal(generalTx.reimbursementStatus, 'pending');
    assert.deepEqual(generalTx.tags, ['日本行', '晚餐']);
    assert.equal(generalTx.projectId, undefined);
    assert.equal(generalTx.name.includes('#'), false);

    const lockedRes = fallbackParseTransaction(
      '居酒屋幫小明代墊 1200 LINE Pay #晚餐',
      BASE_SETTINGS,
      '2026-12-30',
      '19:00',
      { code: 'KEY_MISSING', forcedProjectId: 'proj_jp' },
    );
    assert.equal(lockedRes.parsedTransactions[0].projectId, 'proj_jp');
  });

  it('splits multi-clause fallback input into linked splitGroupId drafts stamped with forcedProjectId', () => {
    const res = fallbackParseTransaction(
      '全聯採買 1000，600 食、400 幫小明代墊 #日本行 LINE Pay',
      BASE_SETTINGS,
      '2026-12-30',
      '18:00',
      { code: 'KEY_MISSING', forcedProjectId: 'proj_jp' },
    );

    assert.equal(res.isFallback, true);
    assert.equal(res.parsedTransactions.length, 2);
    const [d1, d2] = res.parsedTransactions;
    assert.ok(d1.splitGroupId);
    assert.equal(d1.splitGroupId, d2.splitGroupId);
    assert.equal(d1.amount, -600);
    assert.equal(d1.category, '食');
    assert.equal(d1.reimbursementStatus, undefined);
    assert.equal(d2.amount, -400);
    assert.equal(d2.category, '代墊款');
    assert.equal(d2.reimbursementStatus, 'pending');
    assert.deepEqual(d1.tags, ['日本行']);
    assert.deepEqual(d2.tags, ['日本行']);
    assert.equal(d1.projectId, 'proj_jp');
    assert.equal(d2.projectId, 'proj_jp');
  });

  it('preserves Phase B draft fields in sanitizeAiChatMessages round-trip', () => {
    const messages = sanitizeAiChatMessages([
      {
        id: 'm1',
        role: 'assistant',
        text: 'ok',
        drafts: [
          {
            name: '測試',
            amount: -400,
            currency: 'TWD',
            category: '代墊款',
            account: '現金',
            date: '2026-12-30',
            time: '12:00',
            note: 'test',
            tags: ['#日本行', '日本行', '旅遊'],
            projectId: 'proj_jp',
            splitGroupId: 'split_abc',
            reimbursementStatus: 'pending',
          },
        ],
      },
    ]);

    assert.equal(messages.length, 1);
    const d = messages[0].drafts?.[0];
    assert.ok(d);
    assert.deepEqual(d.tags, ['日本行', '旅遊']);
    assert.equal(d.projectId, 'proj_jp');
    assert.equal(d.splitGroupId, 'split_abc');
    assert.equal(d.reimbursementStatus, 'pending');
  });
});
