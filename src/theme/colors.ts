import type { ThemePreset } from '../types/ledger';

export type ThemeMode = 'light' | 'dark' | 'system';

export const HUD_RADIUS = 8;
export const HUD_RADIUS_LG = 10;
export const HUD_RETICLE_SIZE = 9;
export const HUD_RETICLE_WIDTH = 2;

export interface ThemeRadius {
  sm: number;
  md: number;
  lg: number;
  card: number;
  tabBar: number;
  fab: number;
}

export const FINTECH_RADIUS: ThemeRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  card: 16,
  tabBar: 20,
  fab: 28,
};

export const CYBERPUNK_RADIUS: ThemeRadius = {
  sm: 6,
  md: 8,
  lg: 10,
  card: 10,
  tabBar: 10,
  fab: 10,
};

export const CHIIKAWA_RADIUS: ThemeRadius = {
  sm: 12,
  md: 18,
  lg: 22,
  card: 20,
  tabBar: 26,
  fab: 27,
};

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  card: string;
  cardBorder: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryLight: string;
  primaryDark: string;
  primaryBg: string;
  primaryGlow: string;
  onPrimary: string;
  accent: string;
  accentBg: string;
  accentGlow: string;
  income: string;
  incomeBg: string;
  expense: string;
  expenseBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  border: string;
  divider: string;
  tabBarBg: string;
  tabBarBorder: string;
  heroGradientStart: string;
  heroGradientMid: string;
  heroGradientEnd: string;
  gridLine: string;
  chipBg: string;
  chipText: string;
  inputBg: string;
  shadow: string;
  modalBg: string;
  bubbleBg: string;
  bubbleBorder: string;
  heroText: string;
  heroSubText: string;
  fabGradMid: string;
}

export const FINTECH_LIGHT_COLORS: ThemeColors = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F5F9',
  card: '#FFFFFF',
  cardBorder: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#047857',
  primaryLight: 'rgba(4, 120, 87, 0.10)',
  primaryDark: '#065F46',
  primaryBg: 'rgba(4, 120, 87, 0.08)',
  primaryGlow: 'rgba(4, 120, 87, 0.16)',
  onPrimary: '#FFFFFF',
  accent: '#0F172A',
  accentBg: 'rgba(15, 23, 42, 0.06)',
  accentGlow: 'rgba(15, 23, 42, 0.12)',
  income: '#047857',
  incomeBg: 'rgba(4, 120, 87, 0.08)',
  expense: '#DC2626',
  expenseBg: 'rgba(220, 38, 38, 0.08)',
  warning: '#B45309',
  warningBg: 'rgba(180, 83, 9, 0.10)',
  danger: '#DC2626',
  border: '#E2E8F0',
  divider: '#E2E8F0',
  tabBarBg: 'rgba(255, 255, 255, 0.96)',
  tabBarBorder: '#E2E8F0',
  heroGradientStart: '#0F172A',
  heroGradientMid: '#1E293B',
  heroGradientEnd: '#064E3B',
  gridLine: 'rgba(15, 23, 42, 0.06)',
  chipBg: '#F1F5F9',
  chipText: '#334155',
  inputBg: '#F8FAFC',
  shadow: '#0F172A',
  modalBg: '#FFFFFF',
  bubbleBg: '#F1F5F9',
  bubbleBorder: '#E2E8F0',
  heroText: '#FFFFFF',
  heroSubText: 'rgba(255, 255, 255, 0.86)',
  fabGradMid: '#059669',
};

