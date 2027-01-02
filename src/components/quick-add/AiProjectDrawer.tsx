import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  Home,
  Plus,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../../theme/ThemeContext';
import {
  CurrencyCode,
  GENERAL_AI_CHAT_CHANNEL,
  ProjectLedger,
} from '../../types/ledger';
import { formatMoney } from '../../utils/currency';
import { ProjectBreakdownStat } from '../../utils/reimbursement';
import { MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';

const PROJECT_COLOR_PRESETS = [
  '#047857',
  '#4338CA',
  '#0369A1',
  '#D97706',
  '#BE185D',
  '#6D28D9',
] as const;

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export interface AiProjectDrawerProps {
  visible: boolean;
  activeChannelId: string;
  projects: ProjectLedger[];
  projectStatsMap: Map<string, ProjectBreakdownStat>;
  baseCurrency: CurrencyCode;
  onClose: () => void;
  onSelectChannel: (channelId: string) => void;
  onCreateProject: (project: ProjectLedger) => Promise<void>;
}

export function AiProjectDrawer({
  visible,
  activeChannelId,
  projects,
  projectStatsMap,
  baseCurrency,
  onClose,
  onSelectChannel,
  onCreateProject,
}: AiProjectDrawerProps) {
  const { width: windowWidth } = useWindowDimensions();
  const drawerWidth = Math.min(316, Math.round(windowWidth * 0.82));
  const { colors, isDark, isFintech, isCyberpunk, borderWidth, radius } = useAppTheme();

  const [mounted, setMounted] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [archivedExpanded, setArchivedExpanded] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newColor, setNewColor] = useState<string>(PROJECT_COLOR_PRESETS[0]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const slideAnim = useRef(new Animated.Value(-drawerWidth)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((flag) => {
        if (active) setReduceMotion(Boolean(flag));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setCreateError(null);
      if (reduceMotion) {
        slideAnim.setValue(0);
        backdropAnim.setValue(1);
        return;
      }
      slideAnim.setValue(-drawerWidth);
      backdropAnim.setValue(0);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    } else if (mounted) {
      if (reduceMotion) {
        setMounted(false);
        setShowCreateForm(false);
        return;
      }
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -drawerWidth,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 160,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setMounted(false);
          setShowCreateForm(false);
        }
      });
    }
  }, [backdropAnim, drawerWidth, mounted, reduceMotion, slideAnim, visible]);

  const activeProjects = useMemo(
    () => projects.filter((p) => p && !p.archived),
    [projects],
  );
  const archivedProjects = useMemo(
    () => projects.filter((p) => p && Boolean(p.archived)),
    [projects],
  );

  // Auto-expand archived section if currently viewing an archived channel
  useEffect(() => {
    if (visible && archivedProjects.some((p) => p.id === activeChannelId)) {
      setArchivedExpanded(true);
    }
  }, [activeChannelId, archivedProjects, visible]);

  const handleSelect = (channelId: string) => {
    console.log(`[AiProjectDrawer/select] Channel:${channelId}`);
    onSelectChannel(channelId);
    onClose();
  };

  const handleCreateSubmit = async () => {
    if (isCreating) return;
    const cleanName = newName.trim();
    if (!cleanName) {
      setCreateError('請輸入專案名稱');
      return;
    }
    let budgetLimit: number | undefined;
    const budgetText = newBudget.trim();
    if (budgetText.length > 0) {
      const parsed = Number(budgetText);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setCreateError('預算上限須為大於 0 的數字');
        return;
      }
      budgetLimit = parsed;
    }

    const nextProject: ProjectLedger = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      color: newColor,
      ...(budgetLimit !== undefined ? { budgetLimit, currency: baseCurrency } : {}),
      archived: false,
    };

    setIsCreating(true);
    setCreateError(null);
    console.log(
      `[AiProjectDrawer/createProject] Request - Name:${cleanName}, Color:${newColor}, Budget:${budgetLimit ?? 'none'}`,
    );
    try {
      await onCreateProject(nextProject);
      setNewName('');
      setNewBudget('');
      setShowCreateForm(false);
      onSelectChannel(nextProject.id);
      onClose();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '新增專案失敗');
    } finally {
      setIsCreating(false);
    }
  };

  if (!mounted) return null;

  const useSans = !isCyberpunk;
  const isGeneralSelected = activeChannelId === GENERAL_AI_CHAT_CHANNEL;

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Scrim */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.scrim,
            { opacity: backdropAnim },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="關閉記帳頻道選單"
          />
        </Animated.View>

        {/* Left Drawer Panel */}
        <Animated.View
          style={[
            styles.drawerPanel,
            {
              width: drawerWidth,
              backgroundColor: colors.card,
              borderRightColor: colors.border,
              borderRightWidth: 1,
              transform: [{ translateX: slideAnim }],
              shadowColor: colors.shadow,
            },
          ]}
        >
          <SafeAreaView style={styles.safeFlex} edges={['top', 'bottom']}>
            {/* Drawer Header */}
            <View
              style={[
                styles.header,
                { borderBottomColor: isFintech ? colors.divider : colors.border },
              ]}
            >
              <Text style={[styles.headerTitle, useSans && styles.sansFont, { color: colors.text }]}>
                記帳頻道
              </Text>
              <SpringPressable
                onPress={onClose}
                pressedScale={0.92}
                haptic="light"
                accessibilityRole="button"
                accessibilityLabel="關閉記帳頻道"
                style={[
                  styles.closeBtn,
                  {
                    backgroundColor: colors.surfaceElevated,
                    borderRadius: isCyberpunk ? radius.sm : 999,
                  },
                ]}
              >
                <X size={18} color={colors.textSecondary} />
              </SpringPressable>
            </View>

            {/* Main Scrollable Content */}
            <ScrollView
              style={styles.scrollFlex}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {/* Default Channel: 一般日常 */}
              <Pressable
                onPress={() => handleSelect(GENERAL_AI_CHAT_CHANNEL)}
                accessibilityRole="button"
                accessibilityState={{ selected: isGeneralSelected }}
                accessibilityLabel="一般日常，預設對話，不綁定專案"
                style={({ pressed }) => [
                  styles.generalRow,
                  {
                    backgroundColor: isGeneralSelected ? colors.primaryBg : 'transparent',
                    borderColor: isGeneralSelected
                      ? isFintech
                        ? 'transparent'
                        : colors.primary
                      : 'transparent',
                    borderRadius: radius.md,
                    borderWidth: isCyberpunk ? borderWidth : 0,
                  },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <View
                  style={[
                    styles.generalIconBox,
                    {
                      backgroundColor: isGeneralSelected
                        ? isDark
                          ? 'rgba(16,185,129,0.2)'
                          : '#FFFFFF'
                        : colors.surfaceElevated,
                      borderRadius: radius.sm,
                    },
                  ]}
                >
                  <Home
                    size={17}
                    color={isGeneralSelected ? colors.primary : colors.textSecondary}
                  />
                </View>
                <View style={styles.generalTextCol}>
                  <Text
                    style={[
                      styles.channelName,
                      useSans && styles.sansFont,
                      { color: isGeneralSelected ? colors.primary : colors.text },
                    ]}
                  >
                    一般日常
                  </Text>
                  <Text
                    style={[
                      styles.channelSub,
                      useSans && styles.sansFont,
                      { color: colors.textMuted },
                    ]}
                  >
                    預設對話 · 不綁定專案
                  </Text>
                </View>
                {isGeneralSelected ? (
                  <Check size={17} color={colors.primary} strokeWidth={2.5} />
                ) : null}
              </Pressable>

              <View
                style={[
                  styles.divider,
                  { backgroundColor: isFintech ? colors.divider : colors.border },
                ]}
              />

              {/* Active Projects Section */}
              <Text
                style={[
                  styles.sectionLabel,
                  useSans && styles.sansFont,
                  { color: colors.textMuted },
                ]}
              >
                進行中專案
              </Text>

              {activeProjects.length === 0 && !showCreateForm ? (
                <Text
                  style={[styles.emptyHint, useSans && styles.sansFont, { color: colors.textMuted }]}
                >
                  尚未建立專案帳本，點下方按鈕建立第一個專屬頻道。
                </Text>
              ) : null}

              <View style={styles.projectList}>
                {activeProjects.map((proj) => {
                  const isSelected = activeChannelId === proj.id;
                  const stat = projectStatsMap.get(proj.id);
                  const spent = stat?.spent ?? 0;
                  const count = stat?.count ?? 0;
                  const projColor = proj.color || colors.primary;
                  const hasLimit =
                    typeof proj.budgetLimit === 'number' && proj.budgetLimit > 0;
                  const pct = hasLimit
                    ? Math.min(100, Math.round((spent / (proj.budgetLimit as number)) * 100))
                    : 0;
                  const isOver = hasLimit && spent > (proj.budgetLimit as number);

                  return (
                    <Pressable
                      key={proj.id}
                      onPress={() => handleSelect(proj.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`切換至專案 ${proj.name}`}
                      style={({ pressed }) => [
                        styles.projectItem,
                        {
                          backgroundColor: isSelected
                            ? `${projColor}${isDark ? '24' : '16'}`
                            : 'transparent',
                          borderColor: isSelected
                            ? isFintech
                              ? 'transparent'
                              : `${projColor}88`
                            : 'transparent',
                          borderRadius: radius.md,
                          borderWidth: isCyberpunk ? borderWidth : 0,
                        },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <View style={styles.projectTopRow}>
                        <View style={styles.projectNameRow}>
                          <View style={[styles.dot, { backgroundColor: projColor }]} />
                          <Text
                            style={[
                              styles.channelName,
                              useSans && styles.sansFont,
                              { color: isSelected ? (isDark ? colors.text : '#0F172A') : colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {proj.name}
                          </Text>
                        </View>
                        {isSelected ? (
                          <Check size={16} color={projColor} strokeWidth={2.5} />
                        ) : null}
                      </View>

                      <Text
                        style={[
                          styles.projectMeta,
                          useSans && styles.sansFont,
                          {
                            color: isOver
                              ? colors.expense
                              : isSelected
                                ? isDark
                                  ? colors.textSecondary
                                  : colors.text
                                : colors.textMuted,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {hasLimit
                          ? `${formatMoney(spent, baseCurrency)} / ${formatMoney(proj.budgetLimit as number, baseCurrency)}`
                          : `${formatMoney(spent, baseCurrency)} · ${count} 筆`}
                      </Text>

                      {hasLimit ? (
                        <View
                          style={[
                            styles.progressTrack,
                            {
                              backgroundColor: isSelected
                                ? isDark
                                  ? 'rgba(255,255,255,0.12)'
                                  : '#FFFFFF'
                                : colors.surfaceElevated,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${pct}%`,
                                backgroundColor: isOver ? colors.expense : projColor,
                              },
                            ]}
                          />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {/* Inline Create Project Form or + 新增專案 Trigger */}
              {showCreateForm ? (
                <View
                  style={[
                    styles.createCard,
                    {
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.cardBorder,
                      borderRadius: radius.md,
                      borderWidth,
                    },
                  ]}
                >
                  <Text style={[styles.createTitle, useSans && styles.sansFont, { color: colors.text }]}>
                    新增專案頻道
                  </Text>
                  <TextInput
                    value={newName}
                    onChangeText={(val) => {
                      setNewName(val);
                      if (createError) setCreateError(null);
                    }}
                    placeholder="例：✈️ 東京自由行"
                    placeholderTextColor={colors.textMuted}
                    maxLength={24}
                    accessibilityLabel="新專案名稱"
                    style={[
                      styles.createInput,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        borderRadius: radius.sm,
                        color: colors.text,
                      },
                    ]}
                  />
                  <TextInput
                    value={newBudget}
                    onChangeText={(val) => {
                      setNewBudget(val.replace(/[^\d.]/g, ''));
                      if (createError) setCreateError(null);
                    }}
                    keyboardType="decimal-pad"
                    placeholder={`預算上限（選填，${baseCurrency}）`}
                    placeholderTextColor={colors.textMuted}
                    accessibilityLabel="新專案預算上限"
                    style={[
                      styles.createInput,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: colors.border,
                        borderRadius: radius.sm,
                        color: colors.text,
                      },
                    ]}
                  />

                  <View style={styles.colorRow}>
                    {PROJECT_COLOR_PRESETS.map((hex) => {
                      const picked = newColor === hex;
                      return (
                        <Pressable
                          key={hex}
                          onPress={() => setNewColor(hex)}
                          accessibilityRole="button"
                          accessibilityLabel={`選擇色彩 ${hex}`}
                          accessibilityState={{ selected: picked }}
                          style={[
                            styles.colorSwatchOuter,
                            { borderColor: picked ? colors.text : 'transparent' },
                          ]}
                        >
                          <View style={[styles.colorSwatchInner, { backgroundColor: hex }]} />
                        </Pressable>
                      );
                    })}
                  </View>

                  {createError ? (
                    <Text style={[styles.errorText, { color: colors.expense }]}>
                      {createError}
                    </Text>
                  ) : null}

                  <View style={styles.createActions}>
                    <Pressable
                      onPress={() => {
                        setShowCreateForm(false);
                        setCreateError(null);
                      }}
                      disabled={isCreating}
                      accessibilityRole="button"
                      accessibilityLabel="取消新增專案"
                      style={[
                        styles.createBtnSecondary,
                        { borderColor: colors.cardBorder, borderRadius: radius.sm },
                      ]}
                    >
                      <Text style={[styles.createBtnSecondaryText, { color: colors.textSecondary }]}>
                        取消
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handleCreateSubmit}
                      disabled={isCreating}
                      accessibilityRole="button"
                      accessibilityLabel="建立並切換至新專案"
                      style={[
                        styles.createBtnPrimary,
                        { backgroundColor: newColor, borderRadius: radius.sm, opacity: isCreating ? 0.6 : 1 },
                      ]}
                    >
                      {isCreating ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.createBtnPrimaryText}>建立並切換</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              ) : (
                <SpringPressable
                  onPress={() => setShowCreateForm(true)}
                  pressedScale={0.97}
                  haptic="light"
                  accessibilityRole="button"
                  accessibilityLabel="新增專案"
                  style={[
                    styles.addProjectBtn,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.cardBorder,
                      borderRadius: radius.md,
                      borderWidth,
                    },
                  ]}
                >
                  <Plus size={16} color={colors.primary} />
                  <Text
                    style={[
                      styles.addProjectText,
                      useSans && styles.sansFont,
                      { color: colors.text },
                    ]}
                  >
                    新增專案
                  </Text>
                </SpringPressable>
              )}
            </ScrollView>

            {/* Bottom Pinned Collapsible Archived Projects */}
            {archivedProjects.length > 0 ? (
              <View
                style={[
                  styles.archivedSection,
                  {
                    backgroundColor: colors.background,
                    borderTopColor: isFintech ? colors.divider : colors.border,
                  },
                ]}
              >
                <Pressable
                  onPress={() => setArchivedExpanded((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: archivedExpanded }}
                  accessibilityLabel={`已封存專案 ${archivedProjects.length} 個`}
                  style={styles.archivedToggle}
                >
                  <Text
                    style={[
                      styles.archivedToggleText,
                      useSans && styles.sansFont,
                      { color: colors.textMuted },
                    ]}
                  >
                    {`已封存專案 (${archivedProjects.length})`}
                  </Text>
                  {archivedExpanded ? (
                    <ChevronDown size={16} color={colors.textMuted} />
                  ) : (
                    <ChevronUp size={16} color={colors.textMuted} />
                  )}
                </Pressable>

                {archivedExpanded ? (
                  <View style={styles.archivedList}>
                    {archivedProjects.map((proj) => {
                      const isSelected = activeChannelId === proj.id;
                      return (
                        <Pressable
                          key={proj.id}
                          onPress={() => handleSelect(proj.id)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          accessibilityLabel={`檢視已封存專案 ${proj.name} 唯讀對話`}
                          style={({ pressed }) => [
                            styles.archivedItem,
                            {
                              backgroundColor: isSelected
                                ? colors.surfaceElevated
                                : 'transparent',
                              borderRadius: radius.sm,
                            },
                            pressed && { opacity: 0.75 },
                          ]}
                        >
                          <View style={styles.archivedItemLeft}>
                            <Archive size={14} color={colors.textMuted} />
                            <Text
                              style={[
                                styles.archivedName,
                                useSans && styles.sansFont,
                                { color: isSelected ? colors.text : colors.textMuted },
                              ]}
                              numberOfLines={1}
                            >
                              {proj.name}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.readOnlyBadge,
                              {
                                backgroundColor: colors.surfaceElevated,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.readOnlyBadgeText,
                                { color: colors.textSecondary },
                              ]}
                            >
                              唯讀
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ) : null}
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  scrim: {
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  drawerPanel: {
    height: '100%',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 16,
  },
  safeFlex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  closeBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollFlex: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 10,
  },
  generalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  generalIconBox: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  generalTextCol: {
    flex: 1,
    gap: 2,
  },
  channelName: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  channelSub: {
    fontSize: 12,
    fontFamily: MONO_FONT,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingTop: 2,
    fontFamily: MONO_FONT,
  },
  emptyHint: {
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 10,
  },
  projectList: {
    gap: 6,
  },
  projectItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  projectTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  projectNameRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  projectMeta: {
    fontSize: 12,
    fontWeight: '500',
    paddingLeft: 16,
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  progressTrack: {
    height: 4,
    borderRadius: 999,
    marginLeft: 16,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  addProjectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    marginTop: 4,
  },
  addProjectText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  createCard: {
    padding: 12,
    gap: 10,
    marginTop: 4,
  },
  createTitle: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  createInput: {
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  colorSwatchOuter: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchInner: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  createActions: {
    flexDirection: 'row',
    gap: 8,
  },
  createBtnSecondary: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  createBtnPrimary: {
    flex: 1.5,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  archivedSection: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  archivedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 34,
    paddingHorizontal: 6,
  },
  archivedToggleText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    fontFamily: MONO_FONT,
  },
  archivedList: {
    gap: 4,
    maxHeight: 160,
  },
  archivedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 8,
  },
  archivedItemLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  archivedName: {
    fontSize: 13,
    fontWeight: '500',
    fontFamily: MONO_FONT,
  },
  readOnlyBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  readOnlyBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sansFont: {
    fontFamily: undefined,
  },
});
