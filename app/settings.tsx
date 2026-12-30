import React, { useCallback, useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Coins,
  Download,
  FolderKanban,
  Moon,
  RotateCcw,
  Smartphone,
  Sun,
  Upload,
  Wallet,
  X,
} from 'lucide-react-native';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { AccountManagerModal } from '@/components/settings/AccountManagerModal';
import { AdvancedAiModal } from '@/components/settings/AdvancedAiModal';
import { CategoryManagerModal } from '@/components/settings/CategoryManagerModal';
import { ConfirmResetModal } from '@/components/settings/ConfirmResetModal';
import { CurrencyFxModal } from '@/components/settings/CurrencyFxModal';
import { ExportBackupModal } from '@/components/settings/ExportBackupModal';
import { ImportDataModal } from '@/components/settings/ImportDataModal';
import { FeedbackState } from '@/components/settings/settingsHelpers';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { HudCard, MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { ApiService } from '@/services/apiService';
import { useLedgerStore } from '@/store/useLedgerStore';
import { ThemeMode } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { ChiikawaMascotSetting, ThemePreset } from '@/types/ledger';
import { DEFAULT_CHIIKAWA_COMPANION, getIntimacyLevel } from '@/utils/chiikawaCompanion';

interface ThemePresetOption {
  id: ThemePreset;
  label: string;
  subtitle: string;
  swatchBg: string;
  swatchBorder: string;
  swatchHeader: string;
  swatchRadius: number;
  headerRadius: number;
  dots: ReadonlyArray<string>;
}

const THEME_PRESET_OPTIONS: ReadonlyArray<ThemePresetOption> = [
  {
    id: 'fintech',
    label: '現代簡約',
    subtitle: 'Fintech',
    swatchBg: '#F8FAFC',
    swatchBorder: '#CBD5E1',
    swatchHeader: '#E2E8F0',
    swatchRadius: 8,
    headerRadius: 4,
    dots: ['#047857', '#0F172A'],
  },
  {
    id: 'cyberpunk',
    label: '賽博霓虹',
    subtitle: 'Cyberpunk',
    swatchBg: '#0B1120',
    swatchBorder: '#1E293B',
    swatchHeader: '#172540',
    swatchRadius: 4,
    headerRadius: 2,
    dots: ['#00F0FF', '#8B5CF6', '#FF2A85'],
  },
  {
    id: 'chiikawa',
    label: '奶油吉伊卡哇',
    subtitle: 'Chiikawa',
    swatchBg: '#FFFBF2',
    swatchBorder: '#EED9BC',
    swatchHeader: '#F5E1C8',
    swatchRadius: 12,
    headerRadius: 999,
    dots: ['#F5A352', '#EC7E8B'],
  },
];

const MASCOT_OPTIONS: ReadonlyArray<{
  id: ChiikawaMascotSetting;
  label: string;
  subtitle: string;
}> = [
  { id: 'chiikawa', label: '吉伊卡哇', subtitle: '軟萌努力家' },
  { id: 'hachiware', label: '小八貓', subtitle: '樂觀記帳擔當' },
  { id: 'usagi', label: '烏薩奇', subtitle: '元氣暴走兔' },
  { id: 'none', label: '暫時休息', subtitle: '隱藏吉祥物' },
];

type ActiveModal =
  | 'currency'
  | 'accounts'
  | 'categories'
  | 'import'
  | 'export'
  | 'ai'
  | 'reset'
  | null;

interface SettingRowProps {
  icon: React.ReactNode;
  iconBg: string;
  iconBorderColor: string;
  label: string;
  value?: string;
  valueColor?: string;
  valueBg?: string;
  valueBorderColor?: string;
  danger?: boolean;
  isLast?: boolean;
  onPress: () => void;
}

function SettingRow({
  icon,
  iconBg,
  iconBorderColor,
  label,
  value,
  valueColor,
  valueBg,
  valueBorderColor,
  danger,
  isLast,
  onPress,
}: SettingRowProps) {
  const { colors, radius, borderWidth } = useAppTheme();
  return (
    <SpringPressable
      onPress={onPress}
      pressedScale={0.98}
      haptic="selection"
      style={[
        styles.rowItem,
        !isLast && { borderBottomWidth: 1, borderBottomColor: colors.divider },
      ]}
    >
      <View
        style={[
          styles.rowIconBox,
          {
            backgroundColor: iconBg,
            borderColor: iconBorderColor,
            borderRadius: radius.sm,
            borderWidth,
          },
        ]}
      >
        {icon}
      </View>
      <Text
        style={[
          styles.rowLabel,
          { color: danger ? colors.danger : colors.text },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {value ? (
        <View
          style={[
            styles.valueBadge,
            {
              backgroundColor: valueBg ?? colors.surfaceElevated,
              borderColor: valueBorderColor ?? colors.border,
              borderRadius: radius.sm,
              borderWidth,
            },
          ]}
        >
          <Text
            style={[styles.rowValue, { color: valueColor ?? colors.textSecondary }]}
            numberOfLines={1}
          >
            {value}
          </Text>
        </View>
      ) : null}
      <ChevronRight size={16} color={danger ? colors.danger : colors.textMuted} />
    </SpringPressable>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, mode, preset, setMode, setPreset, isChiikawa, radius, borderWidth } =
    useAppTheme();
  const settings = useLedgerStore((s) => s.settings);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const setChiikawaCharacter = useLedgerStore((s) => s.setChiikawaCharacter);

  const companion = settings.chiikawaCompanion ?? DEFAULT_CHIIKAWA_COMPANION;
  const level = getIntimacyLevel(companion.intimacyExp);

  const handleSelectPreset = useCallback(
    (next: ThemePreset) => {
      console.log(`[Settings/handleSelectPreset] Update - Preset:${next}`);
      setPreset(next);
    },
    [setPreset],
  );

  const handleSelectMode = useCallback(
    (next: ThemeMode) => {
      console.log(`[Settings/handleSelectMode] Update - Mode:${next}`);
      setMode(next);
    },
    [setMode],
  );

  const handleSelectMascot = useCallback(
    async (character: ChiikawaMascotSetting) => {
      console.log(`[Settings/handleSelectMascot] Update - Character:${character}`);
      try {
        await setChiikawaCharacter(character);
      } catch (err) {
        console.warn('[Settings/handleSelectMascot] Error -', err);
      }
    },
    [setChiikawaCharacter],
  );

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);
  const [hasUserApiKey, setHasUserApiKey] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '2.0.4';

  const handleBack = useCallback(() => {
    console.log('[Settings/SettingsScreen] Back - Navigating back');
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [router]);

  const showFeedback = useCallback((fb: FeedbackState) => {
    setFeedback(fb);
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4500);
    return () => clearTimeout(timer);
  }, [feedback]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const userKey = await ApiService.getGeminiApiKey();
          console.log(`[Settings/SettingsScreen] FocusSyncUserApiKey - hasKey=${Boolean(userKey)}`);
          if (active) {
            setHasUserApiKey(Boolean(userKey));
          }
        } catch (err) {
          console.warn('[Settings/SettingsScreen] FocusSyncUserApiKeyFailed -', err);
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const aiStatusLabel = settings.simulate503
    ? '503 離線模擬'
    : hasUserApiKey
      ? '個人金鑰已就緒'
      : '離線規則引擎';

  const aiStatusColor = settings.simulate503
    ? colors.warning
    : hasUserApiKey
      ? colors.income
      : colors.accent;

  const aiStatusBg = settings.simulate503
    ? colors.warningBg
    : hasUserApiKey
      ? colors.incomeBg
      : colors.accentBg;

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <CyberNeuralBackground />
      <ScrollView
        style={styles.transparentBg}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={styles.headerTitleWrap}>
            <SpringPressable
              onPress={handleBack}
              pressedScale={0.93}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="返回"
              style={[
                styles.backButton,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.cardBorder,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            >
              <ArrowLeft size={18} color={colors.text} />
            </SpringPressable>
            <View
              style={[
                styles.titleAccent,
                {
                  backgroundColor: colors.primary,
                },
              ]}
            />
            <Text style={[styles.pageTitle, { color: colors.text }]}>系統設定</Text>
          </View>
          <View
            style={[
              styles.versionBadge,
              {
                backgroundColor: colors.primaryBg,
                borderColor: isChiikawa ? colors.primaryGlow : colors.primary,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          >
            <Text style={[styles.versionText, { color: colors.primary }]}>
              v{appVersion}
            </Text>
          </View>
        </View>

        {/* Feedback Banner */}
        {feedback ? (
          <View
            style={[
              styles.feedbackBanner,
              {
                backgroundColor:
                  feedback.type === 'success' ? colors.incomeBg : colors.expenseBg,
                borderColor:
                  feedback.type === 'success' ? colors.income : colors.expense,
                borderRadius: radius.md,
                borderWidth,
              },
            ]}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={16} color={colors.income} />
            ) : (
              <AlertTriangle size={16} color={colors.expense} />
            )}
            <Text
              style={[
                styles.feedbackText,
                {
                  color:
                    feedback.type === 'success' ? colors.income : colors.expense,
                },
              ]}
            >
              {feedback.message}
            </Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {/* Group 0: 外觀與主題風格 */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.primary }]}>
            外觀與主題風格
          </Text>
          <HudCard variant="primary" style={styles.appearanceCard}>
            <View style={styles.themeCardsRow}>
              {THEME_PRESET_OPTIONS.map((opt) => {
                const active = preset === opt.id;
                return (
                  <SpringPressable
                    key={opt.id}
                    onPress={() => handleSelectPreset(opt.id)}
                    pressedScale={0.97}
                    haptic="selection"
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${opt.label} ${opt.subtitle} 主題風格`}
                    style={[
                      styles.themePreviewCard,
                      {
                        backgroundColor: active ? colors.primaryBg : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.cardBorder,
                        borderRadius: radius.md,
                        borderWidth: active ? borderWidth + 1 : borderWidth,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.themeSwatch,
                        {
                          backgroundColor: opt.swatchBg,
                          borderColor: opt.swatchBorder,
                          borderRadius: opt.swatchRadius,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.themeSwatchHeader,
                          {
                            backgroundColor: opt.swatchHeader,
                            borderRadius: opt.headerRadius,
                          },
                        ]}
                      />
                      {active ? (
                        <View
                          style={[
                            styles.swatchCheckCircle,
                            { backgroundColor: colors.primary },
                          ]}
                        >
                          <Check size={10} color={colors.onPrimary} strokeWidth={3} />
                        </View>
                      ) : null}
                      <View style={styles.themeSwatchDotsRow}>
                        {opt.dots.map((dotColor) => (
                          <View
                            key={dotColor}
                            style={[styles.swatchDot, { backgroundColor: dotColor }]}
                          />
                        ))}
                      </View>
                    </View>
                    <View style={styles.themePreviewMeta}>
                      <Text
                        style={[
                          styles.themePreviewTitle,
                          { color: active ? colors.primary : colors.text },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                      <Text
                        style={[
                          styles.themePreviewSubtitle,
                          { color: active ? colors.primary : colors.textMuted },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.subtitle}
                      </Text>
                    </View>
                  </SpringPressable>
                );
              })}
            </View>

            {/* Color Mode Pill Row */}
            <View style={styles.modePillsRow}>
              {(
                [
                  {
                    key: 'light' as ThemeMode,
                    label: isChiikawa ? '奶油淺色' : '淺色',
                    Icon: Sun,
                  },
                  {
                    key: 'dark' as ThemeMode,
                    label: isChiikawa ? '可可深色' : '深色',
                    Icon: Moon,
                  },
                  {
                    key: 'system' as ThemeMode,
                    label: '跟隨系統',
                    Icon: Smartphone,
                  },
                ] as const
              ).map(({ key, label, Icon }) => {
                const active = mode === key;
                return (
                  <SpringPressable
                    key={key}
                    onPress={() => handleSelectMode(key)}
                    pressedScale={0.96}
                    haptic="selection"
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={label}
                    style={[
                      styles.modePill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.cardBorder,
                        borderRadius: radius.sm,
                        borderWidth,
                      },
                    ]}
                  >
                    <Icon
                      size={13}
                      color={active ? colors.onPrimary : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.modePillText,
                        { color: active ? colors.onPrimary : colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  </SpringPressable>
                );
              })}
            </View>
          </HudCard>
        </View>

        {/* Group 0.5: 召喚陪伴吉祥物 (Chiikawa preset only) */}
        {isChiikawa ? (
          <View style={styles.sectionBlock}>
            <View style={styles.mascotHeaderRow}>
              <Text style={[styles.sectionHeader, { color: colors.accent }]}>
                召喚陪伴吉祥物
              </Text>
              <View
                style={[
                  styles.mascotLevelBadge,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: colors.primaryGlow,
                    borderWidth,
                  },
                ]}
              >
                <Text style={[styles.mascotLevelText, { color: colors.primary }]}>
                  ★ {companion.stars} · Lv.{level.lv}
                </Text>
              </View>
            </View>
            <HudCard variant="accent" style={styles.appearanceCard}>
              <View style={styles.mascotGrid}>
                {MASCOT_OPTIONS.map((opt) => {
                  const active = companion.character === opt.id;
                  return (
                    <SpringPressable
                      key={opt.id}
                      onPress={() => handleSelectMascot(opt.id)}
                      pressedScale={0.96}
                      haptic="selection"
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${opt.label} ${opt.subtitle}`}
                      style={[
                        styles.mascotTile,
                        {
                          backgroundColor: active ? colors.primaryBg : colors.surfaceElevated,
                          borderColor: active ? colors.primary : colors.cardBorder,
                          borderRadius: radius.md,
                          borderWidth: active ? borderWidth + 0.5 : borderWidth,
                        },
                      ]}
                    >
                      {active ? (
                        <View
                          style={[
                            styles.mascotCheckBadge,
                            { backgroundColor: colors.primary },
                          ]}
                        >
                          <Check size={11} color={colors.onPrimary} strokeWidth={3} />
                        </View>
                      ) : null}
                      {opt.id === 'none' ? (
                        <View
                          style={[
                            styles.restIconCircle,
                            {
                              backgroundColor: colors.chipBg,
                              borderColor: colors.cardBorder,
                            },
                          ]}
                        >
                          <Moon size={20} color={colors.textSecondary} />
                        </View>
                      ) : (
                        <ChiikawaCharacterSprite
                          character={opt.id}
                          mood={active ? 'happy' : 'idle'}
                          size={42}
                          showOverlayBadge={false}
                        />
                      )}
                      <Text
                        style={[
                          styles.mascotLabel,
                          { color: active ? colors.primary : colors.text },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                      <Text
                        style={[styles.mascotSub, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {opt.subtitle}
                      </Text>
                    </SpringPressable>
                  );
                })}
              </View>
              <Text style={[styles.mascotCaption, { color: colors.textMuted }]}>
                吉祥物會陪伴於首頁總資產卡、預算頁與 AI 記帳對話；統計分析與錢包維持純淨版面。選擇「暫時休息」即可於全站隱藏。
              </Text>
            </HudCard>
          </View>
        ) : null}

        {/* Group 1: 帳務設定 */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.primary }]}>
            帳務設定
          </Text>
          <HudCard variant="primary" style={styles.groupCard}>
            <View style={[styles.groupInner, { borderRadius: radius.card }]}>
              <SettingRow
                icon={<Coins size={17} color={colors.primary} />}
                iconBg={colors.primaryBg}
                iconBorderColor={colors.primary}
                label="預設本位幣別與匯率"
                value={baseCurrency}
                valueColor={colors.primary}
                valueBg={colors.primaryBg}
                valueBorderColor={colors.primary}
                onPress={() => setActiveModal('currency')}
              />
              <SettingRow
                icon={<Wallet size={17} color={colors.primary} />}
                iconBg={colors.primaryBg}
                iconBorderColor={colors.border}
                label="帳戶管理"
                value={`${settings.accounts.length} 個帳戶`}
                onPress={() => setActiveModal('accounts')}
              />
              <SettingRow
                icon={<FolderKanban size={17} color={colors.accent} />}
                iconBg={colors.accentBg}
                iconBorderColor={colors.border}
                label="分類管理"
                value={`${settings.categories.length} 個分類`}
                isLast
                onPress={() => setActiveModal('categories')}
              />
            </View>
          </HudCard>
        </View>

        {/* Group 2: 進階 AI 設定 (Nebula Violet) */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.accent }]}>
            進階 AI 設定
          </Text>
          <HudCard variant="accent" glow style={styles.groupCard}>
            <View style={[styles.groupInner, { borderRadius: radius.card }]}>
              <SettingRow
                icon={<Bot size={17} color={colors.accent} />}
                iconBg={colors.accentBg}
                iconBorderColor={colors.accent}
                label="AI 與開發者設定"
                value={aiStatusLabel}
                valueColor={aiStatusColor}
                valueBg={aiStatusBg}
                valueBorderColor={aiStatusColor}
                isLast
                onPress={() => setActiveModal('ai')}
              />
            </View>
          </HudCard>
        </View>

        {/* Group 3: 資料與備份 */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.primary }]}>
            資料與備份
          </Text>
          <HudCard variant="primary" style={styles.groupCard}>
            <View style={[styles.groupInner, { borderRadius: radius.card }]}>
              <SettingRow
                icon={<Upload size={17} color={colors.income} />}
                iconBg={colors.incomeBg}
                iconBorderColor={colors.income}
                label="匯入 CSV 資料"
                onPress={() => setActiveModal('import')}
              />
              <SettingRow
                icon={<Download size={17} color={colors.primary} />}
                iconBg={colors.primaryBg}
                iconBorderColor={colors.primary}
                label="匯出備份（CSV / JSON）"
                onPress={() => setActiveModal('export')}
              />
              <SettingRow
                icon={<RotateCcw size={17} color={colors.danger} />}
                iconBg={colors.expenseBg}
                iconBorderColor={colors.danger}
                label="重置為預設測試資料"
                danger
                isLast
                onPress={() => setActiveModal('reset')}
              />
            </View>
          </HudCard>
        </View>

        {/* Footer System Status */}
        <View style={styles.footerRow}>
          <Text style={[styles.footerText, { color: colors.textMuted }]}>
            本地優先架構 · 版本 v{appVersion}
          </Text>
        </View>
      </ScrollView>

      {/* Single-layer Modals */}
      <CurrencyFxModal
        visible={activeModal === 'currency'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
      />
      <AccountManagerModal
        visible={activeModal === 'accounts'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
      />
      <CategoryManagerModal
        visible={activeModal === 'categories'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
      />
      <ImportDataModal
        visible={activeModal === 'import'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
      />
      <ExportBackupModal
        visible={activeModal === 'export'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
      />
      <AdvancedAiModal
        visible={activeModal === 'ai'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
        onApiKeyChange={setHasUserApiKey}
      />
      <ConfirmResetModal
        visible={activeModal === 'reset'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  transparentBg: {
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 40,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleAccent: {
    width: 4,
    height: 22,
    borderRadius: 2,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    letterSpacing: 0.6,
  },
  versionBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  versionText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 2,
    letterSpacing: 0.6,
    fontFamily: MONO_FONT,
  },
  groupCard: {
    padding: 0,
  },
  appearanceCard: {
    padding: 12,
    gap: 12,
  },
  themeCardsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  themePreviewCard: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 94,
    padding: 8,
    gap: 7,
  },
  themeSwatch: {
    position: 'relative',
    height: 44,
    borderWidth: 1,
    padding: 7,
    justifyContent: 'space-between',
  },
  themeSwatchHeader: {
    height: 7,
    width: '52%',
  },
  swatchCheckCircle: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 16,
    height: 16,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeSwatchDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  themePreviewMeta: {
    gap: 1,
    alignItems: 'center',
  },
  themePreviewTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  themePreviewSubtitle: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  modePillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  modePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  mascotHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mascotLevelBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  mascotLevelText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  mascotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mascotTile: {
    position: 'relative',
    flexBasis: '47%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 4,
  },
  mascotCheckBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 18,
    height: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mascotLabel: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  mascotSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  mascotCaption: {
    fontSize: 11,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  groupInner: {
    overflow: 'hidden',
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowIconBox: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  valueBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 136,
  },
  rowValue: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  footerRow: {
    alignItems: 'center',
    paddingTop: 4,
  },
  footerText: {
    fontSize: 11,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.4,
  },
});
