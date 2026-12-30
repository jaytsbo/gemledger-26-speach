import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
  X,
} from 'lucide-react-native';
import { SettingsModalFrame } from '@/components/settings/SettingsModalFrame';
import { CyberNeuralBackground } from '@/components/ui/CyberNeuralBackground';
import { EmptyStateCard } from '@/components/ui/EmptyStateCard';
import { HudReticle, MONO_FONT } from '@/components/ui/HudReticle';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useLedgerStore } from '@/store/useLedgerStore';
import { useAppTheme } from '@/theme/ThemeContext';
import {
  CurrencyCode,
  RecurringFrequency,
  RecurringMode,
  RecurringPendingDraft,
  RecurringRule,
  SUPPORTED_CURRENCIES,
} from '@/types/ledger';
import { formatMoney } from '@/utils/currency';
import { getLocalDateStr, isValidCalendarDate } from '@/utils/dateTime';

interface FeedbackBannerState {
  type: 'success' | 'info' | 'error';
  message: string;
}

interface RuleFormState {
  name: string;
  flow: 'expense' | 'income';
  amountText: string;
  currency: CurrencyCode;
  account: string;
  category: string;
  frequency: RecurringFrequency;
  dayOfCycleText: string;
  mode: RecurringMode;
  totalInstallmentsText: string;
  nextDueDate: string;
  note: string;
}

const FREQUENCY_OPTIONS: ReadonlyArray<{ key: RecurringFrequency; label: string }> = [
  { key: 'weekly', label: '每週' },
  { key: 'monthly', label: '每月' },
  { key: 'yearly', label: '每年' },
];

const MODE_OPTIONS: ReadonlyArray<{ key: RecurringMode; label: string; desc: string }> = [
  { key: 'auto_post', label: '自動入帳', desc: '到期自動建立交易紀錄' },
  { key: 'draft', label: '待確認草稿', desc: '到期列入待確認清單，手動確認後入帳' },
];

function getFrequencyLabel(frequency: RecurringFrequency, dayOfCycle: number): string {
  const safeDay = Number.isFinite(dayOfCycle) ? Math.trunc(dayOfCycle) : 1;
  if (frequency === 'weekly') return `每週 · 第 ${safeDay} 天`;
  if (frequency === 'yearly') return `每年 · 第 ${safeDay} 日`;
  return `每月 ${safeDay} 日`;
}

function buildInitialForm(
  rule: RecurringRule | null,
  defaults: {
    baseCurrency: CurrencyCode;
    account: string;
    category: string;
  },
): RuleFormState {
  if (rule) {
    return {
      name: rule.name,
      flow: rule.amount >= 0 ? 'income' : 'expense',
      amountText: String(Math.abs(rule.amount)),
      currency: rule.currency,
      account: rule.account,
      category: rule.category,
      frequency: rule.frequency,
      dayOfCycleText: String(rule.dayOfCycle),
      mode: rule.mode,
      totalInstallmentsText:
        typeof rule.totalInstallments === 'number' && rule.totalInstallments > 0
          ? String(rule.totalInstallments)
          : '',
      nextDueDate: rule.nextDueDate,
      note: rule.note ?? '',
    };
  }

  const today = getLocalDateStr();
  const dayNum = Number(today.slice(8, 10)) || 1;
  return {
    name: '',
    flow: 'expense',
    amountText: '',
    currency: defaults.baseCurrency,
    account: defaults.account,
    category: defaults.category,
    frequency: 'monthly',
    dayOfCycleText: String(dayNum),
    mode: 'auto_post',
    totalInstallmentsText: '',
    nextDueDate: today,
    note: '',
  };
}

