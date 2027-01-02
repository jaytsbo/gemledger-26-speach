import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  Database,
  MAX_AI_CHAT_MESSAGES,
  MOCK_STORAGE_KEYS,
  sanitizeAiChatHistoryMap,
} from '../src/services/database';
import { fallbackParseTransaction } from '../src/services/fallbackParser';
import {
  BOOKKEEPER_LITE_RESPONSE_SCHEMA,
  callGeminiDirectWithKey,
  resetModelCapabilitiesCache,
} from '../src/services/geminiDirectService';
import {
  CustomSettings,
  GENERAL_AI_CHAT_CHANNEL,
  resolveAiChatChannelKey,
} from '../src/types/ledger';
import { parseQuickAddDeepLinkParams } from '../src/utils/deepLink';

function makeMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    dump: () => store,
  };
}

const SETTINGS_WITH_PROJECTS: CustomSettings = {
  accounts: ['現金', '玉山銀行'],
  categories: ['食', '行', '可報銷/代墊費用', '收入'],
  currencies: ['TWD', 'JPY'],
  baseCurrency: 'TWD',
  projects: [
    { id: 'proj_tokyo', name: '東京自由行', color: '#047857', budgetLimit: 50000 },
    { id: 'proj_home', name: '新家裝潢', color: '#4338CA', budgetLimit: 300000 },
    { id: 'proj_old', name: '大阪賞櫻', color: '#64748B', archived: true },
  ],
};

