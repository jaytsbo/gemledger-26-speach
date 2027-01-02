import * as ImagePicker from 'expo-image-picker';
import {
  AlertTriangle,
  Archive,
  CheckCheck,
  Sparkles,
  X,
} from 'lucide-react-native';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AIDraftCard } from '../AIDraftCard';
import { ChiikawaCharacterSprite } from '../chiikawa/ChiikawaCharacterSprite';
import { HudReticle, MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';
import { ApiService } from '../../services/apiService';
import { compressReceiptImage } from '../../services/mediaCompressor';
import {
  cancelRecording,
  startRecording,
  stopRecording,
} from '../../services/voiceRecorder';
import { useLedgerStore } from '../../store/useLedgerStore';
import { useAppTheme } from '../../theme/ThemeContext';
import {
  AiChatMessage,
  AIParsedDraft,
  CurrencyCode,
  ExchangeRates,
  GENERAL_AI_CHAT_CHANNEL,
  ProjectLedger,
  resolveAiChatChannelKey,
  TransactionInput,
} from '../../types/ledger';
import {
  AUTO_COMMIT_UNDO_DURATION_MS,
  evaluateAutoCommitEligibility,
  sanitizeAiAutoCommit,
} from '../../utils/aiAutoCommit';
import { CHIIKAWA_CHARACTERS, isMascotVisible } from '../../utils/chiikawaCompanion';
import { computeProjectBreakdown, ProjectBreakdownStat } from '../../utils/reimbursement';
import { AiComposerBar, AiComposerBarHandle } from './AiComposerBar';
import { AiProjectChannelBar } from './AiProjectChannelBar';
import { AiProjectDrawer } from './AiProjectDrawer';
import { AiSkeletonDraftCard } from './AiSkeletonDraftCard';
import { AutoCommitUndoBar } from './AutoCommitUndoBar';
import {
  AttachedImage,
  formatDuration,
  MAX_VOICE_SECONDS,
  QUICK_AI_PROMPTS,
  triggerHapticLight,
  triggerHapticSuccess,
  WELCOME_AI_MESSAGE,
} from './quickAddHelpers';

export interface AiBookkeepChatViewHandle {
  cancelActiveWork: () => void;
  requestClearChat: () => void;
  startVoiceCapture: () => void;
}

export interface AiBookkeepChatViewProps {
  isActive: boolean;
  initialProjectId?: string;
  onInspectProject?: (projectId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onClearStateChange?: (canClear: boolean) => void;
}

interface AutoCommitUndoState {
  txId: number | string;
  channelId: string;
  msgId: string;
  draftIdx: number;
  itemName: string;
  amount: number;
  currency: string;
  triggerKey: number;
}

interface DraftCardSlotProps {
  msgId: string;
  draftIdx: number;
  draft: AIParsedDraft;
  baseCurrency: CurrencyCode;
  exchangeRates: ExchangeRates;
  categories: string[];
  accounts: string[];
  projects?: ProjectLedger[];
  isFallback?: boolean;
  fallbackReason?: string;
  modelUsed?: string;
  isSubmitting: boolean;
  isSaved: boolean;
  onUpdateDraftByKey: (msgId: string, draftIdx: number, updated: AIParsedDraft) => void;
  onConfirmByKey: (msgId: string, draftIdx: number, draft: AIParsedDraft) => void;
}

const DraftCardSlot = React.memo(function DraftCardSlot({
  msgId,
  draftIdx,
  draft,
  baseCurrency,
  exchangeRates,
  categories,
  accounts,
  projects,
  isFallback,
  fallbackReason,
  modelUsed,
  isSubmitting,
  isSaved,
  onUpdateDraftByKey,
  onConfirmByKey,
}: DraftCardSlotProps) {
  const handleUpdate = useCallback(
    (updated: AIParsedDraft) => onUpdateDraftByKey(msgId, draftIdx, updated),
    [draftIdx, msgId, onUpdateDraftByKey],
  );
  const handleConfirm = useCallback(
    (confirmedDraft: AIParsedDraft) => onConfirmByKey(msgId, draftIdx, confirmedDraft),
    [draftIdx, msgId, onConfirmByKey],
  );

  return (
    <AIDraftCard
      draft={draft}
      index={draftIdx}
      baseCurrency={baseCurrency}
      exchangeRates={exchangeRates}
      categories={categories}
      accounts={accounts}
      projects={projects}
      isFallback={isFallback}
      fallbackReason={fallbackReason}
      modelUsed={modelUsed}
      isSubmitting={isSubmitting}
      isSaved={isSaved}
      onUpdateDraft={handleUpdate}
      onConfirm={handleConfirm}
    />
  );
});

function toTransactionInputFromDraft(draft: AIParsedDraft): TransactionInput {
  const reimbStatus: 'pending' | 'settled' | undefined =
    draft.reimbursementStatus ??
    ((draft.category === '可報銷/代墊費用' ||
      draft.category === '代墊款' ||
      draft.category === '可報銷代墊') &&
    draft.amount < 0
      ? 'pending'
      : undefined);
  return {
    date: draft.date,
    time: draft.time,
    account: draft.account,
    name: draft.name,
    category: draft.category,
    currency: draft.currency,
    amount: draft.amount,
    note: draft.note,
    ...(draft.tags && draft.tags.length > 0 ? { tags: draft.tags } : {}),
    ...(draft.projectId ? { projectId: draft.projectId } : {}),
    ...(draft.splitGroupId ? { splitGroupId: draft.splitGroupId } : {}),
    ...(reimbStatus ? { reimbursementStatus: reimbStatus } : {}),
    ...(draft.invoiceNo ? { invoiceNo: draft.invoiceNo } : {}),
  };
}

export const AiBookkeepChatView = forwardRef<AiBookkeepChatViewHandle, AiBookkeepChatViewProps>(
  function AiBookkeepChatView(
    { isActive, initialProjectId, onInspectProject, onDirtyChange, onClearStateChange },
    ref,
  ) {
    const {
      colors,
      isFintech,
      isCyberpunk,
      isChiikawa,
      showHudReticle,
      borderWidth,
      radius,
    } = useAppTheme();
    const settings = useLedgerStore((s) => s.settings);
    const transactions = useLedgerStore((s) => s.transactions);
    const companion = settings.chiikawaCompanion;
    const activeCharacter =
      isChiikawa && isMascotVisible(companion?.character) ? companion.character : null;
    const showMascot = activeCharacter !== null;
    const exchangeRates = useLedgerStore((s) => s.exchangeRates);
    const baseCurrency = useLedgerStore((s) => s.baseCurrency);
    const aiChatByChannel = useLedgerStore((s) => s.aiChatByChannel);
    const setAiChatMessagesForChannel = useLedgerStore((s) => s.setAiChatMessagesForChannel);
    const clearAiChatChannel = useLedgerStore((s) => s.clearAiChatChannel);
    const saveProjects = useLedgerStore((s) => s.saveProjects);
    const addTransaction = useLedgerStore((s) => s.addTransaction);
    const batchAddTransactions = useLedgerStore((s) => s.batchAddTransactions);
    const deleteTransaction = useLedgerStore((s) => s.deleteTransaction);
    const callAI = useLedgerStore((s) => s.callAI);

    const [activeChannelId, setActiveChannelId] = useState<string>(() =>
      resolveAiChatChannelKey(initialProjectId),
    );
    const [drawerVisible, setDrawerVisible] = useState(false);

    useEffect(() => {
      const nextKey = resolveAiChatChannelKey(initialProjectId);
      setActiveChannelId(nextKey);
      console.log(`[QuickAdd/AiBookkeepChatView] SyncInitialChannel - Channel:${nextKey}`);
    }, [initialProjectId]);

    const projectsList = useMemo(() => settings.projects ?? [], [settings.projects]);
    const activeProject = useMemo(
      () =>
        activeChannelId === GENERAL_AI_CHAT_CHANNEL
          ? null
          : projectsList.find((p) => p.id === activeChannelId) ?? null,
      [activeChannelId, projectsList],
    );
    const isArchivedReadOnly = Boolean(activeProject?.archived);

    const projectStatsMap = useMemo(() => {
      const list = computeProjectBreakdown(
        transactions,
        projectsList,
        baseCurrency,
        exchangeRates,
        settings.excludedFlowCategories,
      );
      const map = new Map<string, ProjectBreakdownStat>();
      for (const item of list) {
        map.set(item.projectId, item);
      }
      return map;
    }, [
      baseCurrency,
      exchangeRates,
      projectsList,
      settings.excludedFlowCategories,
      transactions,
    ]);

    const [hasComposerText, setHasComposerText] = useState(false);
    const [attachedImage, setAttachedImage] = useState<AttachedImage | null>(null);
    const [isCompressingImage, setIsCompressingImage] = useState(false);
    const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [isStartingRecording, setIsStartingRecording] = useState(false);
    const [recordingSeconds, setRecordingSeconds] = useState(0);
    const [submittingDraftKeys, setSubmittingDraftKeys] = useState<Record<string, boolean>>({});
    const [batchSubmittingMsgId, setBatchSubmittingMsgId] = useState<string | null>(null);
    const [clearChatConfirmVisible, setClearChatConfirmVisible] = useState(false);
    const [isClearingChat, setIsClearingChat] = useState(false);
    const [errorBanner, setErrorBanner] = useState<string | null>(null);
    const [undoState, setUndoState] = useState<AutoCommitUndoState | null>(null);
    const [isUndoingAutoCommit, setIsUndoingAutoCommit] = useState(false);

    const displayedMessages = useMemo(
      () => aiChatByChannel[activeChannelId] ?? [],
      [activeChannelId, aiChatByChannel],
    );

    const activeChannelIdRef = useRef(activeChannelId);
    activeChannelIdRef.current = activeChannelId;
    const isArchivedReadOnlyRef = useRef(isArchivedReadOnly);
    isArchivedReadOnlyRef.current = isArchivedReadOnly;
    const composerRef = useRef<AiComposerBarHandle | null>(null);
    const attachedImageRef = useRef<AttachedImage | null>(null);
    attachedImageRef.current = attachedImage;
    const isMountedRef = useRef(true);
    const isAnalyzingAIRef = useRef(false);
    const isPickingImageRef = useRef(false);
    const isCompressingImageRef = useRef(false);
    const isClearingChatRef = useRef(false);
    const isClearChatDisabledRef = useRef(true);
    const imagePickSessionRef = useRef(0);
    const isActiveRef = useRef<boolean>(isActive);
    isActiveRef.current = isActive;
    const messagesRef = useRef(displayedMessages);
    messagesRef.current = displayedMessages;
    const submittingDraftKeysRef = useRef<Set<string>>(new Set());
    const batchSubmittingMsgIdsRef = useRef<Set<string>>(new Set());
    const voiceSessionRef = useRef(0);
    const isRecordingRef = useRef(false);
    const isStartingRecordingRef = useRef(false);
    const isStoppingVoiceRef = useRef(false);
    const handleStartVoiceRef = useRef<() => Promise<void>>(async () => {});
    const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const undoStateRef = useRef<AutoCommitUndoState | null>(null);
    undoStateRef.current = undoState;
    const isUndoingAutoCommitRef = useRef(false);
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const waveAnims = useRef([
      new Animated.Value(0.4),
      new Animated.Value(0.8),
      new Animated.Value(0.5),
      new Animated.Value(0.9),
    ]).current;
    const chatScrollRef = useRef<ScrollView | null>(null);

    const clearRecordingTimer = useCallback(() => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
    }, []);

    const clearUndoTimer = useCallback(() => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
        undoTimerRef.current = null;
      }
    }, []);

    const dismissUndoBar = useCallback(() => {
      clearUndoTimer();
      setUndoState(null);
    }, [clearUndoTimer]);

    const maybeAutoCommitDraft = useCallback(
      async (params: {
        channelId: string;
        msgId: string;
        drafts: AIParsedDraft[];
        isFallback?: boolean;
      }) => {
        const { channelId, msgId, drafts, isFallback } = params;
        const latestState = useLedgerStore.getState();
        const config = sanitizeAiAutoCommit(latestState.settings.aiAutoCommit);

        const eligible = evaluateAutoCommitEligibility({
          config,
          drafts,
          isFallback,
          baseCurrency: latestState.baseCurrency,
          exchangeRates: latestState.exchangeRates,
        });
        if (!eligible) return;

        const draft = drafts[0];
        const draftIdx = 0;
        const lockKey = `${msgId}:${draftIdx}`;
        if (
          submittingDraftKeysRef.current.has(lockKey) ||
          batchSubmittingMsgIdsRef.current.has(msgId)
        ) {
          return;
        }

        submittingDraftKeysRef.current.add(lockKey);
        if (isMountedRef.current) {
          setSubmittingDraftKeys((prev) => ({ ...prev, [lockKey]: true }));
        }

        console.log(
          `[QuickAdd/maybeAutoCommitDraft] Write - Channel:${channelId}, Msg:${msgId}, Name:${draft.name}, Amt:${draft.amount} ${draft.currency}`,
        );

        try {
          const res = await addTransaction(toTransactionInputFromDraft(draft));

          triggerHapticSuccess();
          if (!isMountedRef.current) return;

          setAiChatMessagesForChannel(channelId, (prev) =>
            prev.map((msg) => {
              if (msg.id !== msgId) return msg;
              const prevSaved = msg.savedIndices || [];
              if (prevSaved.includes(draftIdx)) return msg;
              return { ...msg, savedIndices: [...prevSaved, draftIdx] };
            }),
          );

          const createdId = res?.id ?? res?.rowNumber;
          if (createdId !== undefined && createdId !== null) {
            clearUndoTimer();
            const triggerKey = Date.now();
            setUndoState({
              txId: createdId,
              channelId,
              msgId,
              draftIdx,
              itemName: draft.name,
              amount: draft.amount,
              currency: draft.currency,
              triggerKey,
            });
            undoTimerRef.current = setTimeout(() => {
              undoTimerRef.current = null;
              if (isMountedRef.current) {
                setUndoState((cur) => (cur?.triggerKey === triggerKey ? null : cur));
              }
            }, AUTO_COMMIT_UNDO_DURATION_MS);
            console.log(
              `[QuickAdd/maybeAutoCommitDraft] UndoArmed - TxId:${createdId}, Channel:${channelId}, DurationMs:${AUTO_COMMIT_UNDO_DURATION_MS}`,
            );
          } else {
            console.warn(
              `[QuickAdd/maybeAutoCommitDraft] MissingTxId - Msg:${msgId} saved without id/rowNumber`,
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '自動寫入失敗，請手動確認';
          console.warn('[QuickAdd/maybeAutoCommitDraft] Error -', msg);
          if (isMountedRef.current) {
            setErrorBanner(`自動入帳失敗：${msg}`);
          }
        } finally {
          submittingDraftKeysRef.current.delete(lockKey);
          if (isMountedRef.current) {
            setSubmittingDraftKeys((prev) => {
              const next = { ...prev };
              delete next[lockKey];
              return next;
            });
          }
        }
      },
      [addTransaction, clearUndoTimer, setAiChatMessagesForChannel],
    );

    const handleUndoAutoCommit = useCallback(async () => {
      const target = undoStateRef.current;
      if (!target || isUndoingAutoCommitRef.current) return;

      isUndoingAutoCommitRef.current = true;
      clearUndoTimer();
      setIsUndoingAutoCommit(true);
      console.log(
        `[QuickAdd/handleUndoAutoCommit] Start - TxId:${target.txId}, Channel:${target.channelId}, Msg:${target.msgId}`,
      );

      try {
        await deleteTransaction(target.txId);
        triggerHapticLight();
        if (isMountedRef.current) {
          setAiChatMessagesForChannel(target.channelId, (prev) =>
            prev.map((msg) => {
              if (msg.id !== target.msgId) return msg;
              const prevSaved = msg.savedIndices || [];
              if (!prevSaved.includes(target.draftIdx)) return msg;
              return {
                ...msg,
                savedIndices: prevSaved.filter((i) => i !== target.draftIdx),
              };
            }),
          );
          setUndoState(null);
        }
        console.log(`[QuickAdd/handleUndoAutoCommit] Done - TxId:${target.txId}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '撤銷失敗，請至明細手動刪除';
        console.warn('[QuickAdd/handleUndoAutoCommit] Error -', msg);
        if (isMountedRef.current) {
          setErrorBanner(`撤銷失敗：${msg}`);
          setUndoState(null);
        }
      } finally {
        isUndoingAutoCommitRef.current = false;
        if (isMountedRef.current) {
          setIsUndoingAutoCommit(false);
        }
      }
    }, [clearUndoTimer, deleteTransaction, setAiChatMessagesForChannel]);

    // Report AI dirty state (only unsent input/media/in-flight ops; persisted chat drafts survive close)
    const isAiDirty = useMemo(
      () =>
        isRecording ||
        isStartingRecording ||
        isAnalyzingAI ||
        isCompressingImage ||
        hasComposerText ||
        attachedImage !== null,
      [
        attachedImage,
        hasComposerText,
        isAnalyzingAI,
        isCompressingImage,
        isRecording,
        isStartingRecording,
      ],
    );

    useEffect(() => {
      onDirtyChange(isAiDirty);
    }, [isAiDirty, onDirtyChange]);

    useImperativeHandle(
      ref,
      () => ({
        cancelActiveWork: () => {
          voiceSessionRef.current += 1;
          imagePickSessionRef.current += 1;
          clearRecordingTimer();
          if (isRecordingRef.current || isStartingRecordingRef.current) {
            isRecordingRef.current = false;
            isStartingRecordingRef.current = false;
            isStoppingVoiceRef.current = false;
            setIsRecording(false);
            setIsStartingRecording(false);
            setRecordingSeconds(0);
            cancelRecording().catch(() => {});
          }
          console.log(
            '[QuickAdd/AiBookkeepChatView] CancelActiveWork - Aborted in-flight voice/image sessions',
          );
        },
        requestClearChat: () => {
          if (isClearChatDisabledRef.current) return;
          setClearChatConfirmVisible(true);
        },
        startVoiceCapture: () => {
          if (
            isRecordingRef.current ||
            isStartingRecordingRef.current ||
            isAnalyzingAIRef.current ||
            isCompressingImageRef.current
          ) {
            console.log(
              '[QuickAdd/AiBookkeepChatView] StartVoiceCapture - Skipped (already busy)',
            );
            return;
          }
          console.log('[QuickAdd/AiBookkeepChatView] StartVoiceCapture - Triggered via handle');
          void handleStartVoiceRef.current();
        },
      }),
      [clearRecordingTimer],
    );

    // Image picker handlers (resize + JPEG compress via mediaCompressor)
    const handlePickImage = useCallback(async (source: 'camera' | 'library') => {
      if (isAnalyzingAIRef.current || isCompressingImageRef.current || isPickingImageRef.current) {
        return;
      }

      isPickingImageRef.current = true;
      const sessionId = ++imagePickSessionRef.current;

      try {
        let result: ImagePicker.ImagePickerResult;
        if (source === 'camera') {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('需要相機權限', '請允許存取相機以拍攝收據或發票。');
            return;
          }
          result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.9,
            base64: false,
          });
        } else {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            Alert.alert('需要相簿權限', '請允許存取相簿以選擇收據照片。');
            return;
          }
          result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.9,
            base64: false,
          });
        }

        if (result.canceled || !result.assets[0]?.uri) {
          return;
        }

        const asset = result.assets[0];
        if (!isMountedRef.current || imagePickSessionRef.current !== sessionId) {
          return;
        }

        isCompressingImageRef.current = true;
        setIsCompressingImage(true);
        setErrorBanner(null);
        console.log(
          `[QuickAdd/handlePickImage] Compressing - Source:${source}, Size:${asset.width ?? 0}x${asset.height ?? 0}`,
        );

        const compressed = await compressReceiptImage({
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
        });

        if (!isMountedRef.current || imagePickSessionRef.current !== sessionId) {
          return;
        }

        setAttachedImage({
          uri: compressed.uri,
          base64: compressed.base64,
          mimeType: compressed.mimeType,
        });
        console.log(
          `[QuickAdd/handlePickImage] Ready - Source:${source}, Output:${compressed.width}x${compressed.height}, Base64Len:${compressed.base64.length}`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '無法處理收據圖片，請重試';
        console.warn(`[QuickAdd/handlePickImage] Error - Source:${source}, Message:${msg}`);
        if (isMountedRef.current && imagePickSessionRef.current === sessionId) {
          setErrorBanner(msg);
        }
        if (Platform.OS !== 'web') {
          Alert.alert('圖片處理失敗', msg);
        }
      } finally {
        isPickingImageRef.current = false;
        isCompressingImageRef.current = false;
        if (isMountedRef.current) {
          setIsCompressingImage(false);
        }
      }
    }, []);

    const handleRemoveAttachedImage = useCallback(() => {
      imagePickSessionRef.current += 1;
      setAttachedImage(null);
    }, []);

    const handleConfirmClearAiChat = useCallback(async () => {
      if (isClearingChatRef.current || isArchivedReadOnlyRef.current) return;
      const targetChannelId = activeChannelIdRef.current;
      isClearingChatRef.current = true;
      setIsClearingChat(true);
      console.log(
        `[QuickAdd/handleConfirmClearAiChat] Clear - Channel:${targetChannelId}`,
      );
      try {
        await clearAiChatChannel(targetChannelId);
        if (isMountedRef.current) {
          setErrorBanner(null);
          dismissUndoBar();
          setClearChatConfirmVisible(false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '清除對話紀錄失敗，請稍後再試';
        console.warn('[QuickAdd/handleConfirmClearAiChat] Error -', msg);
        if (isMountedRef.current) {
          setErrorBanner(msg);
          setClearChatConfirmVisible(false);
        }
      } finally {
        isClearingChatRef.current = false;
        if (isMountedRef.current) {
          setIsClearingChat(false);
        }
      }
    }, [clearAiChatChannel, dismissUndoBar]);

    const handleSelectChannel = useCallback((nextChannelId: string) => {
      const resolved = resolveAiChatChannelKey(nextChannelId);
      console.log(`[QuickAdd/handleSelectChannel] Switch - Channel:${resolved}`);
      setActiveChannelId(resolved);
      setErrorBanner(null);
      setAttachedImage(null);
    }, []);

    const handleCreateProjectInDrawer = useCallback(
      async (nextProject: ProjectLedger) => {
        const currentProjects = useLedgerStore.getState().settings.projects ?? [];
        await saveProjects([...currentProjects, nextProject]);
        console.log(
          `[QuickAdd/handleCreateProjectInDrawer] Created - Id:${nextProject.id}, Name:${nextProject.name}`,
        );
      },
      [saveProjects],
    );

    const scrollToChatBottom = useCallback(() => {
      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }, []);

    const handleSendAI = useCallback(
      async (overrideText?: string, fromChip = false) => {
        if (
          isAnalyzingAIRef.current ||
          isCompressingImageRef.current ||
          isArchivedReadOnlyRef.current
        ) {
          return;
        }
        const rawText = (overrideText ?? composerRef.current?.getText() ?? '').trim();
        const currentImage = attachedImageRef.current;

        if (!rawText && !currentImage) return;

        const targetChannelId = activeChannelIdRef.current;
        const targetProjectId =
          targetChannelId === GENERAL_AI_CHAT_CHANNEL ? null : targetChannelId;

        isAnalyzingAIRef.current = true;
        const promptText = rawText || '請辨識這張收據/發票的消費明細';
        const userMsgId = `user-${Date.now()}`;

        const userBubble: AiChatMessage = {
          id: userMsgId,
          role: 'user',
          text: promptText,
          imageUri: currentImage?.uri,
          createdAt: new Date().toISOString(),
        };

        setAiChatMessagesForChannel(targetChannelId, (prev) => [...prev, userBubble]);
        setErrorBanner(null);
        setIsAnalyzingAI(true);
        triggerHapticLight();
        scrollToChatBottom();

        console.log(
          `[QuickAdd/handleSendAI] Request - Channel:${targetChannelId}, TextLen:${promptText.length}, HasImage:${Boolean(currentImage)}`,
        );

        try {
          const reqStartedAt = Date.now();
          const res = await callAI(
            promptText,
            currentImage?.base64 ?? null,
            currentImage?.mimeType ?? null,
            { projectId: targetProjectId },
          );
          if (!isMountedRef.current) return;

          const elapsedMs = res.elapsedMs ?? Math.max(1, Date.now() - reqStartedAt);
          const drafts = res.parsedTransactions || [];
          const assistantMsg: AiChatMessage = {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            text: res.reply || '已為您解析以下明細：',
            drafts,
            savedIndices: [],
            isFallback: res.isFallback,
            fallbackReason: res.fallbackReason,
            modelUsed: res.modelUsed,
            elapsedMs,
            attemptCount: res.attemptCount,
            createdAt: new Date().toISOString(),
          };

          console.log(
            `[QuickAdd/handleSendAI] Response - Channel:${targetChannelId}, Drafts:${drafts.length}, Fallback:${Boolean(res.isFallback)}, Model:${res.modelUsed ?? 'none'}, ElapsedMs:${elapsedMs}, Attempts:${res.attemptCount ?? 1}`,
          );

          setAiChatMessagesForChannel(targetChannelId, (prev) => [...prev, assistantMsg]);
          if (!res.isFallback || drafts.length > 0) {
            if (!fromChip) composerRef.current?.clear();
            setAttachedImage(null);
          }
          if (activeChannelIdRef.current === targetChannelId) {
            scrollToChatBottom();
          }
          void maybeAutoCommitDraft({
            channelId: targetChannelId,
            msgId: assistantMsg.id,
            drafts,
            isFallback: res.isFallback,
          });
        } catch (err) {
          if (!isMountedRef.current) return;
          const errMsg = err instanceof Error ? err.message : 'AI 解析發生錯誤';
          console.warn('[QuickAdd/handleSendAI] Error -', errMsg);
          setAiChatMessagesForChannel(targetChannelId, (prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: 'assistant',
              text: `解析失敗：${errMsg}。已保留您的輸入與圖片，可直接重試或改用「極速記帳」。`,
              createdAt: new Date().toISOString(),
            },
          ]);
          if (activeChannelIdRef.current === targetChannelId) {
            scrollToChatBottom();
          }
        } finally {
          isAnalyzingAIRef.current = false;
          if (isMountedRef.current) {
            setIsAnalyzingAI(false);
          }
        }
      },
      [callAI, maybeAutoCommitDraft, scrollToChatBottom, setAiChatMessagesForChannel],
    );

    const handleComposerSend = useCallback(
      (text: string) => {
        void handleSendAI(text, false);
      },
      [handleSendAI],
    );

    const showVoiceAlert = useCallback((title: string, message: string) => {
      setErrorBanner(message);
      if (
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        typeof window.alert === 'function'
      ) {
        window.alert(`${title}\n${message}`);
      } else {
        Alert.alert(title, message);
      }
    }, []);

    const handleFinishVoice = useCallback(async () => {
      if (!isRecordingRef.current || isStoppingVoiceRef.current) return;
      isStoppingVoiceRef.current = true;
      clearRecordingTimer();
      isRecordingRef.current = false;
      setIsRecording(false);

      try {
        const { base64, mimeType, durationSec } = await stopRecording();
        if (!isMountedRef.current) return;
        const targetChannelId = activeChannelIdRef.current;
        const targetProjectId =
          targetChannelId === GENERAL_AI_CHAT_CHANNEL ? null : targetChannelId;
        console.log(
          `[QuickAdd/handleFinishVoice] Captured - Channel:${targetChannelId}, DurationSec:${durationSec}, MimeType:${mimeType}, Base64Len:${base64.length}`,
        );

        const userBubble: AiChatMessage = {
          id: `user-voice-${Date.now()}`,
          role: 'user',
          text: `🎤 語音記帳 (${formatDuration(durationSec)})`,
          audioDurationSec: durationSec,
          createdAt: new Date().toISOString(),
        };

        setAiChatMessagesForChannel(targetChannelId, (prev) => [...prev, userBubble]);
        isAnalyzingAIRef.current = true;
        setIsAnalyzingAI(true);
        triggerHapticLight();
        scrollToChatBottom();

        const reqStartedAt = Date.now();
        const res = await callAI('', base64, mimeType, { projectId: targetProjectId });
        if (!isMountedRef.current) return;
        const elapsedMs = res.elapsedMs ?? Math.max(1, Date.now() - reqStartedAt);
        const assistantMsg: AiChatMessage = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          text: res.reply || '已為您解析以下明細：',
          drafts: res.parsedTransactions || [],
          savedIndices: [],
          isFallback: res.isFallback,
          fallbackReason: res.fallbackReason,
          modelUsed: res.modelUsed,
          elapsedMs,
          attemptCount: res.attemptCount,
          createdAt: new Date().toISOString(),
        };

        console.log(
          `[QuickAdd/handleFinishVoice] Response - Channel:${targetChannelId}, Drafts:${assistantMsg.drafts?.length ?? 0}, Fallback:${Boolean(res.isFallback)}, Model:${res.modelUsed ?? 'none'}, ElapsedMs:${elapsedMs}, Attempts:${res.attemptCount ?? 1}`,
        );
        setAiChatMessagesForChannel(targetChannelId, (prev) => [...prev, assistantMsg]);
        if (activeChannelIdRef.current === targetChannelId) {
          scrollToChatBottom();
        }
        void maybeAutoCommitDraft({
          channelId: targetChannelId,
          msgId: assistantMsg.id,
          drafts: assistantMsg.drafts ?? [],
          isFallback: res.isFallback,
        });
      } catch (err) {
        if (!isMountedRef.current) return;
        const targetChannelId = activeChannelIdRef.current;
        const errMsg = err instanceof Error ? err.message : '語音記帳解析失敗';
        console.warn('[QuickAdd/handleFinishVoice] Error -', errMsg);
        setAiChatMessagesForChannel(targetChannelId, (prev) => [
          ...prev,
          {
            id: `err-voice-${Date.now()}`,
            role: 'assistant',
            text: `語音解析失敗：${errMsg}。請稍後重試或改用「極速記帳」。`,
            createdAt: new Date().toISOString(),
          },
        ]);
        if (activeChannelIdRef.current === targetChannelId) {
          scrollToChatBottom();
        }
      } finally {
        isStoppingVoiceRef.current = false;
        isAnalyzingAIRef.current = false;
        if (isMountedRef.current) {
          setIsAnalyzingAI(false);
          setRecordingSeconds(0);
        }
      }
    }, [callAI, clearRecordingTimer, maybeAutoCommitDraft, scrollToChatBottom, setAiChatMessagesForChannel]);

    const handleStartVoice = useCallback(async () => {
      if (
        isArchivedReadOnlyRef.current ||
        isAnalyzingAIRef.current ||
        isAnalyzingAI ||
        isCompressingImageRef.current ||
        isCompressingImage ||
        isRecordingRef.current ||
        isStartingRecordingRef.current
      ) {
        return;
      }
      const sessionId = ++voiceSessionRef.current;
      isStartingRecordingRef.current = true;
      setErrorBanner(null);
      setIsStartingRecording(true);

      try {
        if (settings.simulate503) {
          console.log('[QuickAdd/handleStartVoice] Blocked - simulate503 is enabled');
          showVoiceAlert(
            '目前已開啟 503 離線模擬',
            '目前已開啟 503 離線模擬，請先至設定關閉後再使用語音記帳',
          );
          return;
        }

        const apiKey = await ApiService.getGeminiApiKey();
        const hasKey = Boolean(apiKey && apiKey.trim());
        if (!isMountedRef.current || !isActiveRef.current || voiceSessionRef.current !== sessionId) {
          console.log(
            '[QuickAdd/handleStartVoice] Aborted - Mode changed or unmounted during key check',
          );
          return;
        }
        if (!hasKey) {
          console.log('[QuickAdd/handleStartVoice] Blocked - Missing Gemini API key');
          showVoiceAlert(
            '需要設定 Gemini API Key',
            '語音記帳需要設定 Gemini API Key，請先至「設定 → AI 與開發者設定」填入您的 API Key。',
          );
          return;
        }

        await startRecording();
        if (!isMountedRef.current || !isActiveRef.current || voiceSessionRef.current !== sessionId) {
          console.log(
            '[QuickAdd/handleStartVoice] AbortedAfterStart - Cancelling recording after mode switch or unmount',
          );
          await cancelRecording().catch(() => {});
          return;
        }

        isRecordingRef.current = true;
        isStoppingVoiceRef.current = false;
        setIsRecording(true);
        setRecordingSeconds(0);
        triggerHapticLight();

        clearRecordingTimer();
        recordingTimerRef.current = setInterval(() => {
          setRecordingSeconds((prev) => prev + 1);
        }, 1000);
        console.log('[QuickAdd/handleStartVoice] Recording started');
      } catch (err) {
        if (!isMountedRef.current || !isActiveRef.current || voiceSessionRef.current !== sessionId) {
          return;
        }
        const msg = err instanceof Error ? err.message : '無法啟動麥克風錄音';
        console.warn('[QuickAdd/handleStartVoice] Error -', msg);
        showVoiceAlert('無法開始錄音', msg);
      } finally {
        isStartingRecordingRef.current = false;
        if (isMountedRef.current) {
          setIsStartingRecording(false);
        }
      }
    }, [
      clearRecordingTimer,
      isAnalyzingAI,
      isCompressingImage,
      settings.simulate503,
      showVoiceAlert,
    ]);
    handleStartVoiceRef.current = handleStartVoice;

    const handleCancelVoice = useCallback(async () => {
      voiceSessionRef.current += 1;
      clearRecordingTimer();
      isRecordingRef.current = false;
      isStartingRecordingRef.current = false;
      isStoppingVoiceRef.current = false;
      setIsRecording(false);
      setIsStartingRecording(false);
      setRecordingSeconds(0);
      await cancelRecording().catch(() => {});
      console.log('[QuickAdd/handleCancelVoice] Recording cancelled');
    }, [clearRecordingTimer]);

    useEffect(() => {
      if (isRecording && recordingSeconds >= MAX_VOICE_SECONDS && !isStoppingVoiceRef.current) {
        console.log('[QuickAdd/voiceTimer] AutoStop - Reached 60s limit');
        handleFinishVoice();
      }
    }, [handleFinishVoice, isRecording, recordingSeconds]);

    useEffect(() => {
      if (!isRecording) {
        pulseAnim.setValue(1);
        waveAnims.forEach((anim, idx) => anim.setValue(idx % 2 === 0 ? 0.45 : 0.8));
        return;
      }

      const useNative = Platform.OS !== 'web';
      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 0.25, duration: 550, useNativeDriver: useNative }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 550, useNativeDriver: useNative }),
        ]),
      );
      const waveLoops = waveAnims.map((anim, idx) =>
        Animated.loop(
          Animated.sequence([
            Animated.timing(anim, {
              toValue: 1,
              duration: 260 + idx * 70,
              useNativeDriver: useNative,
            }),
            Animated.timing(anim, {
              toValue: 0.28,
              duration: 260 + idx * 70,
              useNativeDriver: useNative,
            }),
          ]),
        ),
      );

      pulseLoop.start();
      waveLoops.forEach((loop) => loop.start());

      return () => {
        pulseLoop.stop();
        waveLoops.forEach((loop) => loop.stop());
      };
    }, [isRecording, pulseAnim, waveAnims]);

    useEffect(() => {
      if (!isActive && (isRecordingRef.current || isStartingRecordingRef.current)) {
        handleCancelVoice();
      }
    }, [handleCancelVoice, isActive]);

    useEffect(() => {
      isMountedRef.current = true;
      return () => {
        isMountedRef.current = false;
        voiceSessionRef.current += 1;
        imagePickSessionRef.current += 1;
        clearRecordingTimer();
        clearUndoTimer();
        if (isRecordingRef.current || isStartingRecordingRef.current) {
          isRecordingRef.current = false;
          isStartingRecordingRef.current = false;
          isStoppingVoiceRef.current = false;
          cancelRecording().catch(() => {});
        }
      };
    }, [clearRecordingTimer, clearUndoTimer]);

    const handleUpdateDraft = useCallback(
      (msgId: string, draftIdx: number, updated: AIParsedDraft) => {
        const targetChannelId = activeChannelIdRef.current;
        setAiChatMessagesForChannel(targetChannelId, (prev) =>
          prev.map((msg) => {
            if (msg.id !== msgId || !msg.drafts) return msg;
            const nextDrafts = [...msg.drafts];
            nextDrafts[draftIdx] = updated;
            return { ...msg, drafts: nextDrafts };
          }),
        );
      },
      [setAiChatMessagesForChannel],
    );

    const handleConfirmSingleDraft = useCallback(
      async (msgId: string, draftIdx: number, draft: AIParsedDraft) => {
        const targetChannelId = activeChannelIdRef.current;
        const lockKey = `${msgId}:${draftIdx}`;
        if (
          submittingDraftKeysRef.current.has(lockKey) ||
          batchSubmittingMsgIdsRef.current.has(msgId)
        ) {
          return;
        }
        const latestMsg = messagesRef.current.find((m) => m.id === msgId);
        if (latestMsg?.savedIndices?.includes(draftIdx)) return;

        if (!Number.isFinite(draft.amount) || draft.amount === 0) {
          Alert.alert('金額無效', '請先點選「微調」輸入大於 0 的有效金額後再寫入。');
          return;
        }

        submittingDraftKeysRef.current.add(lockKey);
        setSubmittingDraftKeys((prev) => ({ ...prev, [lockKey]: true }));
        console.log(
          `[QuickAdd/handleConfirmSingleDraft] Write - Channel:${targetChannelId}, Key:${lockKey}, Name:${draft.name}, Amt:${draft.amount}`,
        );

        try {
          await addTransaction(toTransactionInputFromDraft(draft));

          triggerHapticSuccess();
          if (isMountedRef.current) {
            setAiChatMessagesForChannel(targetChannelId, (prev) =>
              prev.map((msg) => {
                if (msg.id !== msgId) return msg;
                const prevSaved = msg.savedIndices || [];
                if (prevSaved.includes(draftIdx)) return msg;
                return { ...msg, savedIndices: [...prevSaved, draftIdx] };
              }),
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '寫入失敗';
          console.warn('[QuickAdd/handleConfirmSingleDraft] Error -', msg);
          Alert.alert('寫入失敗', msg);
        } finally {
          submittingDraftKeysRef.current.delete(lockKey);
          if (isMountedRef.current) {
            setSubmittingDraftKeys((prev) => {
              const next = { ...prev };
              delete next[lockKey];
              return next;
            });
          }
        }
      },
      [addTransaction, setAiChatMessagesForChannel],
    );

    const handleBatchConfirmMessage = async (msg: AiChatMessage) => {
      const targetChannelId = activeChannelIdRef.current;
      if (!msg.drafts || msg.drafts.length === 0) return;
      if (batchSubmittingMsgIdsRef.current.has(msg.id)) return;

      const hasAnySingleInFlight = msg.drafts.some((_, idx) =>
        submittingDraftKeysRef.current.has(`${msg.id}:${idx}`),
      );
      if (hasAnySingleInFlight) {
        console.log(
          `[QuickAdd/handleBatchConfirmMessage] Blocked - Single draft submitting for Msg:${msg.id}`,
        );
        return;
      }

      const latestMsg = messagesRef.current.find((m) => m.id === msg.id) ?? msg;
      const savedSet = new Set(latestMsg.savedIndices || []);
      const pendingEntries = (latestMsg.drafts || [])
        .map((draft, idx) => ({ draft, idx }))
        .filter(({ idx }) => !savedSet.has(idx));

      if (pendingEntries.length === 0) return;

      const hasInvalidDraft = pendingEntries.some(
        ({ draft }) => !Number.isFinite(draft.amount) || draft.amount === 0,
      );
      if (hasInvalidDraft) {
        Alert.alert(
          '有未完成的明細',
          '部分明細金額為 0 或無效，請先點選「微調」修正後再批次寫入。',
        );
        return;
      }

      batchSubmittingMsgIdsRef.current.add(msg.id);
      setBatchSubmittingMsgId(msg.id);
      console.log(
        `[QuickAdd/handleBatchConfirmMessage] BatchWrite - Channel:${targetChannelId}, Msg:${msg.id}, Count:${pendingEntries.length}`,
      );

      try {
        const inputs: TransactionInput[] = pendingEntries.map(({ draft }) =>
          toTransactionInputFromDraft(draft),
        );

        await batchAddTransactions(inputs);
        triggerHapticSuccess();

        const writtenIndices = pendingEntries.map(({ idx }) => idx);
        if (isMountedRef.current) {
          setAiChatMessagesForChannel(targetChannelId, (prev) =>
            prev.map((item) => {
              if (item.id !== msg.id) return item;
              const merged = Array.from(
                new Set([...(item.savedIndices || []), ...writtenIndices]),
              );
              return { ...item, savedIndices: merged };
            }),
          );
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : '批次寫入失敗';
        console.warn('[QuickAdd/handleBatchConfirmMessage] Error -', errMsg);
        Alert.alert('批次寫入失敗', errMsg);
      } finally {
        batchSubmittingMsgIdsRef.current.delete(msg.id);
        if (isMountedRef.current) {
          setBatchSubmittingMsgId((cur) => (cur === msg.id ? null : cur));
        }
      }
    };

    const hasAnyDraftSubmitting =
      batchSubmittingMsgId !== null || Object.keys(submittingDraftKeys).length > 0;
    const isClearChatDisabled =
      displayedMessages.length === 0 ||
      isArchivedReadOnly ||
      isClearingChat ||
      isAnalyzingAI ||
      isCompressingImage ||
      isRecording ||
      isStartingRecording ||
      hasAnyDraftSubmitting;

    isClearChatDisabledRef.current = isClearChatDisabled;

    useEffect(() => {
      onClearStateChange?.(!isClearChatDisabled);
    }, [isClearChatDisabled, onClearStateChange]);

    const showQuickPrompts = displayedMessages.length === 0 && !isArchivedReadOnly;
    const useSansLabels = isChiikawa || isFintech;
    const welcomeText = activeProject
      ? isArchivedReadOnly
        ? `「${activeProject.name}」已封存，這裡僅保留過去的對話紀錄供查閱。`
        : `目前在「${activeProject.name}」專屬頻道，這裡輸入的每一筆記帳都會自動歸入此專案，直接說品項與金額即可！`
      : WELCOME_AI_MESSAGE.text;
    const composerPlaceholder = activeProject
      ? `記在「${activeProject.name}」...`
      : '輸入消費描述，如：東京拉麵 1080 JPY 現金';

    return (
      <View style={styles.flex1}>
        <AiProjectChannelBar
          activeProject={activeProject}
          projectStat={activeProject ? projectStatsMap.get(activeProject.id) : undefined}
          baseCurrency={baseCurrency}
          onOpenDrawer={() => setDrawerVisible(true)}
          onInspectProject={onInspectProject}
        />

        {/* Quick Example Prompt Chips (shown only when conversation is empty) */}
        {showQuickPrompts ? (
          <View
            style={[
              styles.promptBar,
              { borderBottomColor: colors.border, backgroundColor: colors.surface },
            ]}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.promptScroll}
            >
              {QUICK_AI_PROMPTS.map((prompt) => {
                const promptDisabled =
                  isAnalyzingAI || isCompressingImage || isRecording || isStartingRecording;
                return (
                  <SpringPressable
                    key={prompt}
                    disabled={promptDisabled}
                    pressedScale={0.95}
                    haptic="light"
                    onPress={() => handleSendAI(prompt, true)}
                    style={[
                      styles.promptChip,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.cardBorder,
                        borderRadius: isChiikawa ? 999 : radius.sm,
                        borderWidth,
                        opacity: promptDisabled ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.promptChipText, { color: colors.text }]}>{prompt}</Text>
                  </SpringPressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Chat Stream */}
        <ScrollView
          ref={chatScrollRef}
          style={styles.flex1}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
        >
          {errorBanner ? (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: colors.expenseBg,
                  borderColor: colors.expense,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            >
              <AlertTriangle size={16} color={colors.expense} />
              <Text style={[styles.bannerText, { color: colors.expense }]}>{errorBanner}</Text>
            </View>
          ) : null}

          {isChiikawa ? (
            <View
              style={[
                styles.companionBanner,
                {
                  backgroundColor: colors.bubbleBg,
                  borderColor: colors.bubbleBorder,
                  borderRadius: radius.card,
                  borderWidth,
                },
              ]}
            >
              {showMascot && activeCharacter ? (
                <ChiikawaCharacterSprite
                  character={activeCharacter}
                  mood="happy"
                  size={48}
                  showOverlayBadge={false}
                />
              ) : (
                <View
                  style={[
                    styles.companionFallbackBadge,
                    {
                      backgroundColor: colors.accentBg,
                      borderColor: colors.accentGlow,
                    },
                  ]}
                >
                  <Sparkles size={20} color={colors.accent} />
                </View>
              )}
              <View style={styles.flex1}>
                <Text style={[styles.companionBannerTitle, { color: colors.text }]}>
                  {showMascot && activeCharacter
                    ? `${CHIIKAWA_CHARACTERS[activeCharacter].name} · 記帳小幫手`
                    : '暖心 AI 記帳小幫手'}
                </Text>
                <Text style={[styles.companionBannerSub, { color: colors.textSecondary }]}>
                  說一句話、拍收據或錄音，確認後還能收集星星喔！
                </Text>
              </View>
            </View>
          ) : null}

          {displayedMessages.length === 0 ? (
            <View style={[styles.msgGroup, styles.msgGroupAI]}>
              {isChiikawa ? (
                <View style={styles.assistantRow}>
                  {showMascot && activeCharacter ? (
                    <ChiikawaCharacterSprite
                      character={activeCharacter}
                      mood="happy"
                      size={34}
                      showOverlayBadge={false}
                    />
                  ) : (
                    <View
                      style={[
                        styles.assistantSparklesAvatar,
                        {
                          backgroundColor: colors.accentBg,
                          borderColor: colors.accentGlow,
                        },
                      ]}
                    >
                      <Sparkles size={14} color={colors.accent} />
                    </View>
                  )}
                  <View
                    style={[
                      styles.bubble,
                      styles.assistantBubbleWarm,
                      {
                        backgroundColor: colors.bubbleBg,
                        borderColor: colors.bubbleBorder,
                        borderRadius: radius.lg,
                        borderWidth,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.aiBadge,
                        {
                          backgroundColor: colors.accentBg,
                          borderColor: colors.accentGlow,
                          borderRadius: 999,
                        },
                      ]}
                    >
                      <Sparkles size={11} color={colors.accent} />
                      <Text
                        style={[
                          styles.aiBadgeText,
                          styles.sansFont,
                          { color: colors.accent },
                        ]}
                      >
                        AI 智慧解析
                      </Text>
                    </View>
                    <Text style={[styles.bubbleText, { color: colors.text }]}>
                      {welcomeText}
                    </Text>
                  </View>
                </View>
              ) : (
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: colors.card,
                      borderColor: isCyberpunk ? colors.accent : colors.border,
                      borderRadius: radius.md,
                      borderWidth,
                    },
                  ]}
                >
                  {showHudReticle ? <HudReticle variant="accent" /> : null}
                  {isCyberpunk ? (
                    <View
                      style={[
                        styles.aiBadge,
                        {
                          backgroundColor: colors.accentBg,
                          borderColor: colors.accent,
                          borderRadius: radius.sm,
                        },
                      ]}
                    >
                      <Sparkles size={11} color={colors.accent} />
                      <Text style={[styles.aiBadgeText, { color: colors.accent }]}>
                        AI 智慧解析
                      </Text>
                    </View>
                  ) : null}
                  <Text style={[styles.bubbleText, { color: colors.text }]}>
                    {welcomeText}
                  </Text>
                </View>
              )}
            </View>
          ) : null}

          {displayedMessages.map((msg) => {
            const isUser = msg.role === 'user';
            const savedIndices = msg.savedIndices || [];
            const drafts = msg.drafts || [];
            const unsavedCount = drafts.filter((_, idx) => !savedIndices.includes(idx)).length;
            const isBatchSubmitting = batchSubmittingMsgId === msg.id;
            const hasAnySingleSubmitting = drafts.some((_, idx) =>
              Boolean(submittingDraftKeys[`${msg.id}:${idx}`]),
            );
            const displayText =
              msg.audioDurationSec !== undefined
                ? `🎤 語音記帳 (${formatDuration(msg.audioDurationSec)})`
                : msg.text;
            const assistantMood = msg.isFallback
              ? 'worried'
              : drafts.length > 0
                ? 'celebrate'
                : 'happy';

            return (
              <View
                key={msg.id}
                style={[styles.msgGroup, isUser ? styles.msgGroupUser : styles.msgGroupAI]}
              >
                {!isUser && isChiikawa ? (
                  <View style={styles.assistantRow}>
                    {showMascot && activeCharacter ? (
                      <ChiikawaCharacterSprite
                        character={activeCharacter}
                        mood={assistantMood}
                        size={34}
                        showOverlayBadge={false}
                      />
                    ) : (
                      <View
                        style={[
                          styles.assistantSparklesAvatar,
                          {
                            backgroundColor: colors.accentBg,
                            borderColor: colors.accentGlow,
                          },
                        ]}
                      >
                        <Sparkles size={14} color={colors.accent} />
                      </View>
                    )}
                    <View
                      style={[
                        styles.bubble,
                        styles.assistantBubbleWarm,
                        {
                          backgroundColor: colors.bubbleBg,
                          borderColor: colors.bubbleBorder,
                          borderRadius: radius.lg,
                          borderWidth,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.aiBadge,
                          {
                            backgroundColor: colors.accentBg,
                            borderColor: colors.accentGlow,
                            borderRadius: 999,
                          },
                        ]}
                      >
                        <Sparkles size={11} color={colors.accent} />
                        <Text
                          style={[
                            styles.aiBadgeText,
                            styles.sansFont,
                            { color: colors.accent },
                          ]}
                        >
                          {drafts.length > 0 ? 'AI 智慧解析 · 解析完成' : 'AI 智慧解析'}
                        </Text>
                      </View>

                      {msg.imageUri ? (
                        <Image
                          source={{ uri: msg.imageUri }}
                          style={[
                            styles.chatImage,
                            { borderColor: colors.bubbleBorder, borderRadius: radius.md },
                          ]}
                        />
                      ) : null}
                      <Text style={[styles.bubbleText, { color: colors.text }]}>{displayText}</Text>
                      {!isUser && (msg.modelUsed || msg.elapsedMs !== undefined) ? (
                        <Text
                          style={[
                            styles.aiMetaCaption,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {`${msg.elapsedMs !== undefined ? `${(msg.elapsedMs / 1000).toFixed(1)}s · ` : ''}${msg.modelUsed || (msg.isFallback ? '離線解析' : 'AI')}${(msg.attemptCount ?? 1) > 1 ? ` · 嘗試${msg.attemptCount}次` : ''}`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.bubble,
                      isUser
                        ? {
                            backgroundColor: colors.primaryBg,
                            borderColor: isChiikawa
                              ? colors.primaryGlow
                              : isFintech
                                ? colors.border
                                : colors.primary,
                            borderRadius: isChiikawa ? radius.lg : radius.md,
                            borderWidth,
                          }
                        : {
                            backgroundColor: colors.card,
                            borderColor: isCyberpunk ? colors.accent : colors.border,
                            borderRadius: radius.md,
                            borderWidth,
                          },
                    ]}
                  >
                    {!isUser && showHudReticle ? <HudReticle variant="accent" /> : null}

                    {!isUser && isCyberpunk ? (
                      <View
                        style={[
                          styles.aiBadge,
                          {
                            backgroundColor: colors.accentBg,
                            borderColor: colors.accent,
                            borderRadius: radius.sm,
                          },
                        ]}
                      >
                        <Sparkles size={11} color={colors.accent} />
                        <Text style={[styles.aiBadgeText, { color: colors.accent }]}>
                          {drafts.length > 0 ? 'AI 智慧解析 · 解析完成' : 'AI 智慧解析'}
                        </Text>
                      </View>
                    ) : null}

                    {msg.imageUri ? (
                      <Image
                        source={{ uri: msg.imageUri }}
                        style={[
                          styles.chatImage,
                          {
                            borderColor: isChiikawa
                              ? colors.primaryGlow
                              : isFintech
                                ? colors.border
                                : colors.primary,
                            borderRadius: radius.sm,
                          },
                        ]}
                      />
                    ) : null}
                    <Text style={[styles.bubbleText, { color: colors.text }]}>{displayText}</Text>
                    {!isUser && (msg.modelUsed || msg.elapsedMs !== undefined) ? (
                      <Text
                        style={[
                          styles.aiMetaCaption,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {`${msg.elapsedMs !== undefined ? `${(msg.elapsedMs / 1000).toFixed(1)}s · ` : ''}${msg.modelUsed || (msg.isFallback ? '離線解析' : 'AI')}`}
                      </Text>
                    ) : null}
                  </View>
                )}

                {/* Parsed Draft Cards */}
                {drafts.length > 0 ? (
                  <View style={styles.draftsStack}>
                    {drafts.map((draft, idx) => {
                      const lockKey = `${msg.id}:${idx}`;
                      const isSaved = savedIndices.includes(idx);
                      const isCardSubmitting =
                        Boolean(submittingDraftKeys[lockKey]) || isBatchSubmitting;

                      return (
                        <DraftCardSlot
                          key={`${msg.id}-draft-${idx}`}
                          msgId={msg.id}
                          draftIdx={idx}
                          draft={draft}
                          baseCurrency={baseCurrency}
                          exchangeRates={exchangeRates}
                          categories={settings.categories}
                          accounts={settings.accounts}
                          projects={settings.projects}
                          isFallback={msg.isFallback}
                          fallbackReason={msg.fallbackReason}
                          modelUsed={msg.modelUsed}
                          isSubmitting={isCardSubmitting}
                          isSaved={isSaved}
                          onUpdateDraftByKey={handleUpdateDraft}
                          onConfirmByKey={handleConfirmSingleDraft}
                        />
                      );
                    })}

                    {/* Batch confirm CTA only when >= 2 unsaved drafts remain */}
                    {unsavedCount >= 2 ? (
                      <SpringPressable
                        disabled={isBatchSubmitting || hasAnySingleSubmitting}
                        pressedScale={0.96}
                        haptic="light"
                        onPress={() => handleBatchConfirmMessage(msg)}
                        style={[
                          styles.batchWriteBtn,
                          {
                            backgroundColor: colors.primary,
                            borderColor: colors.primary,
                            borderRadius: radius.md,
                            borderWidth,
                            opacity: isBatchSubmitting || hasAnySingleSubmitting ? 0.65 : 1,
                          },
                        ]}
                      >
                        {isBatchSubmitting || hasAnySingleSubmitting ? (
                          <ActivityIndicator size="small" color={colors.onPrimary} />
                        ) : (
                          <CheckCheck size={17} color={colors.onPrimary} />
                        )}
                        <Text
                          style={[
                            styles.batchWriteText,
                            useSansLabels && styles.sansFont,
                            { color: colors.onPrimary },
                          ]}
                        >
                          {isBatchSubmitting
                            ? '批次寫入中...'
                            : hasAnySingleSubmitting
                              ? '單筆寫入中...'
                              : `一鍵全部寫入 · ${unsavedCount} 筆`}
                        </Text>
                      </SpringPressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}

          {isAnalyzingAI ? <AiSkeletonDraftCard /> : null}
        </ScrollView>

        {/* Compressing / Attached Image Preview */}
        {isCompressingImage ? (
          <View
            style={[
              styles.attachmentBar,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <View
              style={[
                styles.attachmentLoadingBox,
                {
                  backgroundColor: colors.accentBg,
                  borderColor: colors.accent,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            >
              <ActivityIndicator size="small" color={colors.accent} />
            </View>
            <View style={styles.flex1}>
              <Text
                style={[
                  styles.attachmentTitle,
                  useSansLabels && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                正在壓縮收據照片...
              </Text>
              <Text style={[styles.attachmentSub, { color: colors.textMuted }]}>
                最佳化尺寸與畫質以加速 AI 辨識，請稍候
              </Text>
            </View>
          </View>
        ) : attachedImage ? (
          <View
            style={[
              styles.attachmentBar,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <Image
              source={{ uri: attachedImage.uri }}
              style={[
                styles.attachmentThumb,
                { borderColor: colors.accent, borderRadius: radius.sm, borderWidth },
              ]}
            />
            <View style={styles.flex1}>
              <Text
                style={[
                  styles.attachmentTitle,
                  useSansLabels && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                已附加收據照片
              </Text>
              <Text style={[styles.attachmentSub, { color: colors.textMuted }]}>
                可直接按傳送讓 AI 辨識明細
              </Text>
            </View>
            <SpringPressable
              disabled={isAnalyzingAI}
              pressedScale={0.9}
              onPress={handleRemoveAttachedImage}
              accessibilityRole="button"
              accessibilityLabel="移除附件照片"
              style={[
                styles.removeAttachmentBtn,
                {
                  backgroundColor: colors.chipBg,
                  borderColor: colors.border,
                  borderRadius: radius.sm,
                  borderWidth,
                  opacity: isAnalyzingAI ? 0.5 : 1,
                },
              ]}
            >
              <X size={15} color={colors.textSecondary} />
            </SpringPressable>
          </View>
        ) : null}

        {/* Non-blocking 5-second Auto-Commit Undo Bar */}
        {undoState ? (
          <AutoCommitUndoBar
            visible
            itemName={undoState.itemName}
            amount={undoState.amount}
            currency={undoState.currency}
            triggerKey={undoState.triggerKey}
            durationMs={AUTO_COMMIT_UNDO_DURATION_MS}
            isUndoing={isUndoingAutoCommit}
            onUndo={() => {
              void handleUndoAutoCommit();
            }}
          />
        ) : null}

        {/* Isolated Memoized AI Composer Bar / Archived Read-Only Bar */}
        {isArchivedReadOnly && activeProject ? (
          <View
            style={[
              styles.readOnlyFooter,
              {
                backgroundColor: colors.surface,
                borderTopColor: isFintech ? colors.divider : colors.border,
              },
            ]}
          >
            <View style={styles.readOnlyFooterLeft}>
              <Archive size={16} color={colors.textMuted} />
              <Text
                style={[styles.readOnlyFooterText, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                此專案已封存，對話紀錄僅供檢視
              </Text>
            </View>
            {onInspectProject ? (
              <Pressable
                onPress={() => onInspectProject(activeProject.id)}
                accessibilityRole="button"
                accessibilityLabel={`查看${activeProject.name}明細`}
                style={[
                  styles.readOnlyFooterBtn,
                  {
                    backgroundColor: colors.primaryBg,
                    borderColor: colors.primary,
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <Text style={[styles.readOnlyFooterBtnText, { color: colors.primary }]}>
                  查看明細
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <AiComposerBar
            ref={composerRef}
            disabled={isClearingChat}
            isAnalyzingAI={isAnalyzingAI}
            isCompressingImage={isCompressingImage}
            isStartingRecording={isStartingRecording}
            hasAttachedImage={attachedImage !== null}
            isRecording={isRecording}
            recordingSeconds={recordingSeconds}
            pulseAnim={pulseAnim}
            waveAnims={waveAnims}
            onDirtyChange={setHasComposerText}
            onSend={handleComposerSend}
            onPickImage={handlePickImage}
            onStartVoice={handleStartVoice}
            onCancelVoice={handleCancelVoice}
            onFinishVoice={handleFinishVoice}
            placeholder={composerPlaceholder}
          />
        )}

        {/* Gemini-Style Left Project Channel Drawer */}
        <AiProjectDrawer
          visible={isActive && drawerVisible}
          activeChannelId={activeChannelId}
          projects={projectsList}
          projectStatsMap={projectStatsMap}
          baseCurrency={baseCurrency}
          onClose={() => setDrawerVisible(false)}
          onSelectChannel={handleSelectChannel}
          onCreateProject={handleCreateProjectInDrawer}
        />

        {/* Clear AI Chat Confirmation Modal (cross-platform: iOS, Android, Web) */}
        <Modal
          visible={isActive && clearChatConfirmVisible}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!isClearingChat) setClearChatConfirmVisible(false);
          }}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => {
              if (!isClearingChat) setClearChatConfirmVisible(false);
            }}
          >
            <Pressable
              style={[
                styles.modalCard,
                {
                  backgroundColor: isChiikawa ? colors.modalBg : colors.surface,
                  borderColor: isChiikawa
                    ? colors.cardBorder
                    : isFintech
                      ? colors.border
                      : colors.accent,
                  borderRadius: radius.card,
                  borderWidth,
                },
              ]}
              onPress={(e) => e.stopPropagation()}
            >
              {showHudReticle ? <HudReticle variant="accent" /> : null}
              <Text
                style={[
                  styles.modalTitle,
                  useSansLabels && styles.sansFont,
                  { color: colors.text },
                ]}
              >
                {activeProject ? `清除「${activeProject.name}」對話？` : '清除「一般日常」對話？'}
              </Text>
              <Text style={[styles.modalMessage, { color: colors.textSecondary }]}>
                確定要清除此頻道所有已保留的對話紀錄與未寫入草稿嗎？其他頻道與已寫入帳本的交易不受影響。
              </Text>

              <View style={styles.modalActions}>
                <SpringPressable
                  disabled={isClearingChat}
                  pressedScale={0.95}
                  onPress={() => setClearChatConfirmVisible(false)}
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.chipBg,
                      borderColor: colors.border,
                      borderRadius: radius.md,
                      borderWidth,
                      opacity: isClearingChat ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalBtnText,
                      useSansLabels && styles.sansFont,
                      { color: colors.textSecondary },
                    ]}
                  >
                    取消
                  </Text>
                </SpringPressable>
                <SpringPressable
                  disabled={isClearingChat}
                  pressedScale={0.95}
                  haptic="light"
                  onPress={handleConfirmClearAiChat}
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.danger,
                      borderColor: colors.danger,
                      borderRadius: radius.md,
                      borderWidth,
                      opacity: isClearingChat ? 0.65 : 1,
                    },
                  ]}
                >
                  {isClearingChat ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text
                      style={[
                        styles.modalBtnText,
                        useSansLabels && styles.sansFont,
                        { color: '#FFFFFF' },
                      ]}
                    >
                      確認清除
                    </Text>
                  )}
                </SpringPressable>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  flex1: {
    flex: 1,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  promptBar: {
    borderBottomWidth: 1,
    paddingVertical: 8,
  },
  promptScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  promptChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  promptChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  chatContent: {
    padding: 14,
    gap: 14,
    paddingBottom: 24,
  },
  msgGroup: {
    gap: 10,
    maxWidth: '100%',
  },
  msgGroupUser: {
    alignItems: 'flex-end',
  },
  msgGroupAI: {
    alignItems: 'flex-start',
  },
  companionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  companionFallbackBadge: {
    width: 42,
    height: 42,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companionBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  companionBannerSub: {
    fontSize: 11,
    lineHeight: 16,
  },
  assistantRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    maxWidth: '100%',
  },
  assistantSparklesAvatar: {
    width: 30,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  assistantBubbleWarm: {
    flexShrink: 1,
    maxWidth: '84%',
  },
  bubble: {
    position: 'relative',
    maxWidth: '90%',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 7,
  },
  aiBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  aiBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20,
  },
  aiMetaCaption: {
    fontSize: 10.5,
    marginTop: 4,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    opacity: 0.8,
  },
  chatImage: {
    width: 180,
    height: 120,
    borderWidth: 1,
    resizeMode: 'cover',
  },
  draftsStack: {
    width: '100%',
    gap: 10,
  },
  batchWriteBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  batchWriteText: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  attachmentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  attachmentThumb: {
    width: 44,
    height: 44,
  },
  attachmentLoadingBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentTitle: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  attachmentSub: {
    fontSize: 11,
  },
  removeAttachmentBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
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
  readOnlyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  readOnlyFooterLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  readOnlyFooterText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  readOnlyFooterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  readOnlyFooterBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sansFont: {
    fontFamily: undefined,
  },
});
