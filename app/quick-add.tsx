import { useLocalSearchParams, useRouter } from 'expo-router';
import { Trash2, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AiBookkeepChatView,
  AiBookkeepChatViewHandle,
} from '../src/components/quick-add/AiBookkeepChatView';
import { ManualBookkeepView } from '../src/components/quick-add/ManualBookkeepView';
import {
  MODE_SEGMENT_OPTIONS,
  ModalMode,
} from '../src/components/quick-add/quickAddHelpers';
import { CyberNeuralBackground } from '../src/components/ui/CyberNeuralBackground';
import { HudReticle, MONO_FONT } from '../src/components/ui/HudReticle';
import { SpringPressable } from '../src/components/ui/SpringPressable';
import { SpringSegmentedControl } from '../src/components/ui/SpringSegmentedControl';
import { useLedgerStore } from '../src/store/useLedgerStore';
import { useAppTheme } from '../src/theme/ThemeContext';
import { parseQuickAddDeepLinkParams } from '../src/utils/deepLink';

export default function QuickAddModalScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    editId?: string | string[];
    mode?: string | string[];
    voice?: string | string[];
    projectId?: string | string[];
  }>();
  const deepLink = useMemo(
    () =>
      parseQuickAddDeepLinkParams({
        mode: params.mode,
        voice: params.voice,
        editId: params.editId,
        projectId: params.projectId,
      }),
    [params.mode, params.voice, params.editId, params.projectId],
  );
  const editId = deepLink.editId;
  const initialModeParam: ModalMode = deepLink.initialMode;

  const { colors, isChiikawa, isFintech, showHudReticle, borderWidth, radius } = useAppTheme();
  const transactions = useLedgerStore((s) => s.transactions);
  const initialized = useLedgerStore((s) => s.initialized);
  const initialize = useLedgerStore((s) => s.initialize);
  const setFilter = useLedgerStore((s) => s.setFilter);
  const disableQuickManual = useLedgerStore((s) => Boolean(s.settings.disableQuickManual));

  const editingTransaction = useMemo(() => {
    if (!editId) return undefined;
    const byId = transactions.find(
      (tx) =>
        tx.id !== undefined &&
        tx.id !== null &&
        String(tx.id).trim() !== '' &&
        String(tx.id) === editId,
    );
    if (byId) return byId;
    return transactions.find((tx) => {
      const hasValidId =
        tx.id !== undefined && tx.id !== null && String(tx.id).trim() !== '';
      return !hasValidId && String(tx.rowNumber ?? '') === editId;
    });
  }, [editId, transactions]);

  const effectiveInitialMode: ModalMode =
    !editId && disableQuickManual ? 'ai' : initialModeParam;
  const [activeMode, setActiveMode] = useState<ModalMode>(effectiveInitialMode);
  const [visitedModes, setVisitedModes] = useState<Set<ModalMode>>(
    () => new Set<ModalMode>([effectiveInitialMode]),
  );
  const [manualDirty, setManualDirty] = useState(false);
  const [aiDirty, setAiDirty] = useState(false);
  const [canClearAiChat, setCanClearAiChat] = useState(false);
  const [discardConfirmVisible, setDiscardConfirmVisible] = useState(false);

  const aiViewRef = useRef<AiBookkeepChatViewHandle | null>(null);
  const lastVoiceTriggerKeyRef = useRef<string | null>(null);

  const selectMode = useCallback((nextMode: ModalMode) => {
    setActiveMode(nextMode);
    setVisitedModes((prev) => {
      if (prev.has(nextMode)) return prev;
      const next = new Set(prev);
      next.add(nextMode);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!initialized) {
      initialize();
    }
  }, [initialize, initialized]);

  useEffect(() => {
    if (deepLink.editId) {
      selectMode('manual');
      setAiDirty(false);
    } else if (disableQuickManual || deepLink.initialMode === 'ai') {
      selectMode('ai');
    } else if (params.mode !== undefined) {
      selectMode('manual');
    }
  }, [deepLink.editId, deepLink.initialMode, disableQuickManual, params.mode, selectMode]);

  const rawModeKey = Array.isArray(params.mode) ? params.mode[0] ?? '' : params.mode ?? '';
  const rawVoiceKey = Array.isArray(params.voice) ? params.voice[0] ?? '' : params.voice ?? '';
  const voiceTriggerKey = deepLink.autoStartVoice ? `${rawModeKey}|${rawVoiceKey}` : null;

  useEffect(() => {
    if (!voiceTriggerKey) {
      lastVoiceTriggerKeyRef.current = null;
      return;
    }
    if (deepLink.editId || activeMode !== 'ai' || !visitedModes.has('ai')) {
      return;
    }
    if (lastVoiceTriggerKeyRef.current === voiceTriggerKey) {
      return;
    }

    const timer = setTimeout(() => {
      if (lastVoiceTriggerKeyRef.current === voiceTriggerKey) return;
      if (!aiViewRef.current) return;
      lastVoiceTriggerKeyRef.current = voiceTriggerKey;
      console.log(`[QuickAdd/deepLinkVoice] Trigger - Key:${voiceTriggerKey}`);
      aiViewRef.current.startVoiceCapture();
    }, 250);

    return () => {
      clearTimeout(timer);
    };
  }, [activeMode, deepLink.editId, visitedModes, voiceTriggerKey]);

  const closeModal = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [router]);

  const hasUnsavedChanges = editId ? manualDirty : manualDirty || aiDirty;

  const handleRequestClose = useCallback(() => {
    if (hasUnsavedChanges) {
      console.log('[QuickAdd/handleRequestClose] Prompt - Unsaved changes detected');
      setDiscardConfirmVisible(true);
      return;
    }
    closeModal();
  }, [closeModal, hasUnsavedChanges]);

  const handleConfirmDiscard = useCallback(() => {
    aiViewRef.current?.cancelActiveWork();
    setDiscardConfirmVisible(false);
    closeModal();
  }, [closeModal]);

  const handleRequestClearAi = useCallback(() => {
    aiViewRef.current?.requestClearChat();
  }, []);

  const handleInspectProject = useCallback(
    (projectId: string) => {
      console.log(`[QuickAdd/inspectProject] FilterOverview - ProjectId:${projectId}`);
      setFilter({
        projectId,
        year: 'ALL',
        month: 'ALL',
        date: '',
        account: 'ALL',
        category: 'ALL',
        flow: 'ALL',
        tag: undefined,
        reimbursementOnly: false,
      });
      router.replace('/(tabs)');
    },
    [router, setFilter],
  );

  const isEditing = Boolean(editingTransaction || editId);
  const showClearAction = activeMode === 'ai' && !editId;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <CyberNeuralBackground />
      <KeyboardAvoidingView
        style={[styles.flex1, styles.transparentBg]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Single clean top modal header */}
        <View
          style={[
            styles.header,
            isFintech && styles.fintechHeader,
            {
              borderBottomColor: isFintech ? colors.divider : colors.border,
              backgroundColor: colors.surface,
            },
          ]}
        >
          <View style={[styles.headerTopRow, isFintech && styles.fintechHeaderTopRow]}>
            <SpringPressable
              onPress={handleRequestClose}
              pressedScale={0.92}
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel="關閉"
              style={[
                styles.headerIconBtn,
                {
                  backgroundColor: isFintech ? colors.surfaceElevated : colors.chipBg,
                  borderColor: colors.border,
                  borderRadius: isChiikawa ? 999 : isFintech ? radius.md : radius.sm,
                  borderWidth,
                },
              ]}
            >
              <X size={18} color={colors.text} />
            </SpringPressable>

            <View style={styles.headerCenter}>
              {isEditing ? (
                <View
                  style={[
                    styles.headerTitleBadge,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primary,
                      borderRadius: isChiikawa ? 999 : radius.sm,
                      borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.headerTitleText,
                      (isChiikawa || isFintech) && styles.sansFont,
                      { color: colors.primary },
                    ]}
                  >
                    編輯紀錄
                  </Text>
                </View>
              ) : disableQuickManual ? (
                <View
                  style={[
                    styles.headerTitleBadge,
                    {
                      backgroundColor: colors.primaryBg,
                      borderColor: colors.primary,
                      borderRadius: isChiikawa ? 999 : radius.sm,
                      borderWidth,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.headerTitleText,
                      (isChiikawa || isFintech) && styles.sansFont,
                      { color: colors.primary },
                    ]}
                  >
                    ✨ AI 智慧記帳
                  </Text>
                </View>
              ) : (
                <SpringSegmentedControl
                  options={MODE_SEGMENT_OPTIONS}
                  value={activeMode}
                  onChange={selectMode}
                  size="sm"
                  style={styles.modeSegment}
                  accessibilityLabel="記帳模式切換"
                />
              )}
            </View>

            {showClearAction ? (
              <SpringPressable
                disabled={!canClearAiChat}
                onPress={handleRequestClearAi}
                pressedScale={0.92}
                haptic="light"
                accessibilityRole="button"
                accessibilityLabel="清除對話"
                style={[
                  styles.headerIconBtn,
                  {
                    backgroundColor: colors.expenseBg,
                    borderColor: colors.expense,
                    borderRadius: isChiikawa ? 999 : radius.sm,
                    borderWidth,
                    opacity: canClearAiChat ? 1 : 0.4,
                  },
                ]}
              >
                <Trash2 size={17} color={colors.expense} />
              </SpringPressable>
            ) : (
              <View style={styles.headerActionSpacer} />
            )}
          </View>
        </View>

        {/* Lazy-mount inactive mode on open; keep visited modes mounted to preserve typed state */}
        {editId || (!disableQuickManual && visitedModes.has('manual')) ? (
          <View style={activeMode === 'manual' ? styles.flex1 : styles.hidden}>
            <ManualBookkeepView
              editId={editId}
              editingTransaction={editingTransaction}
              isActive={activeMode === 'manual'}
              onCloseModal={closeModal}
              onDirtyChange={setManualDirty}
            />
          </View>
        ) : null}

        {!editId && visitedModes.has('ai') ? (
          <View style={activeMode === 'ai' ? styles.flex1 : styles.hidden}>
            <AiBookkeepChatView
              ref={aiViewRef}
              isActive={activeMode === 'ai'}
              initialProjectId={deepLink.projectId}
              onInspectProject={handleInspectProject}
              onDirtyChange={setAiDirty}
              onClearStateChange={setCanClearAiChat}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Unsaved Changes Confirmation Modal (cross-platform: iOS, Android, Web) */}
      <Modal
        visible={discardConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDiscardConfirmVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setDiscardConfirmVisible(false)}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.modalBg,
                borderColor: isChiikawa ? colors.cardBorder : isFintech ? colors.border : colors.primary,
                borderRadius: radius.card,
                borderWidth,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {showHudReticle ? <HudReticle variant="primary" /> : null}
            <Text
              style={[
                styles.modalTitle,
                (isChiikawa || isFintech) && styles.sansFont,
                { color: colors.text },
              ]}
            >
              捨棄未儲存內容？
            </Text>
            <Text style={[styles.modalMessage, { color: colors.textSecondary }]}>
              目前尚有未儲存的編輯內容、未送出的文字、圖片或錄音，確定要離開嗎？（已產生的 AI 對話與草稿會自動保留）
            </Text>

            <View style={styles.modalActions}>
              <SpringPressable
                pressedScale={0.95}
                onPress={() => setDiscardConfirmVisible(false)}
                style={[
                  styles.modalBtn,
                  {
                    backgroundColor: colors.chipBg,
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    borderWidth,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modalBtnText,
                    (isChiikawa || isFintech) && styles.sansFont,
                    { color: colors.textSecondary },
                  ]}
                >
                  繼續編輯
                </Text>
              </SpringPressable>
              <SpringPressable
                pressedScale={0.95}
                haptic="light"
                onPress={handleConfirmDiscard}
                style={[
                  styles.modalBtn,
                  {
                    backgroundColor: colors.danger,
                    borderColor: colors.danger,
                    borderRadius: radius.md,
                    borderWidth,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modalBtnText,
                    (isChiikawa || isFintech) && styles.sansFont,
                    { color: '#FFFFFF' },
                  ]}
                >
                  捨棄並離開
                </Text>
              </SpringPressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex1: {
    flex: 1,
  },
  transparentBg: {
    backgroundColor: 'transparent',
  },
  hidden: {
    display: 'none',
  },
  header: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  fintechHeader: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fintechHeaderTopRow: {
    gap: 8,
  },
  headerIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActionSpacer: {
    width: 44,
    height: 44,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleBadge: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  headerTitleText: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    letterSpacing: 0.4,
  },
  modeSegment: {
    width: '100%',
    maxWidth: 320,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    position: 'relative',
    width: '100%',
    maxWidth: 360,
    padding: 20,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  modalBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    minWidth: 88,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  sansFont: {
    fontFamily: undefined,
  },
});
