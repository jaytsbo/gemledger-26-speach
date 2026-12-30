import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ApiService } from '../src/services/apiService';
import { Database, DEFAULT_SETTINGS, MOCK_STORAGE_KEYS } from '../src/services/database';
import { DEFAULT_FILTERS, useLedgerStore } from '../src/store/useLedgerStore';
import {
  CHIIKAWA_DARK_COLORS,
  CHIIKAWA_LIGHT_COLORS,
  CHIIKAWA_RADIUS,
  CYBERPUNK_RADIUS,
  DARK_COLORS,
  FINTECH_DARK_COLORS,
  FINTECH_LIGHT_COLORS,
  FINTECH_RADIUS,
  getCategoryMeta,
  getThemeColors,
  getThemeRadius,
  LIGHT_COLORS,
  ThemeColors,
} from '../src/theme/colors';
import type { ChiikawaCompanionState, CustomSettings, ThemePreset } from '../src/types/ledger';
import {
  applyFeedSnack,
  applyPetInteraction,
  calculateBookkeepStarReward,
  CHIIKAWA_CHARACTERS,
  CHIIKAWA_SNACKS,
  DEFAULT_CHIIKAWA_COMPANION,
  getIntimacyLevel,
  isMascotVisible,
  pickRandomLine,
  resolveCompanionContextMood,
  sanitizeChiikawaCompanion,
} from '../src/utils/chiikawaCompanion';
import { DEFAULT_EXCHANGE_RATES } from '../src/utils/currency';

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
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

function resetStoreState() {
  useLedgerStore.setState({
    transactions: [],
    filteredTransactions: [],
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    exchangeRates: {
      ...DEFAULT_EXCHANGE_RATES,
      rates: { ...DEFAULT_EXCHANGE_RATES.rates },
    },
    baseCurrency: 'TWD',
    filters: { ...DEFAULT_FILTERS },
    isLoading: false,
    isSyncingFX: false,
    initialized: false,
    aiChatMessages: [],
    budgetToast: null,
    lastBookkeepCelebration: null,
  });
}

describe('Theme Palettes, Radii & Category Meta', () => {
  it('ensures all 6 theme palettes share identical key sets with non-empty string values', () => {
    const palettes: Array<[string, ThemeColors]> = [
      ['FINTECH_LIGHT_COLORS', FINTECH_LIGHT_COLORS],
      ['FINTECH_DARK_COLORS', FINTECH_DARK_COLORS],
      ['LIGHT_COLORS', LIGHT_COLORS],
      ['DARK_COLORS', DARK_COLORS],
      ['CHIIKAWA_LIGHT_COLORS', CHIIKAWA_LIGHT_COLORS],
      ['CHIIKAWA_DARK_COLORS', CHIIKAWA_DARK_COLORS],
    ];
    const baseKeys = Object.keys(FINTECH_LIGHT_COLORS).sort();

    for (const [name, palette] of palettes) {
      const keys = Object.keys(palette).sort();
      assert.deepEqual(keys, baseKeys, `${name} key set mismatch`);
      for (const key of keys) {
        const val = palette[key as keyof ThemeColors];
        assert.equal(typeof val, 'string', `${name}.${key} should be a string`);
        assert.ok(val.trim().length > 0, `${name}.${key} should be non-empty`);
      }
    }
  });

  it('returns expected presets from getThemeColors and getThemeRadius', () => {
    assert.equal(getThemeColors('fintech', false), FINTECH_LIGHT_COLORS);
    assert.equal(getThemeColors('fintech', true), FINTECH_DARK_COLORS);
    assert.equal(getThemeColors('cyberpunk', false), LIGHT_COLORS);
    assert.equal(getThemeColors('cyberpunk', true), DARK_COLORS);
    assert.equal(getThemeColors('chiikawa', false), CHIIKAWA_LIGHT_COLORS);
    assert.equal(getThemeColors('chiikawa', true), CHIIKAWA_DARK_COLORS);

    assert.equal(getThemeRadius('fintech'), FINTECH_RADIUS);
    assert.equal(getThemeRadius('cyberpunk'), CYBERPUNK_RADIUS);
    assert.equal(getThemeRadius('chiikawa'), CHIIKAWA_RADIUS);
    assert.deepEqual(FINTECH_RADIUS, { sm: 8, md: 12, lg: 16, card: 16, tabBar: 20, fab: 28 });
    assert.deepEqual(CYBERPUNK_RADIUS, { sm: 6, md: 8, lg: 10, card: 10, tabBar: 10, fab: 10 });
    assert.deepEqual(CHIIKAWA_RADIUS, { sm: 12, md: 18, lg: 22, card: 20, tabBar: 26, fab: 27 });
  });

  it('applies surgical readability & contrast fixes on legacy palettes', () => {
    assert.equal(LIGHT_COLORS.card, '#FFFFFF');
    assert.equal(LIGHT_COLORS.background, '#F4F7FB');
    assert.equal(LIGHT_COLORS.textSecondary, '#334155');
    assert.equal(DARK_COLORS.border, 'rgba(0, 240, 255, 0.26)');
    assert.equal(CHIIKAWA_LIGHT_COLORS.heroText, '#3E2718');
    assert.equal(CHIIKAWA_LIGHT_COLORS.heroSubText, 'rgba(62, 39, 24, 0.82)');
    assert.equal(CHIIKAWA_DARK_COLORS.textMuted, '#B89F8B');
  });

  it('returns distinct colors for major categories across fintech, cyberpunk, and chiikawa presets', () => {
    const majorCategories = ['食', '育樂', '行', '衣', '學習費用'];
    for (const cat of majorCategories) {
      const fintech = getCategoryMeta(cat, 'fintech');
      const cyber = getCategoryMeta(cat, 'cyberpunk');
      const defaultMeta = getCategoryMeta(cat);
      const warm = getCategoryMeta(cat, 'chiikawa');
      assert.deepEqual(defaultMeta, fintech);
      assert.notEqual(fintech.color, cyber.color, `Expected distinct fintech vs cyberpunk color for ${cat}`);
      assert.notEqual(fintech.color, warm.color, `Expected distinct fintech vs chiikawa color for ${cat}`);
      assert.notEqual(warm.color, cyber.color, `Expected distinct chiikawa vs cyberpunk color for ${cat}`);
      assert.equal(warm.icon, cyber.icon, `Expected same icon for ${cat}`);
      assert.equal(fintech.icon, cyber.icon, `Expected same icon for ${cat}`);
      assert.equal(warm.label, cyber.label, `Expected same label for ${cat}`);
      assert.equal(fintech.label, cyber.label, `Expected same label for ${cat}`);
    }
  });
});

