import type {
  BudgetStatus,
  ChiikawaCharacterId,
  ChiikawaCompanionState,
  ChiikawaMascotSetting,
  ChiikawaMood,
  ChiikawaSnackId,
} from '../types/ledger';

export type ChiikawaCompanionContext = 'just_logged' | 'over' | 'warning' | 'surplus' | 'idle';

export interface ChiikawaSnackMeta {
  id: ChiikawaSnackId;
  label: string;
  emoji: string;
  cost: number;
  exp: number;
}

export interface ChiikawaLevelMeta {
  lv: number;
  title: string;
  min: number;
  max: number;
}

export interface ChiikawaCharacterMeta {
  id: ChiikawaCharacterId;
  name: string;
  badge: string;
  tapLines: readonly string[];
  shyLines: readonly string[];
  petLines: readonly string[];
  eatLines: Record<ChiikawaSnackId, string>;
  contextLines: Record<ChiikawaCompanionContext, readonly string[]>;
}

export const DEFAULT_CHIIKAWA_COMPANION: ChiikawaCompanionState = {
  character: 'chiikawa',
  stars: 6,
  intimacyExp: 0,
  totalFedCount: 0,
};

export const CHIIKAWA_SNACKS: Record<ChiikawaSnackId, ChiikawaSnackMeta> = {
  pudding: {
    id: 'pudding',
    label: '布丁',
    emoji: '🍮',
    cost: 2,
    exp: 5,
  },
  ramen: {
    id: 'ramen',
    label: '拉麵',
    emoji: '🍜',
    cost: 3,
    exp: 9,
  },
  mega_pudding: {
    id: 'mega_pudding',
    label: '巨布丁',
    emoji: '✨',
    cost: 5,
    exp: 16,
  },
};

export const CHIIKAWA_LEVELS: readonly ChiikawaLevelMeta[] = [
  { lv: 1, title: '剛認識的小可愛', min: 0, max: 15 },
  { lv: 2, title: '除草好夥伴', min: 15, max: 40 },
  { lv: 3, title: '討伐記帳戰友', min: 40, max: 80 },
  { lv: 4, title: '巨無霸布丁摯友', min: 80, max: 150 },
] as const;