export const FINTECH_DARK_COLORS: ThemeColors = {
  background: '#0B0F17',
  surface: '#131926',
  surfaceElevated: '#1C2436',
  card: '#131926',
  cardBorder: '#263147',
  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  primary: '#10B981',
  primaryLight: 'rgba(16, 185, 129, 0.16)',
  primaryDark: '#059669',
  primaryBg: 'rgba(16, 185, 129, 0.12)',
  primaryGlow: 'rgba(16, 185, 129, 0.24)',
  onPrimary: '#052E16',
  accent: '#38BDF8',
  accentBg: 'rgba(56, 189, 248, 0.12)',
  accentGlow: 'rgba(56, 189, 248, 0.22)',
  income: '#34D399',
  incomeBg: 'rgba(52, 211, 153, 0.12)',
  expense: '#F87171',
  expenseBg: 'rgba(248, 113, 113, 0.12)',
  warning: '#FBBF24',
  warningBg: 'rgba(251, 191, 36, 0.14)',
  danger: '#F87171',
  border: '#263147',
  divider: '#1E293B',
  tabBarBg: 'rgba(19, 25, 38, 0.96)',
  tabBarBorder: '#263147',
  heroGradientStart: '#0F172A',
  heroGradientMid: '#132238',
  heroGradientEnd: '#064E3B',
  gridLine: 'rgba(148, 163, 184, 0.08)',
  chipBg: '#1C2436',
  chipText: '#CBD5E1',
  inputBg: '#0F1522',
  shadow: '#000000',
  modalBg: '#131926',
  bubbleBg: '#1C2436',
  bubbleBorder: '#263147',
  heroText: '#F8FAFC',
  heroSubText: 'rgba(248, 250, 252, 0.84)',
  fabGradMid: '#059669',
};

export const LIGHT_COLORS: ThemeColors = {
  background: '#F4F7FB',
  surface: 'rgba(255, 255, 255, 0.68)',
  surfaceElevated: 'rgba(248, 250, 252, 0.64)',
  card: '#FFFFFF',
  cardBorder: '#CBD5E1',
  text: '#090D16',
  textSecondary: '#334155',
  textMuted: '#64748B',
  primary: '#0098B3',
  primaryLight: 'rgba(0, 152, 179, 0.12)',
  primaryDark: '#007A90',
  primaryBg: 'rgba(0, 152, 179, 0.10)',
  primaryGlow: 'rgba(0, 152, 179, 0.18)',
  onPrimary: '#FFFFFF',
  accent: '#6D28D9',
  accentBg: 'rgba(109, 40, 217, 0.10)',
  accentGlow: 'rgba(109, 40, 217, 0.18)',
  income: '#00A86B',
  incomeBg: 'rgba(0, 168, 107, 0.10)',
  expense: '#E11D48',
  expenseBg: 'rgba(225, 29, 72, 0.10)',
  warning: '#D97706',
  warningBg: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  border: '#CBD5E1',
  divider: '#E2E8F0',
  tabBarBg: 'rgba(255, 255, 255, 0.82)',
  tabBarBorder: 'rgba(0, 152, 179, 0.40)',
  heroGradientStart: '#0A2540',
  heroGradientMid: '#1E1B4B',
  heroGradientEnd: '#090D16',
  gridLine: 'rgba(0, 240, 255, 0.11)',
  chipBg: 'rgba(226, 232, 240, 0.66)',
  chipText: '#1E293B',
  inputBg: 'rgba(248, 250, 252, 0.66)',
  shadow: '#090D16',
  modalBg: 'rgba(255, 255, 255, 0.96)',
  bubbleBg: 'rgba(248, 250, 252, 0.92)',
  bubbleBorder: '#CBD5E1',
  heroText: '#FFFFFF',
  heroSubText: 'rgba(255, 255, 255, 0.85)',
  fabGradMid: '#0284C7',
};

export const DARK_COLORS: ThemeColors = {
  background: '#040711',
  surface: 'rgba(10, 15, 30, 0.64)',
  surfaceElevated: 'rgba(17, 25, 46, 0.58)',
  card: 'rgba(13, 20, 37, 0.88)',
  cardBorder: 'rgba(0, 240, 255, 0.26)',
  text: '#F0F9FF',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  primary: '#00F0FF',
  primaryLight: 'rgba(0, 240, 255, 0.16)',
  primaryDark: '#00B8D4',
  primaryBg: 'rgba(0, 240, 255, 0.12)',
  primaryGlow: 'rgba(0, 240, 255, 0.28)',
  onPrimary: '#050811',
  accent: '#8B5CF6',
  accentBg: 'rgba(139, 92, 246, 0.14)',
  accentGlow: 'rgba(139, 92, 246, 0.30)',
  income: '#00F59B',
  incomeBg: 'rgba(0, 245, 155, 0.12)',
  expense: '#FF2A85',
  expenseBg: 'rgba(255, 42, 133, 0.12)',
  warning: '#FFB800',
  warningBg: 'rgba(255, 184, 0, 0.14)',
  danger: '#FF3366',
  border: 'rgba(0, 240, 255, 0.26)',
  divider: '#152038',
  tabBarBg: 'rgba(10, 15, 30, 0.78)',
  tabBarBorder: 'rgba(0, 240, 255, 0.45)',
  heroGradientStart: '#07192F',
  heroGradientMid: '#101336',
  heroGradientEnd: '#040710',
  gridLine: 'rgba(0, 240, 255, 0.08)',
  chipBg: 'rgba(17, 25, 46, 0.62)',
  chipText: '#CBD5E1',
  inputBg: 'rgba(7, 12, 24, 0.62)',
  shadow: '#000000',
  modalBg: 'rgba(10, 15, 30, 0.94)',
  bubbleBg: 'rgba(17, 25, 46, 0.88)',
  bubbleBorder: '#1A2744',
  heroText: '#FFFFFF',
  heroSubText: 'rgba(226, 232, 240, 0.85)',
  fabGradMid: '#22D3EE',
};

