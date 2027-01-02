import React, { useCallback, useEffect, useState } from 'react';
import Constants from 'expo-constants';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Coins,
  Download,
  FolderKanban,
  Moon,
  Plus,
  Repeat,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react-native';
import { ChiikawaCharacterSprite } from '@/components/chiikawa/ChiikawaCharacterSprite';
import { AccountManagerModal } from '@/components/settings/AccountManagerModal';
import { AdvancedAiModal } from '@/components/settings/AdvancedAiModal';
import { CategoryManagerModal } from '@/components/settings/CategoryManagerModal';
import { CloudSyncModal } from '@/components/settings/CloudSyncModal';
import { ConfirmResetModal } from '@/components/settings/ConfirmResetModal';
import { CurrencyFxModal } from '@/components/settings/CurrencyFxModal';
import { ExportBackupModal } from '@/components/settings/ExportBackupModal';
import { ImportDataModal } from '@/components/settings/ImportDataModal';
import { SettingsModalFrame } from '@/components/settings/SettingsModalFrame';
import { FeedbackState } from '@/components/settings/settingsHelpers';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { HudCard, MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { ApiService } from '@/services/apiService';
import { loadCloudSyncConfig } from '@/services/cloudSyncService';
import { useLedgerStore } from '@/store/useLedgerStore';
import { ThemeMode } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { ChiikawaMascotSetting, ProjectLedger, ThemePreset } from '@/types/ledger';
import { AUTO_COMMIT_CAP_PRESETS, sanitizeAiAutoCommit } from '@/utils/aiAutoCommit';
import { DEFAULT_CHIIKAWA_COMPANION, getIntimacyLevel } from '@/utils/chiikawaCompanion';
import { formatMoney, getCurrencySymbol } from '@/utils/currency';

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
  | 'projects'
  | 'cloudSync'
  | 'import'
  | 'export'
  | 'ai'
  | 'reset'
  | null;

const PROJECT_COLOR_PRESETS: ReadonlyArray<string> = [
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#F59E0B',
  '#EF4444',
  '#EC4899',
  '#14B8A6',
];

interface SettingRowProps {
  icon: React.ReactNode;
  iconBg: string;
  iconBorderColor: string;
  label: string;
  value?: string;
  valueColor?: string;
  valueBg?: string;
  valueBorderColor?: string;
  badge?: string;
  badgeColor?: string;
  badgeBg?: string;
  badgeBorderColor?: string;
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
  badge,
  badgeColor,
  badgeBg,
  badgeBorderColor,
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
      {badge ? (
        <View
          style={[
            styles.valueBadge,
            {
              backgroundColor: badgeBg ?? colors.warningBg,
              borderColor: badgeBorderColor ?? colors.warning,
              borderRadius: radius.sm,
              borderWidth,
            },
          ]}
        >
          <Text
            style={[styles.rowValue, { color: badgeColor ?? colors.warning }]}
            numberOfLines={1}
          >
            {badge}
          </Text>
        </View>
      ) : null}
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
  const updateSettings = useLedgerStore((s) => s.updateSettings);
  const saveProjects = useLedgerStore((s) => s.saveProjects);

  const companion = settings.chiikawaCompanion ?? DEFAULT_CHIIKAWA_COMPANION;
  const level = getIntimacyLevel(companion.intimacyExp);
  const autoCommitConfig = sanitizeAiAutoCommit(settings.aiAutoCommit);
  const disableQuickManual = Boolean(settings.disableQuickManual);
  const baseCurrencySymbol = getCurrencySymbol(baseCurrency);
  const recurringRules = settings.recurringRules ?? [];
  const pendingRecurringDrafts = settings.pendingRecurringDrafts ?? [];
  const projects = settings.projects ?? [];
  const activeProjectCount = projects.filter((p) => !p.archived).length;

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
  const [hasCloudSync, setHasCloudSync] = useState(false);

  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState<string>(PROJECT_COLOR_PRESETS[0]);
  const [newProjectBudget, setNewProjectBudget] = useState('');
  const [projectInlineFeedback, setProjectInlineFeedback] = useState<FeedbackState | null>(null);
  const [projectBusy, setProjectBusy] = useState(false);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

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

  const handleCloseProjectsModal = useCallback(() => {
    setActiveModal(null);
    setNewProjectName('');
    setNewProjectBudget('');
    setProjectInlineFeedback(null);
    setConfirmDeleteProjectId(null);
  }, []);

  const handleAddProject = useCallback(async () => {
    if (projectBusy) return;
    const cleanName = newProjectName.trim();
    if (!cleanName) {
      setProjectInlineFeedback({ type: 'error', message: '請輸入專案名稱' });
      return;
    }
    let budgetLimit: number | undefined;
    const budgetText = newProjectBudget.trim();
    if (budgetText.length > 0) {
      const parsed = Number(budgetText);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setProjectInlineFeedback({ type: 'error', message: '預算上限須為大於 0 的數字' });
        return;
      }
      budgetLimit = parsed;
    }
    const nextProject: ProjectLedger = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      color: newProjectColor,
      ...(budgetLimit !== undefined ? { budgetLimit, currency: baseCurrency } : {}),
      archived: false,
    };
    setProjectBusy(true);
    setProjectInlineFeedback(null);
    console.log(
      `[Settings/ProjectModal] Add - name=${cleanName}, color=${newProjectColor}, budget=${budgetLimit ?? 'none'}`,
    );
    try {
      await saveProjects([...projects, nextProject]);
      setNewProjectName('');
      setNewProjectBudget('');
      const fb: FeedbackState = { type: 'success', message: `已新增專案「${cleanName}」` };
      setProjectInlineFeedback(fb);
      showFeedback(fb);
    } catch (err) {
      setProjectInlineFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '新增專案失敗',
      });
    } finally {
      setProjectBusy(false);
    }
  }, [baseCurrency, newProjectBudget, newProjectColor, newProjectName, projectBusy, projects, saveProjects, showFeedback]);

  const handleToggleProjectArchive = useCallback(
    async (project: ProjectLedger) => {
      if (projectBusy) return;
      setProjectBusy(true);
      setProjectInlineFeedback(null);
      const nextArchived = !project.archived;
      console.log(
        `[Settings/ProjectModal] ToggleArchive - id=${project.id}, archived=${nextArchived}`,
      );
      try {
        const nextProjects = projects.map((item) =>
          item.id === project.id ? { ...item, archived: nextArchived } : item,
        );
        await saveProjects(nextProjects);
        const fb: FeedbackState = {
          type: 'success',
          message: nextArchived
            ? `已封存專案「${project.name}」`
            : `已解除封存「${project.name}」`,
        };
        setProjectInlineFeedback(fb);
        showFeedback(fb);
      } catch (err) {
        setProjectInlineFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : '更新專案狀態失敗',
        });
      } finally {
        setProjectBusy(false);
      }
    },
    [projectBusy, projects, saveProjects, showFeedback],
  );

  const handleDeleteProject = useCallback(
    async (project: ProjectLedger) => {
      if (projectBusy) return;
      setProjectBusy(true);
      setProjectInlineFeedback(null);
      console.log(`[Settings/ProjectModal] Delete - id=${project.id}, name=${project.name}`);
      try {
        const nextProjects = projects.filter((item) => item.id !== project.id);
        await saveProjects(nextProjects);
        setConfirmDeleteProjectId(null);
        const fb: FeedbackState = { type: 'success', message: `已刪除專案「${project.name}」` };
        setProjectInlineFeedback(fb);
        showFeedback(fb);
      } catch (err) {
        setProjectInlineFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : '刪除專案失敗',
        });
      } finally {
        setProjectBusy(false);
      }
    },
    [projectBusy, projects, saveProjects, showFeedback],
  );

  const handleToggleDisableQuickManual = useCallback(
    async (disabled: boolean) => {
      console.log(`[Settings/handleToggleDisableQuickManual] Update - disabled=${disabled}`);
      try {
        await updateSettings({ disableQuickManual: disabled });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '儲存記帳模式設定失敗';
        console.warn('[Settings/handleToggleDisableQuickManual] Error -', msg);
        showFeedback({ type: 'error', message: msg });
      }
    },
    [showFeedback, updateSettings],
  );

  const handleToggleAutoCommit = useCallback(
    async (enabled: boolean) => {
      const next = sanitizeAiAutoCommit({ ...autoCommitConfig, enabled });
      console.log(
        `[Settings/handleToggleAutoCommit] Update - enabled=${next.enabled}, maxAmountBase=${next.maxAmountBase}`,
      );
      try {
        await updateSettings({ aiAutoCommit: next });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '儲存自動入帳設定失敗';
        console.warn('[Settings/handleToggleAutoCommit] Error -', msg);
        showFeedback({ type: 'error', message: msg });
      }
    },
    [autoCommitConfig, showFeedback, updateSettings],
  );

  const handleSelectAutoCommitCap = useCallback(
    async (maxAmountBase: number) => {
      const next = sanitizeAiAutoCommit({ ...autoCommitConfig, maxAmountBase });
      console.log(
        `[Settings/handleSelectAutoCommitCap] Update - enabled=${next.enabled}, maxAmountBase=${next.maxAmountBase}`,
      );
      try {
        await updateSettings({ aiAutoCommit: next });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '儲存金額上限失敗';
        console.warn('[Settings/handleSelectAutoCommitCap] Error -', msg);
        showFeedback({ type: 'error', message: msg });
      }
    },
    [autoCommitConfig, showFeedback, updateSettings],
  );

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
          const syncCfg = loadCloudSyncConfig();
          console.log(
            `[Settings/SettingsScreen] FocusSyncUserApiKey - hasKey=${Boolean(userKey)}, hasCloudSync=${Boolean(syncCfg?.token)}`,
          );
          if (active) {
            setHasUserApiKey(Boolean(userKey));
            setHasCloudSync(Boolean(syncCfg?.token));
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
                onPress={() => setActiveModal('categories')}
              />
              <SettingRow
                icon={<Repeat size={17} color={colors.primary} />}
                iconBg={colors.primaryBg}
                iconBorderColor={colors.primary}
                label="固定收支與分期"
                value={`${recurringRules.length} 條規則`}
                badge={
                  pendingRecurringDrafts.length > 0
                    ? `${pendingRecurringDrafts.length} 筆待確認`
                    : undefined
                }
                badgeColor={colors.warning}
                badgeBg={colors.warningBg}
                badgeBorderColor={colors.warning}
                onPress={() => router.push('/recurring' as Href)}
              />
              <SettingRow
                icon={<Briefcase size={17} color={colors.accent} />}
                iconBg={colors.accentBg}
                iconBorderColor={colors.accent}
                label="專案帳本管理"
                value={`${activeProjectCount} / ${projects.length} 個專案`}
                isLast
                onPress={() => setActiveModal('projects')}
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

        {/* Group 2.2: 記帳模式（關閉極速記帳） */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.primary }]}>
            記帳模式
          </Text>
          <HudCard variant="primary" style={styles.appearanceCard}>
            <View style={styles.autoCommitToggleRow}>
              <View style={styles.autoCommitTextCol}>
                <Text style={[styles.autoCommitTitle, { color: colors.text }]}>
                  關閉極速記帳
                </Text>
                <Text style={[styles.autoCommitDesc, { color: colors.textSecondary }]}>
                  開啟後點按「+」將直接進入 AI 智慧記帳並隱藏極速記帳分頁（編輯既有紀錄時仍可使用手動表單）。
                </Text>
              </View>
              <Switch
                value={disableQuickManual}
                onValueChange={handleToggleDisableQuickManual}
                accessibilityLabel="關閉極速記帳"
                trackColor={{ false: colors.chipBg, true: colors.primary }}
                thumbColor={disableQuickManual ? colors.onPrimary : colors.textMuted}
              />
            </View>
          </HudCard>
        </View>

        {/* Group 2.5: AI 自動入帳（5 秒可撤銷） */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.accent }]}>
            AI 自動入帳（5 秒可撤銷）
          </Text>
          <HudCard variant="accent" style={styles.appearanceCard}>
            <View style={styles.autoCommitToggleRow}>
              <View style={styles.autoCommitTextCol}>
                <Text style={[styles.autoCommitTitle, { color: colors.text }]}>
                  單筆解析成功自動寫入
                </Text>
                <Text style={[styles.autoCommitDesc, { color: colors.textSecondary }]}>
                  僅限單筆非離線備援、欄位完整且金額未超過上限時自動入帳，並顯示 5 秒撤銷列。
                </Text>
              </View>
              <Switch
                value={autoCommitConfig.enabled}
                onValueChange={handleToggleAutoCommit}
                accessibilityLabel="啟用 AI 自動入帳（5 秒可撤銷）"
                trackColor={{ false: colors.chipBg, true: colors.primary }}
                thumbColor={autoCommitConfig.enabled ? colors.onPrimary : colors.textMuted}
              />
            </View>

            <View
              style={[
                styles.autoCommitCapBlock,
                { borderTopColor: colors.divider },
                !autoCommitConfig.enabled && styles.autoCommitCapDimmed,
              ]}
            >
              <Text style={[styles.autoCommitCapLabel, { color: colors.textSecondary }]}>
                自動入帳單筆金額上限（{baseCurrency}）
              </Text>
              <View style={styles.autoCommitCapRow}>
                {AUTO_COMMIT_CAP_PRESETS.map((cap) => {
                  const active = autoCommitConfig.maxAmountBase === cap;
                  const label = `${baseCurrencySymbol}${cap.toLocaleString('en-US')}`;
                  return (
                    <SpringPressable
                      key={cap}
                      onPress={() => handleSelectAutoCommitCap(cap)}
                      pressedScale={0.96}
                      haptic="selection"
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`自動入帳上限 ${label}`}
                      style={[
                        styles.autoCommitCapPill,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceElevated,
                          borderColor: active ? colors.primary : colors.cardBorder,
                          borderRadius: radius.sm,
                          borderWidth,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.autoCommitCapText,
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
                icon={<Cloud size={17} color={colors.primary} />}
                iconBg={colors.primaryBg}
                iconBorderColor={colors.primary}
                label="雲端 E2E 同步與發票載具"
                value={hasCloudSync ? '已連線' : '未設定'}
                valueColor={hasCloudSync ? colors.income : colors.textSecondary}
                valueBg={hasCloudSync ? colors.incomeBg : colors.surfaceElevated}
                valueBorderColor={hasCloudSync ? colors.income : colors.border}
                onPress={() => setActiveModal('cloudSync')}
              />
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
      <SettingsModalFrame
        visible={activeModal === 'projects'}
        title="專案帳本管理"
        subtitle={`啟用中 ${activeProjectCount} 個 · 共 ${projects.length} 個專案`}
        onClose={handleCloseProjectsModal}
        accentVariant="accent"
      >
        {projectInlineFeedback ? (
          <View
            style={[
              styles.feedbackBanner,
              {
                backgroundColor:
                  projectInlineFeedback.type === 'success' ? colors.incomeBg : colors.expenseBg,
                borderColor:
                  projectInlineFeedback.type === 'success' ? colors.income : colors.expense,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          >
            {projectInlineFeedback.type === 'success' ? (
              <CheckCircle2 size={15} color={colors.income} />
            ) : (
              <AlertTriangle size={15} color={colors.expense} />
            )}
            <Text
              style={[
                styles.feedbackText,
                {
                  color:
                    projectInlineFeedback.type === 'success' ? colors.income : colors.expense,
                },
              ]}
            >
              {projectInlineFeedback.message}
            </Text>
          </View>
        ) : null}

        {/* Add Project Form */}
        <View
          style={[
            styles.projectFormCard,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              borderRadius: radius.md,
              borderWidth,
            },
          ]}
        >
          <Text style={[styles.projectFormTitle, { color: colors.text }]}>新增專案帳本</Text>
          <TextInput
            value={newProjectName}
            onChangeText={setNewProjectName}
            placeholder="例如：日本旅行、居家裝修"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.projectInput,
              {
                color: colors.text,
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          />
          <View style={styles.projectColorRow}>
            {PROJECT_COLOR_PRESETS.map((hex) => {
              const selected = newProjectColor === hex;
              return (
                <Pressable
                  key={hex}
                  onPress={() => setNewProjectColor(hex)}
                  accessibilityRole="button"
                  accessibilityLabel={`選擇顏色 ${hex}`}
                  style={[
                    styles.projectColorDotOuter,
                    {
                      borderColor: selected ? colors.text : 'transparent',
                    },
                  ]}
                >
                  <View style={[styles.projectColorDotInner, { backgroundColor: hex }]} />
                </Pressable>
              );
            })}
          </View>
          <View style={styles.projectBudgetAddRow}>
            <TextInput
              value={newProjectBudget}
              onChangeText={setNewProjectBudget}
              placeholder={`預算上限（選填，${baseCurrency}）`}
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              style={[
                styles.projectInput,
                styles.projectBudgetInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            />
            <SpringPressable
              onPress={handleAddProject}
              disabled={projectBusy}
              pressedScale={0.96}
              haptic="light"
              style={[
                styles.projectAddBtn,
                {
                  backgroundColor: colors.accent,
                  borderRadius: radius.sm,
                  opacity: projectBusy ? 0.65 : 1,
                },
              ]}
            >
              {projectBusy ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <>
                  <Plus size={15} color={colors.onPrimary} strokeWidth={2.5} />
                  <Text style={[styles.projectAddBtnText, { color: colors.onPrimary }]}>新增</Text>
                </>
              )}
            </SpringPressable>
          </View>
        </View>

        {/* Project List */}
        {projects.length === 0 ? (
          <Text style={[styles.projectEmptyText, { color: colors.textMuted }]}>
            尚未建立任何專案帳本
          </Text>
        ) : (
          <View style={styles.projectList}>
            {projects.map((proj) => {
              const isConfirmingDelete = confirmDeleteProjectId === proj.id;
              return (
                <View
                  key={proj.id}
                  style={[
                    styles.projectItemRow,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      borderWidth,
                      opacity: proj.archived ? 0.72 : 1,
                    },
                  ]}
                >
                  <View style={styles.projectItemInfo}>
                    <View
                      style={[
                        styles.projectListDot,
                        { backgroundColor: proj.color || colors.accent },
                      ]}
                    />
                    <View style={styles.projectItemTextCol}>
                      <View style={styles.projectNameLine}>
                        <Text
                          style={[styles.projectItemName, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {proj.name}
                        </Text>
                        {proj.archived ? (
                          <View
                            style={[
                              styles.projectArchivedBadge,
                              {
                                backgroundColor: colors.chipBg,
                                borderColor: colors.border,
                                borderRadius: radius.sm,
                                borderWidth,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.projectArchivedText,
                                { color: colors.textMuted },
                              ]}
                            >
                              已封存
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {typeof proj.budgetLimit === 'number' && proj.budgetLimit > 0 ? (
                        <Text
                          style={[styles.projectBudgetLabel, { color: colors.textSecondary }]}
                        >
                          預算上限：{formatMoney(proj.budgetLimit, proj.currency || baseCurrency)}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  {isConfirmingDelete ? (
                    <View style={styles.projectItemActions}>
                      <Pressable
                        onPress={() => setConfirmDeleteProjectId(null)}
                        disabled={projectBusy}
                        style={[
                          styles.projectSmallBtn,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        <Text style={[styles.projectSmallBtnText, { color: colors.textSecondary }]}>
                          取消
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleDeleteProject(proj)}
                        disabled={projectBusy}
                        style={[
                          styles.projectSmallBtn,
                          {
                            backgroundColor: colors.expense,
                            borderColor: colors.expense,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        <Text style={[styles.projectSmallBtnText, { color: colors.onPrimary }]}>
                          刪除
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.projectItemActions}>
                      <Pressable
                        onPress={() => handleToggleProjectArchive(proj)}
                        disabled={projectBusy}
                        accessibilityRole="button"
                        accessibilityLabel={proj.archived ? `解除封存 ${proj.name}` : `封存 ${proj.name}`}
                        style={[
                          styles.projectIconBtn,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        {proj.archived ? (
                          <ArchiveRestore size={15} color={colors.income} />
                        ) : (
                          <Archive size={15} color={colors.textSecondary} />
                        )}
                      </Pressable>
                      <Pressable
                        onPress={() => setConfirmDeleteProjectId(proj.id)}
                        disabled={projectBusy}
                        accessibilityRole="button"
                        accessibilityLabel={`刪除專案 ${proj.name}`}
                        style={[
                          styles.projectIconBtn,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        <Trash2 size={15} color={colors.danger} />
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </SettingsModalFrame>
      <CloudSyncModal
        visible={activeModal === 'cloudSync'}
        onClose={() => setActiveModal(null)}
        onFeedback={showFeedback}
        onConfigChange={(cfg) => setHasCloudSync(Boolean(cfg?.token))}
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
  autoCommitToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  autoCommitTextCol: {
    flex: 1,
    gap: 3,
  },
  autoCommitTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  autoCommitDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  autoCommitCapBlock: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  autoCommitCapDimmed: {
    opacity: 0.6,
  },
  autoCommitCapLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  autoCommitCapRow: {
    flexDirection: 'row',
    gap: 8,
  },
  autoCommitCapPill: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
  },
  autoCommitCapText: {
    fontSize: 11.5,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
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
  projectFormCard: {
    padding: 12,
    gap: 10,
  },
  projectFormTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  projectInput: {
    minHeight: 38,
    paddingHorizontal: 11,
    paddingVertical: 7,
    fontSize: 13.5,
    fontWeight: '600',
  },
  projectColorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  projectColorDotOuter: {
    width: 28,
    height: 28,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectColorDotInner: {
    width: 20,
    height: 20,
    borderRadius: 999,
  },
  projectBudgetAddRow: {
    flexDirection: 'row',
    gap: 8,
  },
  projectBudgetInput: {
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  projectAddBtn: {
    minWidth: 74,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
  },
  projectAddBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  projectEmptyText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 14,
  },
  projectList: {
    gap: 8,
  },
  projectItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
  },
  projectItemInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  projectListDot: {
    width: 12,
    height: 12,
    borderRadius: 999,
    flexShrink: 0,
  },
  projectItemTextCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  projectNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  projectItemName: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  projectArchivedBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  projectArchivedText: {
    fontSize: 10,
    fontWeight: '700',
  },
  projectBudgetLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  projectItemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  projectIconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectSmallBtn: {
    minHeight: 30,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectSmallBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