export const CHIIKAWA_CHARACTERS: Record<ChiikawaCharacterId, ChiikawaCharacterMeta> = {
  chiikawa: {
    id: 'chiikawa',
    name: '吉伊卡哇',
    badge: '努力記帳的小可愛',
    tapLines: ['哇…今天也有好好記帳呢！', '嗯！我會陪你一起把零用錢收好的…', '欸嘿嘿，點我有什麼事嗎？'],
    shyLines: ['嗚…一直看我會害羞啦…', '臉、臉有點熱熱的…', '不、不要一直戳我啦…'],
    petLines: ['呼哇…摸頭好舒服…', '嗯嗯…好喜歡一起記帳喔', '再、再摸一下也可以喔…'],
    eatLines: {
      pudding: '哇啊啊…是軟綿綿的布丁！謝謝你…',
      ramen: '吸溜吸溜…熱熱的拉麵好好吃！',
      mega_pudding: '是、是夢幻的巨布丁！！好幸福…嗚哇…',
    },
    contextLines: {
      just_logged: ['太好了…又完成一筆紀錄了！', '辛苦了！獲得閃亮亮的星星囉！'],
      over: ['嗚哇…預算超過了…我們一起忍耐一下好嗎…', '眼淚快掉下來了…今天先省一點點…'],
      warning: ['唔…預算快要滿出來了，要小心一點喔…', '稍微有點緊張…買之前再想一下下…'],
      surplus: ['哇…結餘是正的！好厲害喔！', '這個月存下來的錢，離布丁更近了呢！'],
      idle: ['嗯…今天有沒有忘記記帳呢？', '慢慢來沒關係，我會在這裡陪你喔…'],
    },
  },
  hachiware: {
    id: 'hachiware',
    name: '小八貓',
    badge: '開朗的帳本守護者',
    tapLines: ['居然是認真記帳的時間呢！', '太好了，今天的帳本也很整齊喔！', '要不要來看看這個月存了多少呀？'],
    shyLines: ['欸？突然這樣誇我，會有點不好意思耶！', '哈哈，被這樣盯著看會緊張起來啦！', '我、我可不是因為開心才搖尾巴的喔！'],
    petLines: ['嗯哼～被摸摸頭感覺充滿幹勁了！', '謝謝你！這樣就能繼續努力除草存錢呢！', '我們是最棒的記帳拍檔對吧！'],
    eatLines: {
      pudding: '居然是布丁！滑溜溜的超好吃呢！',
      ramen: '郎拉麵風格！蒜味好香，好滿足呀！',
      mega_pudding: '哇——真的是巨無霸布丁！這簡直是奇蹟呢！',
    },
    contextLines: {
      just_logged: ['記下來啦！星星順利到手囉！', '很順利喔！馬上幫你整理好了！'],
      over: ['糟糕了，預算超支了呢…我們一起想辦法調整吧！', '居然超過了…別慌張，接下來慢慢省回來！'],
      warning: ['快碰到預算線囉，稍微踩一下煞車吧！', '要注意一下剩下的額度呢，加油加油！'],
      surplus: ['太好了呢！結餘是正數喔！', '照這個節奏存下去，說不定能買到好東西呢！'],
      idle: ['有什麼花費隨時跟我說喔！', '今天也一起開朗地記帳吧！'],
    },
  },
  usagi: {
    id: 'usagi',
    name: '烏薩奇',
    badge: '自由奔放的星星獵人',
    tapLines: ['呀哈！', '烏拉拉拉！', '哼哼♪ 哈——！'],
    shyLines: ['普嚕嚕！？', '烏拉…哼！', '呀哈——！（耳朵抖動）'],
    petLines: ['哼♪ 哼哼♪', '烏拉！（開心地晃來晃去）', '呀哈～♪'],
    eatLines: {
      pudding: '呀哈！！布丁！！（一口吞下）',
      ramen: '烏拉拉！呼嚕呼嚕吸光光！',
      mega_pudding: '呀哈——！！巨無霸！！！烏拉烏拉烏拉！！',
    },
    contextLines: {
      just_logged: ['呀哈！★GET！', '烏拉！（蓋章認證）'],
      over: ['烏拉……（盯著空空的小錢包）', '呀！？（雙手抱頭）'],
      warning: ['嗯？哼哼……（搖頭提醒）', '普嚕嚕！（指著預算表）'],
      surplus: ['呀哈！！哼哼♪（轉圈圈）', '烏拉拉！（閃亮亮）'],
      idle: ['哼♪', '烏拉？'],
    },
  },
};

const VALID_CHARACTERS = new Set<ChiikawaMascotSetting>(['chiikawa', 'hachiware', 'usagi', 'none']);
const VALID_SNACKS = new Set<ChiikawaSnackId>(['pudding', 'ramen', 'mega_pudding']);
const JUST_LOGGED_WINDOW_MS = 8000;

function clampSafeNonNegInt(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(num)));
}

export function isMascotVisible(character?: ChiikawaMascotSetting): character is ChiikawaCharacterId {
  return character === 'chiikawa' || character === 'hachiware' || character === 'usagi';
}

export function sanitizeChiikawaCompanion(raw: unknown): ChiikawaCompanionState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CHIIKAWA_COMPANION };
  }
  const obj = raw as Record<string, unknown>;
  const character: ChiikawaMascotSetting =
    typeof obj.character === 'string' && VALID_CHARACTERS.has(obj.character as ChiikawaMascotSetting)
      ? (obj.character as ChiikawaMascotSetting)
      : DEFAULT_CHIIKAWA_COMPANION.character;
  const sanitized: ChiikawaCompanionState = {
    character,
    stars: clampSafeNonNegInt(obj.stars, DEFAULT_CHIIKAWA_COMPANION.stars),
    intimacyExp: clampSafeNonNegInt(obj.intimacyExp, DEFAULT_CHIIKAWA_COMPANION.intimacyExp),
    totalFedCount: clampSafeNonNegInt(obj.totalFedCount, DEFAULT_CHIIKAWA_COMPANION.totalFedCount),
  };
  if (typeof obj.lastSnack === 'string' && VALID_SNACKS.has(obj.lastSnack as ChiikawaSnackId)) {
    sanitized.lastSnack = obj.lastSnack as ChiikawaSnackId;
  }
  return sanitized;
}