export const CHIIKAWA_LIGHT_COLORS: ThemeColors = {
  background: '#FFFBF2',
  surface: 'rgba(255, 252, 245, 0.86)',
  surfaceElevated: 'rgba(255, 247, 232, 0.90)',
  card: '#FFFDF8',
  cardBorder: '#EED9BC',
  text: '#4A3525',
  textSecondary: '#7D6049',
  textMuted: '#A88E78',
  primary: '#E68A3E',
  primaryLight: 'rgba(230, 138, 62, 0.14)',
  primaryDark: '#C46D24',
  primaryBg: '#FFF0DC',
  primaryGlow: '#F2BC82',
  onPrimary: '#FFFDF9',
  accent: '#EC7E8B',
  accentBg: '#FFE8EC',
  accentGlow: '#F6B5BE',
  income: '#3E9B6E',
  incomeBg: '#E6F6EE',
  expense: '#D95B66',
  expenseBg: '#FDECEF',
  warning: '#D9861C',
  warningBg: '#FFF3DC',
  danger: '#D94B57',
  border: '#EED9BC',
  divider: '#F4E5CE',
  tabBarBg: 'rgba(255, 252, 244, 0.94)',
  tabBarBorder: '#EED6B5',
  heroGradientStart: '#F5A352',
  heroGradientMid: '#F08D6E',
  heroGradientEnd: '#E87D8E',
  gridLine: '#EBD6BB',
  chipBg: '#FFF3DF',
  chipText: '#6E503B',
  inputBg: 'rgba(255, 250, 240, 0.92)',
  shadow: '#B0763C',
  modalBg: 'rgba(255, 253, 248, 0.97)',
  bubbleBg: '#FFF7E8',
  bubbleBorder: '#F0CFA0',
  heroText: '#3E2718',
  heroSubText: 'rgba(62, 39, 24, 0.82)',
  fabGradMid: '#F08D6E',
};

export const CHIIKAWA_DARK_COLORS: ThemeColors = {
  background: '#1E1612',
  surface: 'rgba(42, 31, 25, 0.88)',
  surfaceElevated: 'rgba(54, 40, 32, 0.90)',
  card: '#2B201A',
  cardBorder: '#4C392E',
  text: '#FDF4E7',
  textSecondary: '#D8C2AE',
  textMuted: '#B89F8B',
  primary: '#FFB35C',
  primaryLight: 'rgba(255, 179, 92, 0.16)',
  primaryDark: '#E6943C',
  primaryBg: 'rgba(255, 179, 92, 0.16)',
  primaryGlow: 'rgba(255, 179, 92, 0.42)',
  onPrimary: '#1E1612',
  accent: '#FF98A4',
  accentBg: 'rgba(255, 152, 164, 0.16)',
  accentGlow: 'rgba(255, 152, 164, 0.42)',
  income: '#69CFA0',
  incomeBg: 'rgba(105, 207, 160, 0.15)',
  expense: '#FF8590',
  expenseBg: 'rgba(255, 133, 144, 0.16)',
  warning: '#FFC35C',
  warningBg: 'rgba(255, 195, 92, 0.16)',
  danger: '#FF707D',
  border: '#4C392E',
  divider: '#3C2D24',
  tabBarBg: 'rgba(38, 28, 22, 0.94)',
  tabBarBorder: '#574033',
  heroGradientStart: '#523424',
  heroGradientMid: '#46292B',
  heroGradientEnd: '#33201B',
  gridLine: '#443329',
  chipBg: 'rgba(58, 43, 34, 0.82)',
  chipText: '#E8D5C4',
  inputBg: 'rgba(34, 25, 20, 0.88)',
  shadow: '#000000',
  modalBg: 'rgba(43, 32, 26, 0.96)',
  bubbleBg: '#382A22',
  bubbleBorder: '#634A3B',
  heroText: '#FFF8EE',
  heroSubText: 'rgba(255, 240, 222, 0.84)',
  fabGradMid: '#F09A76',
};