describe('Chiikawa Companion Pure Helpers', () => {
  it('sanitizes valid, none, and malformed companion states', () => {
    assert.deepEqual(sanitizeChiikawaCompanion(null), DEFAULT_CHIIKAWA_COMPANION);
    assert.deepEqual(sanitizeChiikawaCompanion(undefined), DEFAULT_CHIIKAWA_COMPANION);
    assert.deepEqual(sanitizeChiikawaCompanion(['invalid']), DEFAULT_CHIIKAWA_COMPANION);
    assert.deepEqual(sanitizeChiikawaCompanion('bad'), DEFAULT_CHIIKAWA_COMPANION);

    assert.deepEqual(
      sanitizeChiikawaCompanion({
        character: 'hachiware',
        stars: 12,
        intimacyExp: 34,
        totalFedCount: 5,
        lastSnack: 'ramen',
      }),
      {
        character: 'hachiware',
        stars: 12,
        intimacyExp: 34,
        totalFedCount: 5,
        lastSnack: 'ramen',
      },
    );

    assert.deepEqual(
      sanitizeChiikawaCompanion({
        character: 'none',
        stars: 0,
        intimacyExp: 0,
        totalFedCount: 0,
      }),
      {
        character: 'none',
        stars: 0,
        intimacyExp: 0,
        totalFedCount: 0,
      },
    );

    const sanitizedBad = sanitizeChiikawaCompanion({
      character: 'unknown_char',
      stars: -10,
      intimacyExp: Number.NaN,
      totalFedCount: 'not-a-number',
      lastSnack: 'sushi',
    });
    assert.deepEqual(sanitizedBad, {
      character: 'chiikawa',
      stars: 0,
      intimacyExp: 0,
      totalFedCount: 0,
    });
    assert.equal('lastSnack' in sanitizedBad, false);

    assert.deepEqual(
      sanitizeChiikawaCompanion({
        character: 'usagi',
        stars: '7.9',
        intimacyExp: -3,
        totalFedCount: '2.4',
        lastSnack: 'mega_pudding',
      }),
      {
        character: 'usagi',
        stars: 7,
        intimacyExp: 0,
        totalFedCount: 2,
        lastSnack: 'mega_pudding',
      },
    );
  });

  it('checks mascot visibility correctly for all character settings', () => {
    assert.equal(isMascotVisible('chiikawa'), true);
    assert.equal(isMascotVisible('hachiware'), true);
    assert.equal(isMascotVisible('usagi'), true);
    assert.equal(isMascotVisible('none'), false);
    assert.equal(isMascotVisible(undefined), false);
  });

  it('computes intimacy level boundaries accurately', () => {
    const cases: Array<[number, number, string, number, number, number]> = [
      [0, 1, '剛認識的小可愛', 0, 15, 0],
      [14, 1, '剛認識的小可愛', 0, 15, 93],
      [15, 2, '除草好夥伴', 15, 40, 0],
      [39, 2, '除草好夥伴', 15, 40, 96],
      [40, 3, '討伐記帳戰友', 40, 80, 0],
      [79, 3, '討伐記帳戰友', 40, 80, 98],
      [80, 4, '巨無霸布丁摯友', 80, 150, 0],
      [150, 4, '巨無霸布丁摯友', 80, 150, 100],
      [999, 4, '巨無霸布丁摯友', 80, 150, 100],
    ];

    for (const [exp, lv, title, min, max, progressPct] of cases) {
      assert.deepEqual(
        getIntimacyLevel(exp),
        { lv, title, min, max, progressPct },
        `Boundary mismatch at exp=${exp}`,
      );
    }
  });

  it('calculates bookkeeping star rewards with income bonus and batch cap of 6', () => {
    assert.equal(calculateBookkeepStarReward([]), 0);
    assert.equal(calculateBookkeepStarReward([{ amount: -120 }]), 1);
    assert.equal(calculateBookkeepStarReward([{ amount: 0 }]), 1);
    assert.equal(calculateBookkeepStarReward([{ amount: 500 }]), 2);
    assert.equal(
      calculateBookkeepStarReward([{ amount: -100 }, { amount: 200 }, { amount: -50 }]),
      4,
    );
    assert.equal(
      calculateBookkeepStarReward([
        { amount: 100 },
        { amount: 200 },
        { amount: 300 },
        { amount: 400 },
      ]),
      6,
    );
    assert.equal(
      calculateBookkeepStarReward(Array.from({ length: 8 }, () => ({ amount: -10 }))),
      6,
    );
  });

  it('handles applyFeedSnack for both sufficient and insufficient stars', () => {
    const start: ChiikawaCompanionState = {
      character: 'chiikawa',
      stars: 4,
      intimacyExp: 10,
      totalFedCount: 1,
    };

    const okRes = applyFeedSnack(start, 'ramen');
    assert.equal(okRes.ok, true);
    assert.equal(okRes.reason, undefined);
    assert.equal(okRes.expGain, CHIIKAWA_SNACKS.ramen.exp);
    assert.deepEqual(okRes.next, {
      character: 'chiikawa',
      stars: 1,
      intimacyExp: 10 + CHIIKAWA_SNACKS.ramen.exp,
      totalFedCount: 2,
      lastSnack: 'ramen',
    });

    const failRes = applyFeedSnack(okRes.next, 'mega_pudding');
    assert.equal(failRes.ok, false);
    assert.equal(failRes.reason, 'insufficient_stars');
    assert.equal(failRes.missingStars, CHIIKAWA_SNACKS.mega_pudding.cost - 1);
    assert.equal(failRes.expGain, 0);
    assert.deepEqual(failRes.next, okRes.next);
  });

  it('increments intimacyExp by 1 on applyPetInteraction', () => {
    const start: ChiikawaCompanionState = {
      character: 'usagi',
      stars: 6,
      intimacyExp: 14,
      totalFedCount: 2,
      lastSnack: 'pudding',
    };
    const next = applyPetInteraction(start);
    assert.deepEqual(next, {
      character: 'usagi',
      stars: 6,
      intimacyExp: 15,
      totalFedCount: 2,
      lastSnack: 'pudding',
    });
  });

  it('resolves companion context mood with strict priority order and 8000ms window', () => {
    const now = 1_000_000;

    // just_logged wins over 'over' within 8000ms (inclusive boundary)
    assert.deepEqual(
      resolveCompanionContextMood({
        budgetStatus: 'over',
        netCashflow: 5000,
        justLoggedAt: now - 8000,
        nowMs: now,
      }),
      { context: 'just_logged', mood: 'celebrate' },
    );

    // expired just_logged (>8000ms) falls through to over
    assert.deepEqual(
      resolveCompanionContextMood({
        budgetStatus: 'over',
        netCashflow: 5000,
        justLoggedAt: now - 8001,
        nowMs: now,
      }),
      { context: 'over', mood: 'crying' },
    );

    // over > warning > surplus > idle
    assert.deepEqual(
      resolveCompanionContextMood({
        budgetStatus: 'warning',
        netCashflow: 5000,
        justLoggedAt: now - 9000,
        nowMs: now,
      }),
      { context: 'warning', mood: 'worried' },
    );
    assert.deepEqual(
      resolveCompanionContextMood({
        budgetStatus: 'safe',
        netCashflow: 1,
        justLoggedAt: null,
        nowMs: now,
      }),
      { context: 'surplus', mood: 'happy' },
    );
    assert.deepEqual(
      resolveCompanionContextMood({
        budgetStatus: 'safe',
        netCashflow: 0,
        justLoggedAt: null,
        nowMs: now,
      }),
      { context: 'idle', mood: 'idle' },
    );
    assert.deepEqual(
      resolveCompanionContextMood({
        budgetStatus: null,
        netCashflow: -100,
        justLoggedAt: now + 500, // future timestamp ignored
        nowMs: now,
      }),
      { context: 'idle', mood: 'idle' },
    );
  });

  it('picks lines cleanly with empty handling and seed determinism', () => {
    assert.equal(pickRandomLine([]), '');
    const lines = CHIIKAWA_CHARACTERS.hachiware.tapLines;
    assert.equal(pickRandomLine(lines, 0), lines[0]);
    assert.equal(pickRandomLine(lines, 1), lines[1]);
    assert.equal(pickRandomLine(lines, 1 + lines.length), lines[1]);
    assert.equal(pickRandomLine(lines, -2), lines[2 % lines.length]);
    assert.ok(lines.includes(pickRandomLine(lines)));
  });
});