export function getIntimacyLevel(exp: number): {
  lv: number;
  title: string;
  min: number;
  max: number;
  progressPct: number;
} {
  const safeExp = clampSafeNonNegInt(exp, 0);
  const tier =
    CHIIKAWA_LEVELS.find((lvl) => safeExp < lvl.max) ??
    CHIIKAWA_LEVELS[CHIIKAWA_LEVELS.length - 1];
  const span = Math.max(1, tier.max - tier.min);
  const progressPct = Math.max(0, Math.min(100, Math.round(((safeExp - tier.min) / span) * 100)));
  return {
    lv: tier.lv,
    title: tier.title,
    min: tier.min,
    max: tier.max,
    progressPct,
  };
}

export function calculateBookkeepStarReward(items: Array<{ amount: number }>): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let total = 0;
  for (const item of items) {
    total += 1;
    const amt = Number(item?.amount);
    if (Number.isFinite(amt) && amt > 0) {
      total += 1;
    }
  }
  return Math.min(6, total);
}

export function applyFeedSnack(
  state: ChiikawaCompanionState,
  snackId: ChiikawaSnackId,
): {
  ok: boolean;
  reason?: 'insufficient_stars';
  missingStars?: number;
  expGain: number;
  next: ChiikawaCompanionState;
} {
  const clean = sanitizeChiikawaCompanion(state);
  const snack = CHIIKAWA_SNACKS[snackId];
  if (clean.stars < snack.cost) {
    return {
      ok: false,
      reason: 'insufficient_stars',
      missingStars: snack.cost - clean.stars,
      expGain: 0,
      next: clean,
    };
  }
  const next: ChiikawaCompanionState = {
    ...clean,
    stars: clean.stars - snack.cost,
    intimacyExp: Math.min(Number.MAX_SAFE_INTEGER, clean.intimacyExp + snack.exp),
    totalFedCount: Math.min(Number.MAX_SAFE_INTEGER, clean.totalFedCount + 1),
    lastSnack: snackId,
  };
  return {
    ok: true,
    expGain: snack.exp,
    next,
  };
}

export function applyPetInteraction(state: ChiikawaCompanionState): ChiikawaCompanionState {
  const clean = sanitizeChiikawaCompanion(state);
  return {
    ...clean,
    intimacyExp: Math.min(Number.MAX_SAFE_INTEGER, clean.intimacyExp + 1),
  };
}

export function resolveCompanionContextMood(params: {
  budgetStatus?: BudgetStatus | null;
  netCashflow?: number;
  justLoggedAt?: number | null;
  nowMs?: number;
}): {
  context: ChiikawaCompanionContext;
  mood: ChiikawaMood;
} {
  const now =
    typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  if (
    typeof params.justLoggedAt === 'number' &&
    Number.isFinite(params.justLoggedAt) &&
    now - params.justLoggedAt >= 0 &&
    now - params.justLoggedAt <= JUST_LOGGED_WINDOW_MS
  ) {
    return { context: 'just_logged', mood: 'celebrate' };
  }
  if (params.budgetStatus === 'over') {
    return { context: 'over', mood: 'crying' };
  }
  if (params.budgetStatus === 'warning') {
    return { context: 'warning', mood: 'worried' };
  }
  if (
    typeof params.netCashflow === 'number' &&
    Number.isFinite(params.netCashflow) &&
    params.netCashflow > 0
  ) {
    return { context: 'surplus', mood: 'happy' };
  }
  return { context: 'idle', mood: 'idle' };
}

export function pickRandomLine(lines: readonly string[], seed?: number): string {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const idx = Math.abs(Math.floor(seed)) % lines.length;
    return lines[idx];
  }
  return lines[Math.floor(Math.random() * lines.length)];
}