export function getThemeColors(preset: ThemePreset, isDark: boolean): ThemeColors {
  if (preset === 'chiikawa') {
    return isDark ? CHIIKAWA_DARK_COLORS : CHIIKAWA_LIGHT_COLORS;
  }
  if (preset === 'cyberpunk') {
    return isDark ? DARK_COLORS : LIGHT_COLORS;
  }
  return isDark ? FINTECH_DARK_COLORS : FINTECH_LIGHT_COLORS;
}

export function getThemeRadius(preset: ThemePreset): ThemeRadius {
  if (preset === 'chiikawa') return CHIIKAWA_RADIUS;
  if (preset === 'cyberpunk') return CYBERPUNK_RADIUS;
  return FINTECH_RADIUS;
}

export interface CategoryMeta {
  color: string;
  bgColor: string;
  icon: string;
  label: string;
}

const FINTECH_CATEGORY_META_MAP: Record<string, CategoryMeta> = {
  '食': { color: '#D97706', bgColor: 'rgba(217, 119, 6, 0.12)', icon: 'Utensils', label: '食' },
  '衣': { color: '#BE185D', bgColor: 'rgba(190, 24, 93, 0.12)', icon: 'Shirt', label: '衣' },
  '住': { color: '#1D4ED8', bgColor: 'rgba(29, 78, 216, 0.12)', icon: 'Home', label: '住' },
  '行': { color: '#0369A1', bgColor: 'rgba(3, 105, 161, 0.12)', icon: 'TrainFront', label: '行' },
  '育樂': { color: '#6D28D9', bgColor: 'rgba(109, 40, 217, 0.12)', icon: 'Gamepad2', label: '育樂' },
  '學習費用': { color: '#0F766E', bgColor: 'rgba(15, 118, 110, 0.12)', icon: 'GraduationCap', label: '學習費用' },
  '醫療/雜項': { color: '#DC2626', bgColor: 'rgba(220, 38, 38, 0.12)', icon: 'HeartPulse', label: '醫療/雜項' },
  '收入': { color: '#047857', bgColor: 'rgba(4, 120, 87, 0.12)', icon: 'Wallet', label: '收入' },
  '投資': { color: '#1E40AF', bgColor: 'rgba(30, 64, 175, 0.12)', icon: 'TrendingUp', label: '投資' },
  '初始資產': { color: '#475569', bgColor: 'rgba(71, 85, 105, 0.14)', icon: 'Landmark', label: '初始資產' },
  '代墊款': { color: '#B45309', bgColor: 'rgba(180, 83, 9, 0.12)', icon: 'HandCoins', label: '代墊款' },
  '代墊回收': { color: '#0D9488', bgColor: 'rgba(13, 148, 136, 0.12)', icon: 'RotateCcw', label: '代墊回收' },
  '可報銷代墊': { color: '#B45309', bgColor: 'rgba(180, 83, 9, 0.12)', icon: 'Receipt', label: '可報銷代墊' },
  '可報銷/代墊費用': { color: '#B45309', bgColor: 'rgba(180, 83, 9, 0.12)', icon: 'Receipt', label: '可報銷/代墊費用' },
  '內部轉帳': { color: '#334155', bgColor: 'rgba(51, 65, 85, 0.12)', icon: 'ArrowLeftRight', label: '內部轉帳' },
};

const FINTECH_FALLBACK_PALETTE = [
  '#047857',
  '#1D4ED8',
  '#0369A1',
  '#6D28D9',
  '#D97706',
  '#BE185D',
  '#0F766E',
  '#DC2626',
  '#334155',
  '#B45309',
];