function generateRuleId(): string {
  return `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export default function RecurringScreen() {
  const router = useRouter();
  const {
    colors,
    isDark,
    isFintech,
    isChiikawa,
    radius,
    borderWidth,
    showHudReticle,
  } = useAppTheme();

  const settings = useLedgerStore((s) => s.settings);
  const baseCurrency = useLedgerStore((s) => s.baseCurrency);
  const saveRecurringRules = useLedgerStore((s) => s.saveRecurringRules);
  const processDueRecurringRules = useLedgerStore((s) => s.processDueRecurringRules);
  const confirmPendingRecurringDraft = useLedgerStore((s) => s.confirmPendingRecurringDraft);
  const dismissPendingRecurringDraft = useLedgerStore((s) => s.dismissPendingRecurringDraft);

  const rules = settings.recurringRules ?? [];
  const pendingDrafts = settings.pendingRecurringDrafts ?? [];

  const [feedback, setFeedback] = useState<FeedbackBannerState | null>(null);
  const [isCheckingDue, setIsCheckingDue] = useState(false);
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [confirmDeleteRuleId, setConfirmDeleteRuleId] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [form, setForm] = useState<RuleFormState>(() =>
    buildInitialForm(null, {
      baseCurrency,
      account: settings.accounts[0] ?? '現金',
      category: settings.categories[0] ?? '其他',
    }),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const busyActionRef = useRef(false);

  const currencyOptions = useMemo<CurrencyCode[]>(() => {
    const baseList =
      settings.currencies && settings.currencies.length > 0
        ? settings.currencies
        : [...SUPPORTED_CURRENCIES];
    const unique = new Set<CurrencyCode>(baseList);
    unique.add(baseCurrency);
    if (editingRule?.currency) unique.add(editingRule.currency);
    return Array.from(unique);
  }, [baseCurrency, editingRule?.currency, settings.currencies]);

  const accountOptions = useMemo<string[]>(() => {
    const unique = new Set<string>(settings.accounts ?? []);
    if (editingRule?.account) unique.add(editingRule.account);
    return Array.from(unique);
  }, [editingRule?.account, settings.accounts]);

  const categoryOptions = useMemo<string[]>(() => {
    const unique = new Set<string>(settings.categories ?? []);
    if (editingRule?.category) unique.add(editingRule.category);
    return Array.from(unique);
  }, [editingRule?.category, settings.categories]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const handleBack = useCallback(() => {
    console.log('[Recurring/RecurringScreen] Back - Navigating back');
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/settings');
    }
  }, [router]);

  const openCreateModal = useCallback(() => {
    console.log('[Recurring/RecurringScreen] OpenCreateModal - New rule');
    setEditingRule(null);
    setFormError(null);
    setForm(
      buildInitialForm(null, {
        baseCurrency,
        account: settings.accounts[0] ?? '現金',
        category: settings.categories[0] ?? '其他',
      }),
    );
    setModalVisible(true);
  }, [baseCurrency, settings.accounts, settings.categories]);

  const openEditModal = useCallback(
    (rule: RecurringRule) => {
      console.log(`[Recurring/RecurringScreen] OpenEditModal - id=${rule.id}, name=${rule.name}`);
      setEditingRule(rule);
      setFormError(null);
      setForm(
        buildInitialForm(rule, {
          baseCurrency,
          account: settings.accounts[0] ?? '現金',
          category: settings.categories[0] ?? '其他',
        }),
      );
      setModalVisible(true);
    },
    [baseCurrency, settings.accounts, settings.categories],
  );

  const handleCloseModal = useCallback(() => {
    if (isSavingForm) return;
    setModalVisible(false);
    setEditingRule(null);
    setFormError(null);
  }, [isSavingForm]);

  const handleCheckDue = useCallback(async () => {
    if (isCheckingDue) return;
    setIsCheckingDue(true);
    console.log('[Recurring/handleCheckDue] Start - Manual due check triggered');
    try {
      const res = await processDueRecurringRules();
      const message =
        res.autoPosted > 0 || res.drafted > 0
          ? `已自動入帳 ${res.autoPosted} 筆、新增草稿 ${res.drafted} 筆`
          : '目前沒有到期項目';
      setFeedback({
        type: res.autoPosted > 0 || res.drafted > 0 ? 'success' : 'info',
        message,
      });
      console.log(
        `[Recurring/handleCheckDue] Done - autoPosted=${res.autoPosted}, drafted=${res.drafted}`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : '檢查到期項目失敗';
      console.warn('[Recurring/handleCheckDue] Error -', message);
      setFeedback({ type: 'error', message });
    } finally {
      setIsCheckingDue(false);
    }
  }, [isCheckingDue, processDueRecurringRules]);

  const handleConfirmDraft = useCallback(
    async (draft: RecurringPendingDraft) => {
      if (busyDraftId) return;
      setBusyDraftId(draft.id);
      console.log(
        `[Recurring/handleConfirmDraft] Start - draftId=${draft.id}, name=${draft.input.name}`,
      );
      try {
        await confirmPendingRecurringDraft(draft.id);
        setFeedback({
          type: 'success',
          message: `已確認入帳「${draft.input.name}」`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : '確認入帳失敗';
        console.warn('[Recurring/handleConfirmDraft] Error -', message);
        setFeedback({ type: 'error', message });
      } finally {
        setBusyDraftId(null);
      }
    },
    [busyDraftId, confirmPendingRecurringDraft],
  );

  const handleDismissDraft = useCallback(
    async (draft: RecurringPendingDraft) => {
      if (busyDraftId) return;
      setBusyDraftId(draft.id);
      console.log(
        `[Recurring/handleDismissDraft] Start - draftId=${draft.id}, name=${draft.input.name}`,
      );
      try {
        await dismissPendingRecurringDraft(draft.id);
        setFeedback({
          type: 'info',
          message: `已略過待確認草稿「${draft.input.name}」`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : '略過草稿失敗';
        console.warn('[Recurring/handleDismissDraft] Error -', message);
        setFeedback({ type: 'error', message });
      } finally {
        setBusyDraftId(null);
      }
    },
    [busyDraftId, dismissPendingRecurringDraft],
  );

  const handleTogglePause = useCallback(
    async (rule: RecurringRule) => {
      if (busyRuleId) return;
      setBusyRuleId(rule.id);
      const nextPaused = !rule.paused;
      console.log(
        `[Recurring/handleTogglePause] Update - id=${rule.id}, paused=${rule.paused} -> ${nextPaused}`,
      );
      try {
        const nextRules = rules.map((item) =>
          item.id === rule.id ? { ...item, paused: nextPaused } : item,
        );
        await saveRecurringRules(nextRules);
        setFeedback({
          type: 'info',
          message: nextPaused ? `已暫停「${rule.name}」` : `已恢復「${rule.name}」`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : '更新規則狀態失敗';
        console.warn('[Recurring/handleTogglePause] Error -', message);
        setFeedback({ type: 'error', message });
      } finally {
        setBusyRuleId(null);
      }
    },
    [busyRuleId, rules, saveRecurringRules],
  );

  const handleConfirmDelete = useCallback(
    async (rule: RecurringRule) => {
      if (busyRuleId) return;
      setBusyRuleId(rule.id);
      console.log(`[Recurring/handleConfirmDelete] Delete - id=${rule.id}, name=${rule.name}`);
      try {
        const nextRules = rules.filter((item) => item.id !== rule.id);
        await saveRecurringRules(nextRules);
        setConfirmDeleteRuleId(null);
        setFeedback({
          type: 'success',
          message: `已刪除規則「${rule.name}」`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : '刪除規則失敗';
        console.warn('[Recurring/handleConfirmDelete] Error -', message);
        setFeedback({ type: 'error', message });
      } finally {
        setBusyRuleId(null);
      }
    },
    [busyRuleId, rules, saveRecurringRules],
  );

  const handleSelectFrequency = useCallback((frequency: RecurringFrequency) => {
    setForm((prev) => {
      const currentDay = Number(prev.dayOfCycleText);
      const nextDay =
        frequency === 'weekly' && (!Number.isInteger(currentDay) || currentDay < 1 || currentDay > 7)
          ? '1'
          : prev.dayOfCycleText || '1';
      return { ...prev, frequency, dayOfCycleText: nextDay };
    });
  }, []);

  const handleSaveRule = useCallback(async () => {
    if (busyActionRef.current) return;
    setFormError(null);

    const name = form.name.trim();
    if (!name) {
      setFormError('請輸入項目名稱');
      return;
    }

    const absAmount = Number(form.amountText.trim());
    if (!Number.isFinite(absAmount) || absAmount <= 0) {
      setFormError('請輸入大於 0 的有效金額');
      return;
    }

    const currency = form.currency.trim().toUpperCase() as CurrencyCode;
    if (!currency) {
      setFormError('請選擇幣別');
      return;
    }

    const account = form.account.trim();
    if (!account) {
      setFormError('請選擇帳戶');
      return;
    }

    const category = form.category.trim();
    if (!category) {
      setFormError('請選擇分類');
      return;
    }

    const maxDay = form.frequency === 'weekly' ? 7 : 31;
    const dayRaw = Number(form.dayOfCycleText.trim());
    if (!Number.isInteger(dayRaw) || dayRaw < 1 || dayRaw > maxDay) {
      setFormError(
        form.frequency === 'weekly'
          ? '週期日請輸入 1 到 7 之間的整數'
          : '週期日請輸入 1 到 31 之間的整數',
      );
      return;
    }

    const nextDueDate = form.nextDueDate.trim();
    if (!isValidCalendarDate(nextDueDate)) {
      setFormError('下次到期日格式須為有效的 YYYY-MM-DD');
      return;
    }

    let totalInstallments: number | undefined;
    const totalText = form.totalInstallmentsText.trim();
    if (totalText.length > 0) {
      const parsedTotal = Number(totalText);
      if (!Number.isInteger(parsedTotal) || parsedTotal < 1) {
        setFormError('分期總期數須為大於等於 1 的整數，或留空表示無限期');
        return;
      }
      totalInstallments = parsedTotal;
    }

    const signedAmount = form.flow === 'income' ? Math.abs(absAmount) : -Math.abs(absAmount);
    const trimmedNote = form.note.trim();

    const savedRule: RecurringRule = {
      id: editingRule ? editingRule.id : generateRuleId(),
      name,
      amount: signedAmount,
      currency,
      account,
      category,
      frequency: form.frequency,
      dayOfCycle: dayRaw,
      mode: form.mode,
      ...(totalInstallments !== undefined ? { totalInstallments } : {}),
      completedInstallments: editingRule ? editingRule.completedInstallments : 0,
      nextDueDate,
      paused: editingRule ? editingRule.paused : false,
      ...(trimmedNote ? { note: trimmedNote } : {}),
      ...(editingRule?.tags?.length ? { tags: [...editingRule.tags] } : {}),
      ...(editingRule?.projectId ? { projectId: editingRule.projectId } : {}),
    };

    const nextRules = editingRule
      ? rules.map((item) => (item.id === editingRule.id ? savedRule : item))
      : [savedRule, ...rules];

    busyActionRef.current = true;
    setIsSavingForm(true);
    console.log(
      `[Recurring/RuleModal] Save - mode=${editingRule ? 'edit' : 'create'}, id=${savedRule.id}, name=${savedRule.name}, amount=${savedRule.amount}, freq=${savedRule.frequency}, due=${savedRule.nextDueDate}`,
    );
    try {
      await saveRecurringRules(nextRules);
      setModalVisible(false);
      setEditingRule(null);
      setFeedback({
        type: 'success',
        message: editingRule ? `已更新規則「${savedRule.name}」` : `已新增規則「${savedRule.name}」`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '儲存規則失敗';
      console.warn('[Recurring/RuleModal] SaveError -', message);
      setFormError(message);
    } finally {
      busyActionRef.current = false;
      setIsSavingForm(false);
    }
  }, [editingRule, form, rules, saveRecurringRules]);

  const activeRuleCount = rules.filter((r) => !r.paused).length;
  const cardBorderColor = showHudReticle && isDark ? colors.primaryGlow : colors.cardBorder;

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
          <View style={styles.headerLeft}>
            <SpringPressable
              onPress={handleBack}
              pressedScale={0.93}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel="返回"
              style={[
                styles.backBtn,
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
            <View style={[styles.titleAccent, { backgroundColor: colors.primary }]} />
            <Text
              style={[
                styles.pageTitle,
                { color: colors.text, fontFamily: isFintech ? undefined : MONO_FONT },
              ]}
              numberOfLines={1}
            >
              固定收支與分期
            </Text>
          </View>

          <SpringPressable
            onPress={openCreateModal}
            pressedScale={0.96}
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel="新增規則"
            style={[
              styles.addHeaderBtn,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.sm,
              },
            ]}
          >
            <Plus size={14} color={colors.onPrimary} strokeWidth={2.6} />
            <Text style={[styles.addHeaderBtnText, { color: colors.onPrimary }]}>
              新增規則
            </Text>
          </SpringPressable>
        </View>

        {/* Summary + Manual Check Bar */}
        <View
          style={[
            styles.summaryBar,
            {
              backgroundColor: colors.card,
              borderColor: cardBorderColor,
              borderRadius: radius.card,
              borderWidth,
            },
          ]}
        >
          {showHudReticle ? <HudReticle variant="primary" /> : null}
          <View style={styles.summaryStats}>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
              啟用中{' '}
              <Text style={[styles.summaryValue, { color: colors.primary }]}>
                {activeRuleCount}
              </Text>{' '}
              / 共{' '}
              <Text style={[styles.summaryValue, { color: colors.text }]}>{rules.length}</Text> 條
              {pendingDrafts.length > 0 ? (
                <Text style={{ color: colors.warning }}>
                  {'  ·  '}待確認 {pendingDrafts.length}
                </Text>
              ) : null}
            </Text>
          </View>
          <SpringPressable
            onPress={handleCheckDue}
            disabled={isCheckingDue}
            pressedScale={0.96}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel="立即檢查到期項目"
            style={[
              styles.checkDueBtn,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.primary,
                borderRadius: radius.sm,
                borderWidth,
                opacity: isCheckingDue ? 0.65 : 1,
              },
            ]}
          >
            {isCheckingDue ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <RefreshCw size={13} color={colors.primary} />
            )}
            <Text style={[styles.checkDueBtnText, { color: colors.primary }]}>
              立即檢查到期項目
            </Text>
          </SpringPressable>
        </View>

        {/* Feedback Banner */}
        {feedback ? (
          <View
            style={[
              styles.feedbackBanner,
              {
                backgroundColor:
                  feedback.type === 'success'
                    ? colors.incomeBg
                    : feedback.type === 'error'
                      ? colors.expenseBg
                      : colors.primaryBg,
                borderColor:
                  feedback.type === 'success'
                    ? colors.income
                    : feedback.type === 'error'
                      ? colors.expense
                      : colors.primary,
                borderRadius: radius.md,
                borderWidth,
              },
            ]}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={16} color={colors.income} />
            ) : feedback.type === 'error' ? (
              <AlertTriangle size={16} color={colors.expense} />
            ) : (
              <CalendarClock size={16} color={colors.primary} />
            )}
            <Text
              style={[
                styles.feedbackText,
                {
                  color:
                    feedback.type === 'success'
                      ? colors.income
                      : feedback.type === 'error'
                        ? colors.expense
                        : colors.primary,
                },
              ]}
            >
              {feedback.message}
            </Text>
            <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
              <X size={15} color={colors.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {/* Pending Drafts Section */}
        {pendingDrafts.length > 0 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeader, { color: colors.warning }]}>
                待確認草稿
              </Text>
              <View
                style={[
                  styles.countPill,
                  {
                    backgroundColor: colors.warningBg,
                    borderColor: colors.warning,
                    borderRadius: radius.sm,
                    borderWidth,
                  },
                ]}
              >
                <Text style={[styles.countPillText, { color: colors.warning }]}>
                  {pendingDrafts.length}
                </Text>
              </View>
            </View>

            <View style={styles.cardList}>
              {pendingDrafts.map((draft) => {
                const isExpense = draft.input.amount < 0;
                const busy = busyDraftId === draft.id;
                return (
                  <View
                    key={draft.id}
                    style={[
                      styles.itemCard,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.warning,
                        borderRadius: radius.card,
                        borderWidth,
                      },
                    ]}
                  >
                    {showHudReticle ? <HudReticle variant="accent" /> : null}
                    <View style={styles.itemTopRow}>
                      <View style={styles.itemTitleCol}>
                        <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                          {draft.input.name}
                        </Text>
                        <Text style={[styles.itemMeta, { color: colors.textSecondary }]}>
                          應付日 {draft.dueDate} · {draft.input.account} · {draft.input.category}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.itemAmount,
                          {
                            color: isExpense ? colors.expense : colors.income,
                            fontFamily: isFintech ? undefined : MONO_FONT,
                          },
                        ]}
                      >
                        {formatMoney(draft.input.amount, String(draft.input.currency))}
                      </Text>
                    </View>

                    <View style={styles.draftActionsRow}>
                      <SpringPressable
                        onPress={() => handleConfirmDraft(draft)}
                        disabled={busy}
                        pressedScale={0.96}
                        haptic="light"
                        accessibilityRole="button"
                        accessibilityLabel={`確認入帳 ${draft.input.name}`}
                        style={[
                          styles.draftPrimaryBtn,
                          {
                            backgroundColor: colors.primary,
                            borderRadius: radius.sm,
                            opacity: busy ? 0.65 : 1,
                          },
                        ]}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color={colors.onPrimary} />
                        ) : (
                          <Check size={14} color={colors.onPrimary} strokeWidth={2.5} />
                        )}
                        <Text style={[styles.draftPrimaryBtnText, { color: colors.onPrimary }]}>
                          確認入帳
                        </Text>
                      </SpringPressable>

                      <SpringPressable
                        onPress={() => handleDismissDraft(draft)}
                        disabled={busy}
                        pressedScale={0.96}
                        haptic="selection"
                        accessibilityRole="button"
                        accessibilityLabel={`略過 ${draft.input.name}`}
                        style={[
                          styles.draftSecondaryBtn,
                          {
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            borderWidth,
                            opacity: busy ? 0.65 : 1,
                          },
                        ]}
                      >
                        <X size={14} color={colors.textSecondary} />
                        <Text style={[styles.draftSecondaryBtnText, { color: colors.textSecondary }]}>
                          略過
                        </Text>
                      </SpringPressable>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Rules List */}
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeader, { color: colors.primary }]}>
            週期與分期規則
          </Text>

          {rules.length === 0 ? (
            <EmptyStateCard
              icon={<Repeat size={28} color={colors.primary} />}
              title="尚未建立固定收支規則"
              description="新增房租、訂閱服務或信用卡分期，系統會於到期時自動入帳或建立待確認草稿。"
              primaryAction={{
                label: '+ 新增規則',
                onPress: openCreateModal,
                accessibilityLabel: '新增固定收支規則',
              }}
            />
          ) : (
            <View style={styles.cardList}>
              {rules.map((rule) => {
                const isExpense = rule.amount < 0;
                const hasInstallments =
                  typeof rule.totalInstallments === 'number' &&
                  Number.isFinite(rule.totalInstallments) &&
                  rule.totalInstallments > 0;
                const total = hasInstallments ? Math.trunc(rule.totalInstallments as number) : 0;
                const completed = Math.max(0, Math.trunc(rule.completedInstallments || 0));
                const progressPct =
                  hasInstallments && total > 0
                    ? Math.min(100, Math.round((completed / total) * 100))
                    : 0;
                const isCompleted = hasInstallments && completed >= total;
                const isConfirmingDelete = confirmDeleteRuleId === rule.id;
                const isBusy = busyRuleId === rule.id;

                return (
                  <View
                    key={rule.id}
                    style={[
                      styles.itemCard,
                      {
                        backgroundColor: colors.card,
                        borderColor: rule.paused ? colors.border : cardBorderColor,
                        borderRadius: radius.card,
                        borderWidth,
                        opacity: rule.paused ? 0.78 : 1,
                      },
                    ]}
                  >
                    {showHudReticle && !rule.paused ? <HudReticle variant="primary" /> : null}

                    {/* Top Row: Name + Amount */}
                    <View style={styles.itemTopRow}>
                      <View style={styles.itemTitleCol}>
                        <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                          {rule.name}
                        </Text>
                        <Text style={[styles.itemMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                          {rule.account} · {rule.category} · {rule.currency}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.itemAmount,
                          {
                            color: isExpense ? colors.expense : colors.income,
                            fontFamily: isFintech ? undefined : MONO_FONT,
                          },
                        ]}
                      >
                        {formatMoney(rule.amount, rule.currency)}
                      </Text>
                    </View>

                    {/* Pills Row: Frequency, Mode, Status, Next Due */}
                    <View style={styles.pillsRow}>
                      <View
                        style={[
                          styles.badgePill,
                          {
                            backgroundColor: colors.surfaceElevated,
                            borderColor: colors.border,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        <Text style={[styles.badgeText, { color: colors.textSecondary }]}>
                          {getFrequencyLabel(rule.frequency, rule.dayOfCycle)}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.badgePill,
                          {
                            backgroundColor:
                              rule.mode === 'auto_post' ? colors.primaryBg : colors.accentBg,
                            borderColor:
                              rule.mode === 'auto_post' ? colors.primary : colors.accent,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            {
                              color:
                                rule.mode === 'auto_post' ? colors.primary : colors.accent,
                            },
                          ]}
                        >
                          {rule.mode === 'auto_post' ? '自動入帳' : '待確認草稿'}
                        </Text>
                      </View>

                      {rule.paused ? (
                        <View
                          style={[
                            styles.badgePill,
                            {
                              backgroundColor: colors.warningBg,
                              borderColor: colors.warning,
                              borderRadius: radius.sm,
                              borderWidth,
                            },
                          ]}
                        >
                          <Text style={[styles.badgeText, { color: colors.warning }]}>
                            {isCompleted ? '已期滿' : '已暫停'}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text style={[styles.nextDueText, { color: colors.textMuted }]}>
                      下次到期日：{rule.nextDueDate}
                      {rule.note ? ` · ${rule.note}` : ''}
                    </Text>

                    {/* Installment Progress Bar */}
                    {hasInstallments ? (
                      <View style={styles.installmentWrap}>
                        <View style={styles.installmentHeader}>
                          <Text style={[styles.installmentLabel, { color: colors.textSecondary }]}>
                            分期進度
                          </Text>
                          <Text
                            style={[
                              styles.installmentCount,
                              {
                                color: isCompleted ? colors.income : colors.primary,
                                fontFamily: isFintech ? undefined : MONO_FONT,
                              },
                            ]}
                          >
                            第 {completed} / {total} 期
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.progressTrack,
                            {
                              backgroundColor: colors.chipBg,
                              borderRadius: isChiikawa ? 999 : radius.sm,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${progressPct}%`,
                                backgroundColor: isCompleted ? colors.income : colors.primary,
                                borderRadius: isChiikawa ? 999 : radius.sm,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    ) : null}

                    {/* Actions / Inline Delete Confirmation */}
                    {isConfirmingDelete ? (
                      <View
                        style={[
                          styles.deleteConfirmBar,
                          {
                            backgroundColor: colors.expenseBg,
                            borderColor: colors.expense,
                            borderRadius: radius.sm,
                            borderWidth,
                          },
                        ]}
                      >
                        <Text style={[styles.deleteConfirmText, { color: colors.expense }]}>
                          確定刪除此規則？
                        </Text>
                        <View style={styles.deleteConfirmBtns}>
                          <SpringPressable
                            onPress={() => setConfirmDeleteRuleId(null)}
                            disabled={isBusy}
                            pressedScale={0.96}
                            style={[
                              styles.smallActionBtn,
                              {
                                backgroundColor: colors.surface,
                                borderColor: colors.border,
                                borderRadius: radius.sm,
                                borderWidth,
                              },
                            ]}
                          >
                            <Text style={[styles.smallActionText, { color: colors.textSecondary }]}>
                              取消
                            </Text>
                          </SpringPressable>
                          <SpringPressable
                            onPress={() => handleConfirmDelete(rule)}
                            disabled={isBusy}
                            pressedScale={0.96}
                            style={[
                              styles.smallActionBtn,
                              {
                                backgroundColor: colors.expense,
                                borderColor: colors.expense,
                                borderRadius: radius.sm,
                                borderWidth,
                              },
                            ]}
                          >
                            {isBusy ? (
                              <ActivityIndicator size="small" color={colors.onPrimary} />
                            ) : (
                              <Text style={[styles.smallActionText, { color: colors.onPrimary }]}>
                                刪除
                              </Text>
                            )}
                          </SpringPressable>
                        </View>
                      </View>
                    ) : (
                      <View
                        style={[styles.ruleActionsRow, { borderTopColor: colors.divider }]}
                      >
                        <SpringPressable
                          onPress={() => handleTogglePause(rule)}
                          disabled={isBusy}
                          pressedScale={0.95}
                          haptic="selection"
                          accessibilityRole="button"
                          accessibilityLabel={rule.paused ? `恢復 ${rule.name}` : `暫停 ${rule.name}`}
                          style={[
                            styles.ruleActionBtn,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: colors.border,
                              borderRadius: radius.sm,
                              borderWidth,
                            },
                          ]}
                        >
                          {rule.paused ? (
                            <Play size={13} color={colors.income} />
                          ) : (
                            <Pause size={13} color={colors.warning} />
                          )}
                          <Text
                            style={[
                              styles.ruleActionText,
                              { color: rule.paused ? colors.income : colors.warning },
                            ]}
                          >
                            {rule.paused ? '恢復' : '暫停'}
                          </Text>
                        </SpringPressable>

                        <SpringPressable
                          onPress={() => openEditModal(rule)}
                          disabled={isBusy}
                          pressedScale={0.95}
                          haptic="selection"
                          accessibilityRole="button"
                          accessibilityLabel={`編輯 ${rule.name}`}
                          style={[
                            styles.ruleActionBtn,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: colors.border,
                              borderRadius: radius.sm,
                              borderWidth,
                            },
                          ]}
                        >
                          <Pencil size={13} color={colors.primary} />
                          <Text style={[styles.ruleActionText, { color: colors.primary }]}>
                            編輯
                          </Text>
                        </SpringPressable>

                        <SpringPressable
                          onPress={() => setConfirmDeleteRuleId(rule.id)}
                          disabled={isBusy}
                          pressedScale={0.95}
                          haptic="selection"
                          accessibilityRole="button"
                          accessibilityLabel={`刪除 ${rule.name}`}
                          style={[
                            styles.ruleActionBtn,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: colors.border,
                              borderRadius: radius.sm,
                              borderWidth,
                            },
                          ]}
                        >
                          <Trash2 size={13} color={colors.danger} />
                          <Text style={[styles.ruleActionText, { color: colors.danger }]}>
                            刪除
                          </Text>
                        </SpringPressable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Add / Edit Rule Modal */}
      <SettingsModalFrame
        visible={modalVisible}
        title={editingRule ? '編輯固定收支規則' : '新增固定收支規則'}
        subtitle={editingRule ? `已完成 ${editingRule.completedInstallments} 期` : '設定週期與分期資訊'}
        onClose={handleCloseModal}
      >
        {formError ? (
          <View
            style={[
              styles.formErrorBox,
              {
                backgroundColor: colors.expenseBg,
                borderColor: colors.expense,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          >
            <AlertTriangle size={15} color={colors.expense} />
            <Text style={[styles.formErrorText, { color: colors.expense }]}>{formError}</Text>
          </View>
        ) : null}

        {/* Name */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>項目名稱 *</Text>
          <TextInput
            value={form.name}
            onChangeText={(text) => setForm((prev) => ({ ...prev, name: text }))}
            placeholder="例如：房租、Netflix、MacBook 分期"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                color: colors.text,
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          />
        </View>

        {/* Expense / Income Toggle + Amount */}
        <View style={styles.fieldRow}>
          <View style={[styles.fieldGroup, styles.flex1]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>類型</Text>
            <View style={styles.segmentRow}>
              {(
                [
                  { key: 'expense' as const, label: '支出', activeColor: colors.expense },
                  { key: 'income' as const, label: '收入', activeColor: colors.income },
                ] as const
              ).map((opt) => {
                const active = form.flow === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setForm((prev) => ({ ...prev, flow: opt.key }))}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: active ? opt.activeColor : colors.surfaceElevated,
                        borderColor: active ? opt.activeColor : colors.border,
                        borderRadius: radius.sm,
                        borderWidth,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentBtnText,
                        { color: active ? colors.onPrimary : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.fieldGroup, styles.flex1]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>金額 *</Text>
            <TextInput
              value={form.amountText}
              onChangeText={(text) => setForm((prev) => ({ ...prev, amountText: text }))}
              placeholder="0"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                styles.tabularInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            />
          </View>
        </View>

        {/* Currency Picker */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>幣別</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {currencyOptions.map((cur) => {
              const active = form.currency === cur;
              return (
                <Pressable
                  key={cur}
                  onPress={() => setForm((prev) => ({ ...prev, currency: cur }))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceElevated,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: radius.sm,
                      borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? colors.onPrimary : colors.textSecondary },
                    ]}
                  >
                    {cur}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Account Picker */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>帳戶</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {accountOptions.map((acc) => {
              const active = form.account === acc;
              return (
                <Pressable
                  key={acc}
                  onPress={() => setForm((prev) => ({ ...prev, account: acc }))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceElevated,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: radius.sm,
                      borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? colors.onPrimary : colors.textSecondary },
                    ]}
                  >
                    {acc}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Category Picker */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>分類</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {categoryOptions.map((cat) => {
              const active = form.category === cat;
              return (
                <Pressable
                  key={cat}
                  onPress={() => setForm((prev) => ({ ...prev, category: cat }))}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.accent : colors.surfaceElevated,
                      borderColor: active ? colors.accent : colors.border,
                      borderRadius: radius.sm,
                      borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? colors.onPrimary : colors.textSecondary },
                    ]}
                  >
                    {cat}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Frequency + dayOfCycle */}
        <View style={styles.fieldRow}>
          <View style={[styles.fieldGroup, { flex: 1.5 }]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>頻率</Text>
            <View style={styles.segmentRow}>
              {FREQUENCY_OPTIONS.map((opt) => {
                const active = form.frequency === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => handleSelectFrequency(opt.key)}
                    style={[
                      styles.segmentBtn,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceElevated,
                        borderColor: active ? colors.primary : colors.border,
                        borderRadius: radius.sm,
                        borderWidth,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentBtnText,
                        { color: active ? colors.onPrimary : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.fieldGroup, { flex: 0.9 }]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              週期日 ({form.frequency === 'weekly' ? '1-7' : '1-31'})
            </Text>
            <TextInput
              value={form.dayOfCycleText}
              onChangeText={(text) => setForm((prev) => ({ ...prev, dayOfCycleText: text }))}
              placeholder="1"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              style={[
                styles.input,
                styles.tabularInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            />
          </View>
        </View>

        {/* Mode */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>到期處理方式</Text>
          <View style={styles.segmentRow}>
            {MODE_OPTIONS.map((opt) => {
              const active = form.mode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setForm((prev) => ({ ...prev, mode: opt.key }))}
                  style={[
                    styles.modeOptionCard,
                    {
                      backgroundColor: active ? colors.primaryBg : colors.surfaceElevated,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: radius.sm,
                      borderWidth: active ? borderWidth + 0.5 : borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeOptionTitle,
                      { color: active ? colors.primary : colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text style={[styles.modeOptionDesc, { color: colors.textMuted }]}>
                    {opt.desc}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Next Due Date + Optional Installments */}
        <View style={styles.fieldRow}>
          <View style={[styles.fieldGroup, styles.flex1]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              下次到期日 (YYYY-MM-DD) *
            </Text>
            <TextInput
              value={form.nextDueDate}
              onChangeText={(text) => setForm((prev) => ({ ...prev, nextDueDate: text }))}
              placeholder="2026-05-01"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              style={[
                styles.input,
                styles.tabularInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            />
          </View>

          <View style={[styles.fieldGroup, styles.flex1]}>
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
              總期數（選填）
            </Text>
            <TextInput
              value={form.totalInstallmentsText}
              onChangeText={(text) =>
                setForm((prev) => ({ ...prev, totalInstallmentsText: text }))
              }
              placeholder="留空 = 無限期"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              style={[
                styles.input,
                styles.tabularInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            />
          </View>
        </View>

        {/* Optional Note */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>備註（選填）</Text>
          <TextInput
            value={form.note}
            onChangeText={(text) => setForm((prev) => ({ ...prev, note: text }))}
            placeholder="補充說明或帳單備註"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                color: colors.text,
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          />
        </View>

        {/* Modal Footer Buttons */}
        <View style={styles.modalFooter}>
          <SpringPressable
            onPress={handleCloseModal}
            disabled={isSavingForm}
            pressedScale={0.97}
            style={[
              styles.modalCancelBtn,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                borderRadius: radius.md,
                borderWidth,
              },
            ]}
          >
            <Text style={[styles.modalCancelText, { color: colors.textSecondary }]}>取消</Text>
          </SpringPressable>

          <SpringPressable
            onPress={handleSaveRule}
            disabled={isSavingForm}
            pressedScale={0.97}
            haptic="light"
            style={[
              styles.modalSaveBtn,
              {
                backgroundColor: colors.primary,
                borderRadius: radius.md,
                opacity: isSavingForm ? 0.7 : 1,
              },
            ]}
          >
            {isSavingForm ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Check size={16} color={colors.onPrimary} strokeWidth={2.5} />
            )}
            <Text style={[styles.modalSaveText, { color: colors.onPrimary }]}>
              {editingRule ? '儲存變更' : '建立規則'}
            </Text>
          </SpringPressable>
        </View>
      </SettingsModalFrame>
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
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  backBtn: {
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
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  addHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
  },
  addHeaderBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  summaryBar: {
    position: 'relative',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  summaryStats: {
    flexShrink: 1,
  },
  summaryLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  summaryValue: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  checkDueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 34,
  },
  checkDueBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 14,
    paddingVertical: 10,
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
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 2,
    letterSpacing: 0.6,
    fontFamily: MONO_FONT,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  cardList: {
    gap: 10,
  },
  itemCard: {
    position: 'relative',
    overflow: 'hidden',
    padding: 14,
    gap: 10,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  itemTitleCol: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  itemName: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  itemMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  itemAmount: {
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  nextDueText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  installmentWrap: {
    gap: 5,
  },
  installmentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  installmentLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  installmentCount: {
    fontSize: 11.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 7,
    width: '100%',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  draftActionsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 2,
  },
  draftPrimaryBtn: {
    flex: 1.4,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  draftPrimaryBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  draftSecondaryBtn: {
    flex: 0.9,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  draftSecondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  ruleActionsRow: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  ruleActionBtn: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  ruleActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  deleteConfirmBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  deleteConfirmText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  deleteConfirmBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  smallActionBtn: {
    minWidth: 56,
    minHeight: 30,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallActionText: {
    fontSize: 12,
    fontWeight: '800',
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  formErrorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  fieldGroup: {
    gap: 6,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: '600',
  },
  tabularInput: {
    fontVariant: ['tabular-nums'],
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segmentBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 7,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  modeOptionCard: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 3,
  },
  modeOptionTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  modeOptionDesc: {
    fontSize: 10.5,
    lineHeight: 14,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    flex: 0.9,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalSaveBtn: {
    flex: 1.5,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