describe('AI Project Channels — types, isolation, persistence, and locked parsing', () => {
  const originalFetch = globalThis.fetch;
  let prevLocalStorage: unknown;
  let mem: ReturnType<typeof makeMemoryStorage>;

  beforeEach(() => {
    resetModelCapabilitiesCache();
    prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;
    mem = makeMemoryStorage();
    (globalThis as Record<string, unknown>).localStorage = mem;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetModelCapabilitiesCache();
    if (prevLocalStorage === undefined) {
      delete (globalThis as Record<string, unknown>).localStorage;
    } else {
      (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
    }
  });

  it('resolveAiChatChannelKey normalizes empty values to general and keeps trimmed project ids', () => {
    assert.equal(resolveAiChatChannelKey(undefined), GENERAL_AI_CHAT_CHANNEL);
    assert.equal(resolveAiChatChannelKey(null), GENERAL_AI_CHAT_CHANNEL);
    assert.equal(resolveAiChatChannelKey('   '), GENERAL_AI_CHAT_CHANNEL);
    assert.equal(resolveAiChatChannelKey(' proj_tokyo '), 'proj_tokyo');
  });

  it('sanitizeAiChatHistoryMap strips unsafe keys and clamps each channel independently to 60 messages', () => {
    const seventy = Array.from({ length: MAX_AI_CHAT_MESSAGES + 10 }, (_, idx) => ({
      id: `m-${idx}`,
      role: 'user',
      text: `msg ${idx}`,
    }));
    const cleaned = sanitizeAiChatHistoryMap({
      general: seventy,
      proj_tokyo: [{ id: 't1', role: 'user', text: 'ra-men' }, { bad: true }],
      '   ': [{ id: 'x', role: 'user', text: 'ignored' }],
      __proto__: [{ id: 'p', role: 'user', text: 'ignored' }],
    });

    assert.equal(cleaned.general.length, MAX_AI_CHAT_MESSAGES);
    assert.equal(cleaned.general[0].id, 'm-10');
    assert.equal(cleaned.proj_tokyo.length, 1);
    assert.equal(cleaned.proj_tokyo[0].id, 't1');
    assert.equal('' in cleaned, false);
    assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  });

  it('migrates legacy AI chat history into general channel and isolates save/clear per channel', async () => {
    mem.setItem(
      MOCK_STORAGE_KEYS.AI_CHAT_HISTORY,
      JSON.stringify([{ id: 'legacy-1', role: 'user', text: '咖啡 85' }]),
    );

    const initial = await Database.getAiChatChannels();
    assert.equal(initial.general.length, 1);
    assert.equal(initial.general[0].id, 'legacy-1');

    await Database.saveAiChatChannel('proj_tokyo', [
      { id: 'jp-1', role: 'user', text: '機場快線 1200' },
    ]);
    await Database.saveAiChatChannel('proj_home', [
      { id: 'hm-1', role: 'user', text: '沙發訂金 15000' },
    ]);

    const afterSave = await Database.getAiChatChannels();
    assert.equal(afterSave.general.length, 1);
    assert.equal(afterSave.proj_tokyo.length, 1);
    assert.equal(afterSave.proj_home.length, 1);

    await Database.clearAiChatChannel('proj_tokyo');
    const afterClearTokyo = await Database.getAiChatChannels();
    assert.equal(afterClearTokyo.proj_tokyo, undefined);
    assert.equal(afterClearTokyo.general.length, 1);
    assert.equal(afterClearTokyo.proj_home.length, 1);

    await Database.clearAiChatChannel(GENERAL_AI_CHAT_CHANNEL);
    const afterClearGeneral = await Database.getAiChatChannels();
    assert.deepEqual(afterClearGeneral.general, []);
    assert.equal(afterClearGeneral.proj_home.length, 1);
    assert.equal(mem.getItem(MOCK_STORAGE_KEYS.AI_CHAT_HISTORY), null);
  });

  it('never injects 專案清單, locks drafts to active project, and strips projectId in general & archived channels', async () => {
    let capturedBody = '';
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      capturedBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply: '已記帳',
                      transactions: [
                        {
                          name: '拉麵',
                          amount: -350,
                          currency: 'TWD',
                          category: '食',
                          account: '現金',
                          date: '2027-01-02',
                          time: '12:00',
                          note: '',
                          projectId: 'proj_home', // should be ignored/overridden
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const lockedRes = await callGeminiDirectWithKey(
      'AIzaChannelLockTest',
      '拉麵 350 現金',
      null,
      null,
      SETTINGS_WITH_PROJECTS,
      '2027-01-02',
      '12:00',
      ['gemini-3.5-flash-lite'],
      { retryDelayMs: 0, forcedProjectId: 'proj_tokyo' },
    );
    const parsedReq = JSON.parse(capturedBody);
    assert.deepEqual(parsedReq.generationConfig.responseSchema, BOOKKEEPER_LITE_RESPONSE_SCHEMA);
    assert.equal(parsedReq.systemInstruction.parts[0].text.includes('專案清單:'), false);
    assert.equal(lockedRes.parsedTransactions[0].projectId, 'proj_tokyo');

    const generalRes = await callGeminiDirectWithKey(
      'AIzaChannelGeneralTest',
      '東京自由行 拉麵 350 #東京自由行',
      null,
      null,
      SETTINGS_WITH_PROJECTS,
      '2027-01-02',
      '12:00',
      ['gemini-3.5-flash-lite'],
      { retryDelayMs: 0 },
    );
    assert.equal(generalRes.parsedTransactions[0].projectId, undefined);

    const archivedRes = await callGeminiDirectWithKey(
      'AIzaChannelArchivedTest',
      '拉麵 350',
      null,
      null,
      SETTINGS_WITH_PROJECTS,
      '2027-01-02',
      '12:00',
      ['gemini-3.5-flash-lite'],
      { retryDelayMs: 0, forcedProjectId: 'proj_old' },
    );
    assert.equal(archivedRes.parsedTransactions[0].projectId, undefined);

    const fbGeneral = fallbackParseTransaction(
      '東京自由行 咖啡 120 #東京自由行',
      SETTINGS_WITH_PROJECTS,
      '2027-01-02',
      '12:00',
      { code: 'KEY_MISSING' },
    );
    assert.equal(fbGeneral.parsedTransactions[0].projectId, undefined);

    const fbLocked = fallbackParseTransaction(
      '咖啡 120',
      SETTINGS_WITH_PROJECTS,
      '2027-01-02',
      '12:00',
      { code: 'KEY_MISSING', forcedProjectId: 'proj_tokyo' },
    );
    assert.equal(fbLocked.parsedTransactions[0].projectId, 'proj_tokyo');
  });

  it('parses deep link projectId cleanly without polluting empty-param results', () => {
    assert.deepEqual(parseQuickAddDeepLinkParams({ projectId: 'proj_tokyo' }), {
      initialMode: 'ai',
      autoStartVoice: false,
      projectId: 'proj_tokyo',
    });
    assert.deepEqual(
      parseQuickAddDeepLinkParams({ mode: 'manual', projectId: 'proj_home' }),
      {
        initialMode: 'manual',
        autoStartVoice: false,
        projectId: 'proj_home',
      },
    );
    const plain = parseQuickAddDeepLinkParams({ mode: 'ai' });
    assert.equal('projectId' in plain, false);
  });
});