const CATEGORY_META_MAP: Record<string, CategoryMeta> = {
  '食': { color: '#FF7A00', bgColor: 'rgba(255, 122, 0, 0.14)', icon: 'Utensils', label: '食' },
  '衣': { color: '#FF2A85', bgColor: 'rgba(255, 42, 133, 0.14)', icon: 'Shirt', label: '衣' },
  '住': { color: '#6366F1', bgColor: 'rgba(99, 102, 241, 0.16)', icon: 'Home', label: '住' },
  '行': { color: '#00D2FF', bgColor: 'rgba(0, 210, 255, 0.14)', icon: 'TrainFront', label: '行' },
  '育樂': { color: '#A855F7', bgColor: 'rgba(168, 85, 247, 0.16)', icon: 'Gamepad2', label: '育樂' },
  '學習費用': { color: '#38BDF8', bgColor: 'rgba(56, 189, 248, 0.14)', icon: 'GraduationCap', label: '學習費用' },
  '醫療/雜項': { color: '#FF3366', bgColor: 'rgba(255, 51, 102, 0.14)', icon: 'HeartPulse', label: '醫療/雜項' },
  '收入': { color: '#00F59B', bgColor: 'rgba(0, 245, 155, 0.14)', icon: 'Wallet', label: '收入' },
  '投資': { color: '#00E5FF', bgColor: 'rgba(0, 229, 255, 0.14)', icon: 'TrendingUp', label: '投資' },
  '初始資產': { color: '#94A3B8', bgColor: 'rgba(148, 163, 184, 0.16)', icon: 'Landmark', label: '初始資產' },
  '代墊款': { color: '#FFB800', bgColor: 'rgba(255, 184, 0, 0.16)', icon: 'HandCoins', label: '代墊款' },
  '代墊回收': { color: '#2DD4BF', bgColor: 'rgba(45, 212, 191, 0.14)', icon: 'RotateCcw', label: '代墊回收' },
  '可報銷代墊': { color: '#FFB800', bgColor: 'rgba(255, 184, 0, 0.16)', icon: 'Receipt', label: '可報銷代墊' },
  '可報銷/代墊費用': { color: '#FFB800', bgColor: 'rgba(255, 184, 0, 0.16)', icon: 'Receipt', label: '可報銷/代墊費用' },
  '內部轉帳': { color: '#7DD3FC', bgColor: 'rgba(125, 211, 252, 0.14)', icon: 'ArrowLeftRight', label: '內部轉帳' },
};

const FALLBACK_PALETTE = [
  '#00D2FF',
  '#FF7A00',
  '#A855F7',
  '#00F59B',
  '#FF2A85',
  '#FFB800',
  '#38BDF8',
  '#818CF8',
  '#FF3366',
  '#2DD4BF',
];

const CHIIKAWA_CATEGORY_META_MAP: Record<string, CategoryMeta> = {
  '食': { color: '#F29C4B', bgColor: 'rgba(242, 156, 75, 0.16)', icon: 'Utensils', label: '食' },
  '衣': { color: '#89B4E0', bgColor: 'rgba(137, 180, 224, 0.16)', icon: 'Shirt', label: '衣' },
  '住': { color: '#9C8CC9', bgColor: 'rgba(156, 140, 201, 0.16)', icon: 'Home', label: '住' },
  '行': { color: '#67B98A', bgColor: 'rgba(103, 185, 138, 0.16)', icon: 'TrainFront', label: '行' },
  '育樂': { color: '#EC7E8B', bgColor: 'rgba(236, 126, 139, 0.16)', icon: 'Gamepad2', label: '育樂' },
  '學習費用': { color: '#C79AE2', bgColor: 'rgba(199, 154, 226, 0.16)', icon: 'GraduationCap', label: '學習費用' },
  '醫療/雜項': { color: '#E27D83', bgColor: 'rgba(226, 125, 131, 0.16)', icon: 'HeartPulse', label: '醫療/雜項' },
  '收入': { color: '#3E9B6E', bgColor: 'rgba(62, 155, 110, 0.16)', icon: 'Wallet', label: '收入' },
  '投資': { color: '#6BA6B8', bgColor: 'rgba(107, 166, 184, 0.16)', icon: 'TrendingUp', label: '投資' },
  '初始資產': { color: '#B5A18D', bgColor: 'rgba(181, 161, 141, 0.16)', icon: 'Landmark', label: '初始資產' },
  '代墊款': { color: '#E0A343', bgColor: 'rgba(224, 163, 67, 0.16)', icon: 'HandCoins', label: '代墊款' },
  '代墊回收': { color: '#6AB59E', bgColor: 'rgba(106, 181, 158, 0.16)', icon: 'RotateCcw', label: '代墊回收' },
  '可報銷代墊': { color: '#E0A343', bgColor: 'rgba(224, 163, 67, 0.16)', icon: 'Receipt', label: '可報銷代墊' },
  '可報銷/代墊費用': { color: '#E0A343', bgColor: 'rgba(224, 163, 67, 0.16)', icon: 'Receipt', label: '可報銷/代墊費用' },
  '內部轉帳': { color: '#89B4E0', bgColor: 'rgba(137, 180, 224, 0.16)', icon: 'ArrowLeftRight', label: '內部轉帳' },
};