describe('Database Persistence & Store Smoke Tests', () => {
  let storage: ReturnType<typeof installMockLocalStorage>;

  beforeEach(() => {
    storage = installMockLocalStorage();
    storage.clear();
    ApiService.clearCache();
    resetStoreState();
  });

  afterEach(() => {
    storage.clear();
    ApiService.clearCache();
    resetStoreState();
  });

  it('round-trips themePreset and chiikawaCompanion without mutating seed transactions', async () => {
    const seedBefore = await Database.getTransactions();
    assert.ok(seedBefore.length > 0);

    // Legacy settings JSON missing both fields defaults safely
    const legacySettings = {
      accounts: ['現金'],
      categories: ['食'],
      currencies: ['TWD'],
      baseCurrency: 'TWD',
    };
    storage.setItem(MOCK_STORAGE_KEYS.CUSTOM_SETTINGS, JSON.stringify(legacySettings));
    const loadedLegacy = await Database.getSettings();
    assert.equal(loadedLegacy.themePreset, 'fintech');
    assert.deepEqual(loadedLegacy.chiikawaCompanion, DEFAULT_CHIIKAWA_COMPANION);

    // Round-trip cyberpunk preset
    await Database.saveSettings({ themePreset: 'cyberpunk' });
    const loadedCyber = await Database.getSettings();
    assert.equal(loadedCyber.themePreset, 'cyberpunk');

    // Save chiikawa preset + character='none'
    await Database.saveSettings({
      themePreset: 'chiikawa',
      chiikawaCompanion: {
        character: 'none',
        stars: 9,
        intimacyExp: 22,
        totalFedCount: 3,
        lastSnack: 'pudding',
      },
    });
    const loadedChiikawa = await Database.getSettings();
    assert.equal(loadedChiikawa.themePreset, 'chiikawa');
    assert.deepEqual(loadedChiikawa.chiikawaCompanion, {
      character: 'none',
      stars: 9,
      intimacyExp: 22,
      totalFedCount: 3,
      lastSnack: 'pudding',
    });

    // Invalid themePreset in storage falls back to 'fintech'
    const corrupted: CustomSettings = {
      ...loadedChiikawa,
      themePreset: 'invalid_preset' as ThemePreset,
    };
    storage.setItem(MOCK_STORAGE_KEYS.CUSTOM_SETTINGS, JSON.stringify(corrupted));
    const loadedFallback = await Database.getSettings();
    assert.equal(loadedFallback.themePreset, 'fintech');

    // Invalid themePreset in saveSettings preserves current valid preset
    await Database.saveSettings({
      themePreset: 'bogus' as ThemePreset,
    });
    const afterInvalidSave = await Database.getSettings();
    assert.equal(afterInvalidSave.themePreset, 'fintech');

    // Transactions untouched
    const seedAfter = await Database.getTransactions();
    assert.deepEqual(seedAfter, seedBefore);
  });

  it('supports store actions: character switch, feed snack, pet throttle, and bookkeep star rewards', async () => {
    storage.setItem(MOCK_STORAGE_KEYS.SHEET_DATA, JSON.stringify([]));
    await useLedgerStore.getState().initialize();

    assert.equal(useLedgerStore.getState().lastBookkeepCelebration, null);

    await useLedgerStore.getState().setChiikawaCharacter('usagi');
    assert.equal(useLedgerStore.getState().settings.chiikawaCompanion?.character, 'usagi');

    await useLedgerStore.getState().setChiikawaCharacter('none');
    assert.equal(useLedgerStore.getState().settings.chiikawaCompanion?.character, 'none');

    const pet1 = await useLedgerStore.getState().recordChiikawaPet();
    assert.equal(pet1.gained, true);
    assert.equal(pet1.intimacyExp, 1);

    const pet2 = await useLedgerStore.getState().recordChiikawaPet();
    assert.equal(pet2.gained, false);
    assert.equal(pet2.intimacyExp, 1);

    // Default stars = 6 -> mega_pudding (cost 5) leaves 1 star, then pudding (cost 2) fails
    const feedOk = await useLedgerStore.getState().feedChiikawaSnack('mega_pudding');
    assert.deepEqual(feedOk, { ok: true, expGain: 16, starsLeft: 1 });
    assert.equal(useLedgerStore.getState().settings.chiikawaCompanion?.intimacyExp, 17);

    const feedDenied = await useLedgerStore.getState().feedChiikawaSnack('pudding');
    assert.deepEqual(feedDenied, {
      ok: false,
      reason: 'insufficient_stars',
      missingStars: 1,
      expGain: 0,
      starsLeft: 1,
    });

    // Adding an income tx rewards +2 stars (1 -> 3) and populates transient celebration
    await useLedgerStore.getState().addTransaction({
      date: '2026-05-10',
      time: '12:00',
      account: '現金',
      name: '獎金',
      category: '收入',
      currency: 'TWD',
      amount: 1000,
    });
    const celeb1 = useLedgerStore.getState().lastBookkeepCelebration;
    assert.ok(celeb1);
    assert.equal(celeb1.starsEarned, 2);
    assert.equal(celeb1.txCount, 1);

    // Wait for non-blocking queued settings update to flush deterministically
    const deadline = Date.now() + 1500;
    while (
      useLedgerStore.getState().settings.chiikawaCompanion?.stars !== 3 &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    assert.equal(useLedgerStore.getState().settings.chiikawaCompanion?.stars, 3);

    // Batch add of 4 incomes (4 * 2 = 8 -> capped at +6 stars: 3 -> 9)
    await useLedgerStore.getState().batchAddTransactions([
      {
        date: '2026-05-11',
        time: '09:00',
        account: '現金',
        name: '收入1',
        category: '收入',
        currency: 'TWD',
        amount: 100,
      },
      {
        date: '2026-05-11',
        time: '09:01',
        account: '現金',
        name: '收入2',
        category: '收入',
        currency: 'TWD',
        amount: 200,
      },
      {
        date: '2026-05-11',
        time: '09:02',
        account: '現金',
        name: '收入3',
        category: '收入',
        currency: 'TWD',
        amount: 300,
      },
      {
        date: '2026-05-11',
        time: '09:03',
        account: '現金',
        name: '收入4',
        category: '收入',
        currency: 'TWD',
        amount: 400,
      },
    ]);
    const celeb2 = useLedgerStore.getState().lastBookkeepCelebration;
    assert.ok(celeb2);
    assert.equal(celeb2.starsEarned, 6);
    assert.equal(celeb2.txCount, 4);

    const deadline2 = Date.now() + 1500;
    while (
      useLedgerStore.getState().settings.chiikawaCompanion?.stars !== 9 &&
      Date.now() < deadline2
    ) {
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    assert.equal(useLedgerStore.getState().settings.chiikawaCompanion?.stars, 9);

    // resetToSeedData clears transient celebration and restores default companion
    await useLedgerStore.getState().resetToSeedData();
    assert.equal(useLedgerStore.getState().lastBookkeepCelebration, null);
    assert.deepEqual(
      useLedgerStore.getState().settings.chiikawaCompanion,
      DEFAULT_CHIIKAWA_COMPANION,
    );
  });
});
