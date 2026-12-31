import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AlertTriangle, CheckCircle2, GitMerge, Lock, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { LedgerIcon } from '@/components/LedgerIcon';
import { MONO_FONT } from '@/components/ui/HudReticle';
import {
  DEFAULT_EXCLUDED_FLOW_CATEGORIES,
  LOCKED_EXCLUDED_FLOW_CATEGORIES,
} from '@/services/database';
import { useLedgerStore } from '@/store/useLedgerStore';
import { getCategoryMeta, HUD_RADIUS } from '@/theme/colors';
import { useAppTheme } from '@/theme/ThemeContext';
import { SettingsModalFrame } from './SettingsModalFrame';
import { FeedbackState } from './settingsHelpers';

interface CategoryManagerModalProps {
  visible: boolean;
  onClose: () => void;
  onFeedback: (fb: FeedbackState) => void;
}

type CategorySubview =
  | { kind: 'list' }
  | { kind: 'rename'; category: string }
  | { kind: 'delete'; category: string; linkedCount: number }
  | { kind: 'merge' };

const PROTECTED_SYSTEM_CATEGORIES = new Set(['內部轉帳', '初始資產', '可報銷/代墊費用']);
const LOCKED_EXCLUDED_SET = new Set<string>(LOCKED_EXCLUDED_FLOW_CATEGORIES);