const CHIIKAWA_FALLBACK_PALETTE = [
  '#F29C4B',
  '#EC7E8B',
  '#89B4E0',
  '#67B98A',
  '#9C8CC9',
  '#E0A343',
  '#C79AE2',
  '#6AB59E',
  '#E27D83',
  '#6BA6B8',
];

function hashColor(key: string, palette: readonly string[] = FALLBACK_PALETTE): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = key.charCodeAt(i) + ((hash << 5) - hash);
  }
  return palette[Math.abs(hash) % palette.length];
}

export function getCategoryMeta(
  category: string,
  preset: ThemePreset = 'fintech',
): CategoryMeta {
  const key = (category || '').trim();
  const map =
    preset === 'chiikawa'
      ? CHIIKAWA_CATEGORY_META_MAP
      : preset === 'cyberpunk'
        ? CATEGORY_META_MAP
        : FINTECH_CATEGORY_META_MAP;
  if (map[key]) {
    return map[key];
  }
  const palette =
    preset === 'chiikawa'
      ? CHIIKAWA_FALLBACK_PALETTE
      : preset === 'cyberpunk'
        ? FALLBACK_PALETTE
        : FINTECH_FALLBACK_PALETTE;
  const color = hashColor(key || 'other', palette);
  return {
    color,
    bgColor: `${color}22`,
    icon: 'Tag',
    label: key || '未分類',
  };
}

export interface AccountMeta {
  color: string;
  bgColor: string;
  icon: string;
  shortLabel: string;
}

const ACCOUNT_META_MAP: Record<string, AccountMeta> = {
  '現金': { color: '#00F59B', bgColor: 'rgba(0, 245, 155, 0.16)', icon: 'Banknote', shortLabel: '現金' },
  'LINE Pay': { color: '#00E5FF', bgColor: 'rgba(0, 229, 255, 0.16)', icon: 'Smartphone', shortLabel: 'LP' },
  'LINE Bank': { color: '#3B82F6', bgColor: 'rgba(59, 130, 246, 0.16)', icon: 'Building2', shortLabel: 'LB' },
  '郵局': { color: '#2DD4BF', bgColor: 'rgba(45, 212, 191, 0.16)', icon: 'Landmark', shortLabel: '郵局' },
  '永豐銀行': { color: '#FF3366', bgColor: 'rgba(255, 51, 102, 0.16)', icon: 'Landmark', shortLabel: '永豐' },
  '國泰世華': { color: '#FFB800', bgColor: 'rgba(255, 184, 0, 0.16)', icon: 'CreditCard', shortLabel: '國泰' },
  '玉山銀行': { color: '#A855F7', bgColor: 'rgba(168, 85, 247, 0.16)', icon: 'CreditCard', shortLabel: '玉山' },
  '悠遊卡': { color: '#818CF8', bgColor: 'rgba(129, 140, 248, 0.16)', icon: 'Ticket', shortLabel: '悠遊' },
  '街口支付': { color: '#FF7A00', bgColor: 'rgba(255, 122, 0, 0.16)', icon: 'Zap', shortLabel: '街口' },
  '台新Richart': { color: '#FF2A85', bgColor: 'rgba(255, 42, 133, 0.16)', icon: 'Wallet', shortLabel: 'Richart' },
};

export function getAccountMeta(account: string): AccountMeta {
  const key = (account || '').trim();
  if (ACCOUNT_META_MAP[key]) {
    return ACCOUNT_META_MAP[key];
  }
  const color = hashColor(key || 'account');
  return {
    color,
    bgColor: `${color}22`,
    icon: 'Wallet',
    shortLabel: key.slice(0, 4) || '帳戶',
  };
}