export function CategoryManagerModal({
  visible,
  onClose,
  onFeedback,
}: CategoryManagerModalProps) {
  const { colors } = useAppTheme();
  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);
  const addCategory = useLedgerStore((s) => s.addCategory);
  const renameCategory = useLedgerStore((s) => s.renameCategory);
  const mergeCategories = useLedgerStore((s) => s.mergeCategories);
  const removeCategoryCascade = useLedgerStore((s) => s.removeCategoryCascade);
  const updateSettings = useLedgerStore((s) => s.updateSettings);

  const [subview, setSubview] = useState<CategorySubview>({ kind: 'list' });
  const [newName, setNewName] = useState('');
  const [renameInput, setRenameInput] = useState('');
  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');
  const [inlineFeedback, setInlineFeedback] = useState<FeedbackState | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isBusyRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setSubview({ kind: 'list' });
      setNewName('');
      setRenameInput('');
      setMergeSource('');
      setMergeTarget('');
      setInlineFeedback(null);
      isBusyRef.current = false;
      setIsBusy(false);
    }
  }, [visible]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tx of transactions) {
      const key = (tx.category || '').trim();
      if (key) map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [transactions]);

  const mergeableSources = useMemo(
    () => settings.categories.filter((c) => !PROTECTED_SYSTEM_CATEGORIES.has(c)),
    [settings.categories],
  );

  const excludedFlowSet = useMemo(() => {
    const raw = Array.isArray(settings.excludedFlowCategories)
      ? settings.excludedFlowCategories
      : DEFAULT_EXCLUDED_FLOW_CATEGORIES;
    return new Set<string>([...LOCKED_EXCLUDED_FLOW_CATEGORIES, ...raw]);
  }, [settings.excludedFlowCategories]);

  const handleToggleExcludedFlow = async (category: string) => {
    if (isBusyRef.current || LOCKED_EXCLUDED_SET.has(category)) return;
    isBusyRef.current = true;
    setInlineFeedback(null);
    setIsBusy(true);
    try {
      const nextSet = new Set(excludedFlowSet);
      const nextExcluded = !nextSet.has(category);
      if (nextExcluded) {
        nextSet.add(category);
      } else {
        nextSet.delete(category);
      }
      const next = Array.from(nextSet);
      console.log(
        `[CategoryManager/toggleExcludedFlow] Toggle - Category:${category}, Excluded:${nextExcluded}, Total:${next.length}`,
      );
      await updateSettings({ excludedFlowCategories: next });
      const fb: FeedbackState = {
        type: 'success',
        message: nextExcluded
          ? `「${category}」已設為不計入收支（比照內部轉帳）`
          : `「${category}」已恢復計入收支與預算`,
      };
      setInlineFeedback(fb);
      onFeedback(fb);
    } catch (err) {
      setInlineFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '更新設定失敗',
      });
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleAdd = async () => {
    if (isBusyRef.current) return;
    const clean = newName.trim();
    if (!clean) {
      setInlineFeedback({ type: 'error', message: '請輸入分類名稱' });
      return;
    }
    isBusyRef.current = true;
    setInlineFeedback(null);
    setIsBusy(true);
    try {
      console.log(`[Settings/CategoryManagerModal] Add - name=${clean}`);
      await addCategory(clean);
      setNewName('');
      const fb: FeedbackState = { type: 'success', message: `已新增分類「${clean}」` };
      setInlineFeedback(fb);
      onFeedback(fb);
    } catch (err) {
      setInlineFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '新增分類失敗',
      });
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleConfirmRename = async () => {
    if (subview.kind !== 'rename' || isBusyRef.current) return;
    if (PROTECTED_SYSTEM_CATEGORIES.has(subview.category)) {
      setInlineFeedback({
        type: 'error',
        message: `「${subview.category}」為系統保留分類，不可更名`,
      });
      return;
    }
    const clean = renameInput.trim();
    if (!clean) {
      setInlineFeedback({ type: 'error', message: '新分類名稱不可為空' });
      return;
    }
    isBusyRef.current = true;
    setInlineFeedback(null);
    setIsBusy(true);
    try {
      console.log(
        `[Settings/CategoryManagerModal] Rename - old=${subview.category}, new=${clean}`,
      );
      await renameCategory(subview.category, clean);
      setSubview({ kind: 'list' });
      const fb: FeedbackState = {
        type: 'success',
        message: `已將分類「${subview.category}」更名為「${clean}」`,
      };
      setInlineFeedback(fb);
      onFeedback(fb);
    } catch (err) {
      setInlineFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '更名失敗',
      });
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (subview.kind !== 'delete' || isBusyRef.current) return;
    if (PROTECTED_SYSTEM_CATEGORIES.has(subview.category)) {
      setInlineFeedback({
        type: 'error',
        message: `「${subview.category}」為系統保留分類，不可刪除`,
      });
      return;
    }
    isBusyRef.current = true;
    setInlineFeedback(null);
    setIsBusy(true);
    try {
      console.log(
        `[Settings/CategoryManagerModal] DeleteCascade - category=${subview.category}, linked=${subview.linkedCount}`,
      );
      const res = await removeCategoryCascade(subview.category);
      setSubview({ kind: 'list' });
      const fb: FeedbackState = {
        type: 'success',
        message: `已刪除分類「${subview.category}」及 ${res.deletedCount ?? subview.linkedCount} 筆關聯交易`,
      };
      setInlineFeedback(fb);
      onFeedback(fb);
    } catch (err) {
      setInlineFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '刪除失敗',
      });
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const openMergeSubview = () => {
    if (isBusyRef.current) return;
    if (mergeableSources.length === 0) {
      setInlineFeedback({
        type: 'error',
        message: '目前沒有可被合併的非保留分類',
      });
      return;
    }
    setInlineFeedback(null);
    const defaultSrc = mergeableSources[0] || '';
    const defaultTarget = settings.categories.find((c) => c !== defaultSrc) || '';
    setMergeSource(defaultSrc);
    setMergeTarget(defaultTarget);
    setSubview({ kind: 'merge' });
  };

  const handleConfirmMerge = async () => {
    if (isBusyRef.current) return;
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) {
      setInlineFeedback({ type: 'error', message: '請選擇兩個不同的來源與目標分類' });
      return;
    }
    if (PROTECTED_SYSTEM_CATEGORIES.has(mergeSource)) {
      setInlineFeedback({
        type: 'error',
        message: `「${mergeSource}」為系統保留分類，不可作為合併來源`,
      });
      return;
    }
    isBusyRef.current = true;
    setInlineFeedback(null);
    setIsBusy(true);
    try {
      const affected = categoryCounts[mergeSource] || 0;
      console.log(
        `[Settings/CategoryManagerModal] Merge - source=${mergeSource}, target=${mergeTarget}, affected=${affected}`,
      );
      await mergeCategories(mergeSource, mergeTarget);
      setSubview({ kind: 'list' });
      const fb: FeedbackState = {
        type: 'success',
        message: `已將「${mergeSource}」（${affected} 筆）合併至「${mergeTarget}」`,
      };
      setInlineFeedback(fb);
      onFeedback(fb);
    } catch (err) {
      setInlineFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : '合併分類失敗',
      });
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const modalTitle =
    subview.kind === 'rename'
      ? `更名分類 · ${subview.category}`
      : subview.kind === 'delete'
        ? `刪除分類 · ${subview.category}`
        : subview.kind === 'merge'
          ? '合併分類'
          : '分類管理';

  const headerRight =
    subview.kind === 'list' && settings.categories.length >= 2 ? (
      <Pressable
        disabled={isBusy}
        onPress={openMergeSubview}
        style={[
          styles.mergeHeaderBtn,
          {
            backgroundColor: colors.primaryBg,
            borderColor: colors.primary,
            opacity: isBusy ? 0.6 : 1,
          },
        ]}
      >
        <GitMerge size={14} color={colors.primary} />
        <Text style={[styles.mergeHeaderText, { color: colors.primary }]}>合併分類</Text>
      </Pressable>
    ) : undefined;

  return (
    <SettingsModalFrame
      visible={visible}
      title={modalTitle}
      subtitle={
        subview.kind === 'list' ? `共 ${settings.categories.length} 個分類` : undefined
      }
      onClose={onClose}
      onBack={
        subview.kind !== 'list'
          ? () => {
              setInlineFeedback(null);
              setSubview({ kind: 'list' });
            }
          : undefined
      }
      headerRight={headerRight}
    >
      {inlineFeedback ? (
        <View
          style={[
            styles.errorBox,
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor:
                inlineFeedback.type === 'success' ? colors.incomeBg : colors.expenseBg,
              borderColor:
                inlineFeedback.type === 'success' ? colors.income : colors.expense,
            },
          ]}
        >
          {inlineFeedback.type === 'success' ? (
            <CheckCircle2 size={15} color={colors.income} />
          ) : (
            <AlertTriangle size={15} color={colors.expense} />
          )}
          <Text
            style={[
              styles.errorText,
              {
                flex: 1,
                color:
                  inlineFeedback.type === 'success' ? colors.income : colors.expense,
              },
            ]}
          >
            {inlineFeedback.message}
          </Text>
        </View>
      ) : null}

      {subview.kind === 'list' ? (
        <>
          <View style={styles.addRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              editable={!isBusy}
              placeholder="輸入新分類名稱（如：寵物）"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              onSubmitEditing={handleAdd}
            />
            <Pressable
              onPress={handleAdd}
              disabled={isBusy}
              style={[
                styles.addBtn,
                { backgroundColor: colors.primary, borderColor: colors.primary },
              ]}
            >
              <Plus size={18} color={colors.onPrimary} />
            </Pressable>
          </View>

          <View style={styles.list}>
            {settings.categories.map((cat) => {
              const meta = getCategoryMeta(cat);
              const count = categoryCounts[cat] || 0;
              const isProtected = PROTECTED_SYSTEM_CATEGORIES.has(cat);
              return (
                <View
                  key={cat}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.iconBox,
                      { backgroundColor: meta.bgColor, borderColor: colors.border },
                    ]}
                  >
                    <LedgerIcon name={meta.icon} size={18} color={meta.color} />
                  </View>
                  <View style={styles.itemInfo}>
                    <View style={styles.itemNameRow}>
                      <Text style={[styles.itemName, { color: colors.text }]} numberOfLines={1}>
                        {cat}
                      </Text>
                      {isProtected ? (
                        <View
                          style={[
                            styles.systemTag,
                            { backgroundColor: colors.chipBg, borderColor: colors.border },
                          ]}
                        >
                          <Text style={[styles.systemTagText, { color: colors.textMuted }]}>
                            保留
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.itemCount, { color: colors.textMuted }]}>
                      {count} 筆交易
                    </Text>
                  </View>
                  <View style={styles.itemActions}>
                    <Pressable
                      disabled={isBusy}
                      onPress={() => {
                        if (isProtected) {
                          setInlineFeedback({
                            type: 'error',
                            message: `「${cat}」為系統保留分類，不可更名或刪除（用於計算淨資產與排除重複收支）`,
                          });
                          return;
                        }
                        setInlineFeedback(null);
                        setRenameInput(cat);
                        setSubview({ kind: 'rename', category: cat });
                      }}
                      style={[
                        styles.smallBtn,
                        {
                          backgroundColor: colors.chipBg,
                          borderColor: colors.border,
                          opacity: isProtected ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Pencil size={13} color={colors.textSecondary} />
                      <Text style={[styles.smallBtnText, { color: colors.textSecondary }]}>
                        編輯
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={isBusy}
                      onPress={() => {
                        if (isProtected) {
                          setInlineFeedback({
                            type: 'error',
                            message: `「${cat}」為系統保留分類，不可更名或刪除（用於計算淨資產與排除重複收支）`,
                          });
                          return;
                        }
                        if (settings.categories.length <= 1) {
                          setInlineFeedback({
                            type: 'error',
                            message: '至少需保留 1 個分類，無法全部刪除',
                          });
                          return;
                        }
                        setInlineFeedback(null);
                        setSubview({ kind: 'delete', category: cat, linkedCount: count });
                      }}
                      style={[
                        styles.smallBtn,
                        {
                          backgroundColor: colors.expenseBg,
                          borderColor: colors.expense,
                          opacity: isProtected ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Trash2 size={13} color={colors.expense} />
                      <Text style={[styles.smallBtnText, { color: colors.expense }]}>
                        刪除
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>

          <View
            style={[
              styles.excludedSection,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.subviewLabel, { color: colors.text }]}>
              不計入收支的類別（比照內部轉帳）
            </Text>
            <Text style={[styles.excludedCaption, { color: colors.textMuted }]}>
              勾選的類別比照內部轉帳，不計入收入、支出與預算，僅影響帳戶餘額與淨資產。
            </Text>
            <View style={styles.chipGrid}>
              {settings.categories.map((cat) => {
                const isLocked = LOCKED_EXCLUDED_SET.has(cat);
                const isExcluded = excludedFlowSet.has(cat);
                return (
                  <Pressable
                    key={`excl-${cat}`}
                    disabled={isBusy || isLocked}
                    onPress={() => {
                      void handleToggleExcludedFlow(cat);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isExcluded, disabled: isLocked }}
                    style={[
                      styles.excludedChip,
                      {
                        backgroundColor: isExcluded ? colors.primaryBg : colors.chipBg,
                        borderColor: isExcluded ? colors.primary : colors.border,
                        opacity: isLocked ? 0.72 : 1,
                      },
                    ]}
                  >
                    {isLocked ? (
                      <Lock size={11} color={colors.primary} />
                    ) : isExcluded ? (
                      <CheckCircle2 size={11} color={colors.primary} />
                    ) : null}
                    <Text
                      style={[
                        styles.chipText,
                        { color: isExcluded ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      ) : null}

      {subview.kind === 'rename' ? (
        <View style={styles.subviewBox}>
          <Text style={[styles.subviewDesc, { color: colors.textSecondary }]}>
            更名後將同步更新所有關聯交易紀錄的分類名稱。
          </Text>
          <TextInput
            value={renameInput}
            onChangeText={setRenameInput}
            editable={!isBusy}
            placeholder="輸入新分類名稱"
            placeholderTextColor={colors.textMuted}
            autoFocus
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            onSubmitEditing={handleConfirmRename}
          />
          <Pressable
            onPress={handleConfirmRename}
            disabled={isBusy}
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
                確認更名
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {subview.kind === 'delete' ? (
        <View style={styles.subviewBox}>
          <View
            style={[
              styles.warningBox,
              { backgroundColor: colors.expenseBg, borderColor: colors.expense },
            ]}
          >
            <AlertTriangle size={20} color={colors.expense} />
            <Text style={[styles.warningText, { color: colors.text }]}>
              確定刪除分類「{subview.category}」？這將會連同刪除該分類下的{' '}
              {subview.linkedCount} 筆交易紀錄，且無法復原。
            </Text>
          </View>
          <Pressable
            onPress={handleConfirmDelete}
            disabled={isBusy}
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.danger, borderColor: colors.danger },
            ]}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>
                確認連帶刪除
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {subview.kind === 'merge' ? (
        <View style={styles.subviewBox}>
          <Text style={[styles.subviewLabel, { color: colors.primary }]}>
            步驟 1：選擇要被合併（移除）的來源分類
          </Text>
          <View style={styles.chipGrid}>
            {mergeableSources.map((cat) => {
              const selected = mergeSource === cat;
              return (
                <Pressable
                  key={`src-${cat}`}
                  disabled={isBusy}
                  onPress={() => {
                    if (isBusyRef.current) return;
                    setMergeSource(cat);
                    if (mergeTarget === cat) {
                      const next = settings.categories.find((c) => c !== cat) || '';
                      setMergeTarget(next);
                    }
                  }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? colors.expenseBg : colors.surfaceElevated,
                      borderColor: selected ? colors.expense : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? colors.expense : colors.textSecondary },
                    ]}
                  >
                    {cat} ({categoryCounts[cat] || 0})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.subviewLabel, { color: colors.primary }]}>
            步驟 2：選擇保留的目標分類
          </Text>
          <View style={styles.chipGrid}>
            {settings.categories
              .filter((cat) => cat !== mergeSource)
              .map((cat) => {
                const selected = mergeTarget === cat;
                return (
                  <Pressable
                    key={`dst-${cat}`}
                    disabled={isBusy}
                    onPress={() => {
                      if (isBusyRef.current) return;
                      setMergeTarget(cat);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? colors.primaryBg : colors.surfaceElevated,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: selected ? colors.primary : colors.textSecondary },
                      ]}
                    >
                      {cat} ({categoryCounts[cat] || 0})
                    </Text>
                  </Pressable>
                );
              })}
          </View>

          <View
            style={[
              styles.mergePreviewBox,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.subviewDesc, { color: colors.textSecondary }]}>
              將把「{mergeSource || '—'}」的 {categoryCounts[mergeSource] || 0}{' '}
              筆交易全部移轉至「{mergeTarget || '—'}」，並從清單中移除「{mergeSource || '—'}」。
            </Text>
          </View>

          <Pressable
            onPress={handleConfirmMerge}
            disabled={isBusy || !mergeSource || !mergeTarget || mergeSource === mergeTarget}
            style={[
              styles.primaryBtn,
              {
                backgroundColor: colors.primary,
                borderColor: colors.primary,
                opacity: isBusy ? 0.7 : 1,
              },
            ]}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
                確認合併分類
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </SettingsModalFrame>
  );
}

const styles = StyleSheet.create({
  mergeHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  mergeHeaderText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  errorBox: {
    padding: 10,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '700',
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    height: 44,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: 8,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: {
    flex: 1,
    minWidth: 0,
  },
  itemNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  systemTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
  },
  systemTagText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  itemCount: {
    fontSize: 11,
    marginTop: 2,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  itemActions: {
    flexDirection: 'row',
    gap: 6,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  subviewBox: {
    gap: 12,
  },
  subviewLabel: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    letterSpacing: 0.4,
  },
  subviewDesc: {
    fontSize: 13,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  excludedSection: {
    marginTop: 4,
    padding: 12,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    gap: 8,
  },
  excludedCaption: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  excludedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  mergePreviewBox: {
    padding: 12,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  primaryBtn: {
    height: 44,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    letterSpacing: 0.4,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: HUD_RADIUS,
    borderWidth: 1,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
