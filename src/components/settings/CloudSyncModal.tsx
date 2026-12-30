import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Copy,
  FileUp,
  Inbox,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react-native';
import { MONO_FONT } from '@/components/ui/HudReticle';
import {
  ackInvoices,
  clearCloudSyncConfig,
  fetchInvoiceInbox,
  loadCloudSyncConfig,
  loadLocalSyncVersions,
  requestMagicLink,
  resolveSyncConflict,
  saveCloudSyncConfig,
  saveLocalSyncVersions,
  signInWithGoogleIdToken,
  syncTransactionsEncrypted,
  verifyMagicLink,
} from '@/services/cloudSyncService';
import { useLedgerStore } from '@/store/useLedgerStore';
import { useAppTheme } from '@/theme/ThemeContext';
import type { Transaction, TransactionInput } from '@/types/ledger';
import type {
  CloudSyncConfig,
  ParsedInvoiceRecord,
  SyncConflictItem,
  SyncConflictResolution,
} from '@/types/sync';
import { decodeCsvBytes } from '@/utils/csvImport';
import { formatMoney } from '@/utils/currency';
import {
  dedupeInvoicesAgainstTransactions,
  invoiceToTransactionInput,
  normalizeInvoiceDate,
  normalizeInvoiceNo,
  parseTaiwanInvoiceCsv,
} from '@/utils/invoiceCsv';
import { SettingsModalFrame } from './SettingsModalFrame';
import { FeedbackState, formatFxTimestamp } from './settingsHelpers';

interface CloudSyncModalProps {
  visible: boolean;
  onClose: () => void;
  onFeedback: (fb: FeedbackState) => void;
  onConfigChange?: (config: CloudSyncConfig | null) => void;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToBytes(b64: string): Uint8Array {
  const sanitized = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!sanitized) return new Uint8Array(0);
  const padLen = sanitized.length % 4 === 0 ? 0 : 4 - (sanitized.length % 4);
  const normalized = sanitized + '='.repeat(padLen);

  if (typeof atob === 'function') {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  const clean = normalized.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(clean[i]);
    const c2 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c3 = i + 2 < clean.length ? BASE64_CHARS.indexOf(clean[i + 2]) : -1;
    const c4 = i + 3 < clean.length ? BASE64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c1 < 0 || c2 < 0) throw new Error('Base64 格式無效');
    out[p++] = (c1 << 2) | (c2 >> 4);
    if (c3 >= 0) out[p++] = ((c2 & 15) << 4) | (c3 >> 2);
    if (c4 >= 0) out[p++] = ((c3 & 3) << 6) | c4;
  }
  return out.subarray(0, p);
}

async function readPickedText(asset: DocumentPicker.DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web') {
    const webFile = (asset as { file?: File }).file;
    if (webFile && typeof FileReader !== 'undefined') {
      const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(new Error('無法讀取發票 CSV 檔案'));
        reader.readAsArrayBuffer(webFile);
      });
      return decodeCsvBytes(new Uint8Array(buf));
    }
    const res = await fetch(asset.uri);
    if (!res.ok) throw new Error('無法讀取發票 CSV 檔案');
    return decodeCsvBytes(new Uint8Array(await res.arrayBuffer()));
  }

  try {
    const b64 = await FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return decodeCsvBytes(base64ToBytes(b64));
  } catch (err) {
    console.warn('[Settings/CloudSyncModal] ReadBase64Fallback -', err);
    return FileSystem.readAsStringAsync(asset.uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
  }
}

function toTransactionInput(tx: Transaction): TransactionInput {
  return {
    date: tx.date,
    time: tx.time,
    account: tx.account,
    name: tx.name,
    category: tx.category,
    currency: tx.currency,
    amount: tx.amount,
    note: tx.note,
    ...(tx.tags?.length ? { tags: [...tx.tags] } : {}),
    ...(tx.projectId ? { projectId: tx.projectId } : {}),
    ...(tx.splitGroupId ? { splitGroupId: tx.splitGroupId } : {}),
    ...(tx.reimbursementStatus ? { reimbursementStatus: tx.reimbursementStatus } : {}),
    ...(tx.invoiceNo ? { invoiceNo: tx.invoiceNo } : {}),
    ...(tx.recurringRuleId ? { recurringRuleId: tx.recurringRuleId } : {}),
    ...(tx.recurringDueDate ? { recurringDueDate: tx.recurringDueDate } : {}),
  };
}

export function CloudSyncModal({
  visible,
  onClose,
  onFeedback,
  onConfigChange,
}: CloudSyncModalProps) {
  const { colors, radius, borderWidth } = useAppTheme();
  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);
  const addTransaction = useLedgerStore((s) => s.addTransaction);
  const updateTransaction = useLedgerStore((s) => s.updateTransaction);
  const batchAddTransactions = useLedgerStore((s) => s.batchAddTransactions);

  const [config, setConfig] = useState<CloudSyncConfig | null>(null);
  const [workerUrl, setWorkerUrl] = useState('');
  const [email, setEmail] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [googleIdToken, setGoogleIdToken] = useState('');
  const [showGoogleToken, setShowGoogleToken] = useState(false);
  const [passphrase, setPassphrase] = useState('');

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<FeedbackState | null>(null);
  const [conflicts, setConflicts] = useState<SyncConflictItem[]>([]);

  useEffect(() => {
    if (!visible) return;
    const loaded = loadCloudSyncConfig();
    setConfig(loaded);
    if (loaded) {
      setWorkerUrl(loaded.workerUrl || '');
      setEmail(loaded.email || '');
    }
    setStatusMessage(null);
  }, [visible]);

  const defaultInvoiceAccount =
    settings.accounts.includes('悠遊卡')
      ? '悠遊卡'
      : settings.accounts[0] || '現金';

  const forwardingAddress =
    config?.invoiceAlias
      ? `${config.invoiceAlias}@${config.invoiceDomain || 'gemledger.app'}`
      : '';

  const applyConfig = (next: CloudSyncConfig | null) => {
    setConfig(next);
    if (next) {
      saveCloudSyncConfig(next);
    } else {
      clearCloudSyncConfig();
    }
    onConfigChange?.(next);
  };

  const handleRequestMagicLink = async () => {
    setBusyAction('magic');
    setStatusMessage(null);
    try {
      const res = await requestMagicLink(workerUrl, email);
      if (res.devToken) {
        setVerifyToken(res.devToken);
      }
      setStatusMessage({
        type: 'success',
        message: res.devToken
          ? '已產生開發驗證 Token，請直接點擊「驗證登入」。'
          : res.message || '驗證信已寄出，請貼上信中 Token 完成登入。',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : '寄送驗證信失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyMagicLink = async () => {
    setBusyAction('verify');
    setStatusMessage(null);
    try {
      const res = await verifyMagicLink(workerUrl, verifyToken);
      const next: CloudSyncConfig = {
        workerUrl: workerUrl.trim().replace(/\/+$/, ''),
        email: res.user.email || email.trim(),
        userId: res.user.id,
        token: res.token,
        invoiceAlias: res.user.invoiceAlias,
        invoiceDomain: res.user.invoiceDomain || config?.invoiceDomain || '',
        lastSyncedAt: config?.lastSyncedAt,
      };
      applyConfig(next);
      setVerifyToken('');
      setStatusMessage({ type: 'success', message: `已登入 ${next.email}` });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : '驗證登入失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusyAction('google');
    setStatusMessage(null);
    try {
      const res = await signInWithGoogleIdToken(workerUrl, googleIdToken);
      const next: CloudSyncConfig = {
        workerUrl: workerUrl.trim().replace(/\/+$/, ''),
        email: res.user.email,
        userId: res.user.id,
        token: res.token,
        invoiceAlias: res.user.invoiceAlias,
        invoiceDomain: res.user.invoiceDomain || config?.invoiceDomain || '',
        lastSyncedAt: config?.lastSyncedAt,
      };
      applyConfig(next);
      setGoogleIdToken('');
      setShowGoogleToken(false);
      setStatusMessage({ type: 'success', message: `已透過 Google 登入 ${next.email}` });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : 'Google 登入失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = () => {
    applyConfig(null);
    setConflicts([]);
    setPassphrase('');
    setStatusMessage({ type: 'success', message: '已清除雲端同步連線設定（本機資料保留）。' });
  };

  const handleSyncNow = async () => {
    if (!config?.token) {
      setStatusMessage({ type: 'error', message: '請先登入雲端同步帳號。' });
      return;
    }
    if (!passphrase.trim()) {
      setStatusMessage({ type: 'error', message: '請輸入端對端加密密碼（Passphrase）。' });
      return;
    }

    setBusyAction('sync');
    setStatusMessage(null);
    try {
      const effectiveConfig: CloudSyncConfig = {
        ...config,
        workerUrl: workerUrl.trim().replace(/\/+$/, '') || config.workerUrl,
      };
      const localVersions = loadLocalSyncVersions();
      const result = await syncTransactionsEncrypted({
        config: effectiveConfig,
        passphrase,
        localTransactions: transactions,
        localVersions,
      });

      // Upsert pulled remote transactions
      const localIdSet = new Set(transactions.map((t) => String(t.id)));
      const newToAdd: TransactionInput[] = [];
      let updatedCount = 0;
      for (const remoteTx of result.pulledTransactions) {
        const rid = String(remoteTx.id);
        if (localIdSet.has(rid)) {
          await updateTransaction(remoteTx.id, toTransactionInput(remoteTx));
          updatedCount += 1;
        } else {
          newToAdd.push(toTransactionInput(remoteTx));
        }
      }
      if (newToAdd.length > 0) {
        await batchAddTransactions(newToAdd);
      }

      saveLocalSyncVersions(result.updatedVersions);
      const nextConfig: CloudSyncConfig = {
        ...effectiveConfig,
        lastSyncedAt: result.serverTime,
      };
      applyConfig(nextConfig);
      setConflicts(result.conflicts);

      const summary = `同步完成：上傳 ${result.pushedCount} 筆、下載新增 ${newToAdd.length} 筆 / 更新 ${updatedCount} 筆${
        result.conflicts.length > 0 ? `，有 ${result.conflicts.length} 筆衝突待處理` : ''
      }`;
      setStatusMessage({
        type: result.conflicts.length > 0 ? 'error' : 'success',
        message: summary,
      });
      if (result.conflicts.length === 0) {
        onFeedback({ type: 'success', message: summary });
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : '加密同步失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveConflict = async (
    conflict: SyncConflictItem,
    resolution: SyncConflictResolution,
  ) => {
    setBusyAction(`conflict-${conflict.recordId}`);
    setStatusMessage(null);
    try {
      const resolved = resolveSyncConflict(conflict, resolution);
      const localIdSet = new Set(transactions.map((t) => String(t.id)));
      for (const tx of resolved.toUpsert) {
        if (localIdSet.has(String(tx.id))) {
          await updateTransaction(tx.id, toTransactionInput(tx));
        } else {
          await addTransaction(toTransactionInput(tx));
        }
      }
      const versions = loadLocalSyncVersions();
      versions[conflict.recordId] = Math.max(
        versions[conflict.recordId] ?? 0,
        conflict.remoteVersion,
      );
      saveLocalSyncVersions(versions);
      setConflicts((prev) => prev.filter((c) => c.recordId !== conflict.recordId));

      const labelMap: Record<SyncConflictResolution, string> = {
        keep_local: '已保留本機版本',
        keep_remote: '已保留雲端版本',
        keep_both: '已同時保留本機與雲端版本',
      };
      setStatusMessage({ type: 'success', message: `${labelMap[resolution]}（${conflict.localTx.name}）` });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : '衝突處理失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyAlias = async () => {
    if (!forwardingAddress) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(forwardingAddress);
        setStatusMessage({ type: 'success', message: `已複製轉寄信箱：${forwardingAddress}` });
      } else {
        await Share.share({ message: forwardingAddress, title: '發票轉寄信箱' });
      }
    } catch {
      setStatusMessage({ type: 'error', message: '複製失敗，請長按文字手動複製。' });
    }
  };

  const handlePullInboxInvoices = async () => {
    if (!config?.token) {
      setStatusMessage({ type: 'error', message: '請先登入雲端同步帳號。' });
      return;
    }
    setBusyAction('inbox');
    setStatusMessage(null);
    try {
      const inboxItems = await fetchInvoiceInbox(config);
      if (inboxItems.length === 0) {
        setStatusMessage({ type: 'success', message: '收件匣目前沒有新的電子發票。' });
        return;
      }

      const parsedInvoices: ParsedInvoiceRecord[] = inboxItems.map((item) => ({
        invoiceNo: normalizeInvoiceNo(item.invoiceNo) ?? item.invoiceNo,
        date: normalizeInvoiceDate(item.invoiceDate),
        sellerName: item.sellerName || `發票 ${item.invoiceNo}`,
        amount: Math.abs(item.amount || 0),
        items: item.items || [],
        category: '食',
        rawLine: item.rawCsvLine || '',
      }));

      // Re-run keyword category inference via parser when rawCsvLine exists
      const refinedInvoices = parsedInvoices.map((inv) => {
        if (!inv.rawLine) return inv;
        const reparsed = parseTaiwanInvoiceCsv(inv.rawLine);
        if (reparsed.length > 0 && reparsed[0].category) {
          return { ...inv, category: reparsed[0].category };
        }
        return inv;
      });

      const { fresh, skippedCount } = dedupeInvoicesAgainstTransactions(
        refinedInvoices,
        transactions,
      );
      if (fresh.length > 0) {
        const inputs = fresh.map((inv) => invoiceToTransactionInput(inv, defaultInvoiceAccount));
        await batchAddTransactions(inputs);
      }

      const ackNos = inboxItems.map((i) => i.invoiceNo).filter(Boolean);
      await ackInvoices(config, ackNos);

      const msg = `發票擷取完成：新增 ${fresh.length} 筆、略過重複 ${skippedCount} 筆`;
      setStatusMessage({ type: 'success', message: msg });
      onFeedback({ type: 'success', message: msg });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : '拉取收件匣發票失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportInvoiceCsvFile = async () => {
    setBusyAction('csv');
    setStatusMessage(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const text = await readPickedText(picked.assets[0]);
      const parsed = parseTaiwanInvoiceCsv(text);
      if (parsed.length === 0) {
        setStatusMessage({
          type: 'error',
          message: '檔案中找不到有效的財政部電子發票（M|/D| 或含發票號碼欄位）。',
        });
        return;
      }

      const { fresh, skippedCount } = dedupeInvoicesAgainstTransactions(parsed, transactions);
      if (fresh.length === 0) {
        setStatusMessage({
          type: 'success',
          message: `已略過 ${skippedCount} 筆重複發票，無須重複匯入。`,
        });
        return;
      }

      const inputs = fresh.map((inv) => invoiceToTransactionInput(inv, defaultInvoiceAccount));
      await batchAddTransactions(inputs);
      const msg = `已匯入財政部發票 ${fresh.length} 筆（略過重複 ${skippedCount} 筆）`;
      setStatusMessage({ type: 'success', message: msg });
      onFeedback({ type: 'success', message: msg });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        message: err instanceof Error ? err.message : '匯入發票 CSV 失敗',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = busyAction !== null;

  return (
    <SettingsModalFrame
      visible={visible}
      title="雲端 E2E 同步與發票載具"
      subtitle={config?.token ? `已連線 · ${config.email}` : '零知識端對端加密（AES-256-GCM）'}
      onClose={onClose}
      accentVariant="primary"
    >
      {/* Status Banner */}
      {statusMessage ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor:
                statusMessage.type === 'success' ? colors.incomeBg : colors.expenseBg,
              borderColor: statusMessage.type === 'success' ? colors.income : colors.expense,
              borderRadius: radius.sm,
              borderWidth,
            },
          ]}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 size={15} color={colors.income} />
          ) : (
            <AlertTriangle size={15} color={colors.expense} />
          )}
          <Text
            style={[
              styles.bannerText,
              { color: statusMessage.type === 'success' ? colors.income : colors.expense },
            ]}
          >
            {statusMessage.message}
          </Text>
        </View>
      ) : null}

      {/* Section 1: Worker & Auth */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: colors.border,
            borderRadius: radius.md,
            borderWidth,
          },
        ]}
      >
        <View style={styles.cardTitleRow}>
          <Cloud size={15} color={colors.primary} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            同步伺服器與帳號驗證
          </Text>
          {config?.token ? (
            <Pressable
              onPress={handleSignOut}
              disabled={isBusy}
              style={[
                styles.miniGhostBtn,
                { borderColor: colors.border, borderRadius: radius.sm, borderWidth },
              ]}
            >
              <LogOut size={12} color={colors.danger} />
              <Text style={[styles.miniGhostBtnText, { color: colors.danger }]}>登出</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>Worker 同步網址</Text>
        <TextInput
          value={workerUrl}
          onChangeText={setWorkerUrl}
          placeholder="https://gemledger-sync.your-subdomain.workers.dev"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.sm,
              borderWidth,
            },
          ]}
        />

        {!config?.token ? (
          <>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Email Magic Link</Text>
            <View style={styles.inlineRow}>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  styles.flexInput,
                  {
                    color: colors.text,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    borderWidth,
                  },
                ]}
              />
              <Pressable
                onPress={handleRequestMagicLink}
                disabled={isBusy}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: radius.sm,
                    opacity: isBusy ? 0.6 : 1,
                  },
                ]}
              >
                {busyAction === 'magic' ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <>
                    <Mail size={13} color={colors.onPrimary} />
                    <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>寄送</Text>
                  </>
                )}
              </Pressable>
            </View>

            <View style={styles.inlineRow}>
              <TextInput
                value={verifyToken}
                onChangeText={setVerifyToken}
                placeholder="貼上驗證信 Token"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  styles.flexInput,
                  {
                    color: colors.text,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    borderWidth,
                  },
                ]}
              />
              <Pressable
                onPress={handleVerifyMagicLink}
                disabled={isBusy}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.accent,
                    borderRadius: radius.sm,
                    opacity: isBusy ? 0.6 : 1,
                  },
                ]}
              >
                {busyAction === 'verify' ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>驗證登入</Text>
                )}
              </Pressable>
            </View>

            <Pressable onPress={() => setShowGoogleToken((v) => !v)} hitSlop={6}>
              <Text style={[styles.linkToggle, { color: colors.accent }]}>
                {showGoogleToken ? '隱藏 Google ID Token 登入' : '改用 Google ID Token 登入（選填）'}
              </Text>
            </Pressable>
            {showGoogleToken ? (
              <View style={styles.inlineRow}>
                <TextInput
                  value={googleIdToken}
                  onChangeText={setGoogleIdToken}
                  placeholder="貼上 Google ID Token"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    styles.flexInput,
                    {
                      color: colors.text,
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderRadius: radius.sm,
                      borderWidth,
                    },
                  ]}
                />
                <Pressable
                  onPress={handleGoogleSignIn}
                  disabled={isBusy}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: colors.accent,
                      borderRadius: radius.sm,
                      opacity: isBusy ? 0.6 : 1,
                    },
                  ]}
                >
                  {busyAction === 'google' ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <Text style={[styles.actionBtnText, { color: colors.onPrimary }]}>登入</Text>
                  )}
                </Pressable>
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      {/* Section 2: E2E Passphrase & Sync Now */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: colors.border,
            borderRadius: radius.md,
            borderWidth,
          },
        ]}
      >
        <View style={styles.cardTitleRow}>
          <KeyRound size={15} color={colors.primary} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            端對端加密密碼（E2E Passphrase）
          </Text>
        </View>
        <TextInput
          value={passphrase}
          onChangeText={setPassphrase}
          placeholder="輸入本機加解密密碼（至少 8 字元）"
          placeholderTextColor={colors.textMuted}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radius.sm,
              borderWidth,
            },
          ]}
        />
        <View style={styles.securityNoticeRow}>
          <ShieldCheck size={14} color={colors.income} />
          <Text style={[styles.securityNoticeText, { color: colors.textSecondary }]}>
            密碼僅於本機進行 PBKDF2 + AES-256-GCM 運算，絕不儲存或上傳伺服器。
          </Text>
        </View>

        <View style={styles.syncMetaRow}>
          <Text style={[styles.syncMetaText, { color: colors.textMuted }]}>
            上次同步：{formatFxTimestamp(config?.lastSyncedAt)}
          </Text>
          <Text style={[styles.syncMetaText, { color: colors.textMuted }]}>
            本機筆數：{transactions.length}
          </Text>
        </View>

        <Pressable
          onPress={handleSyncNow}
          disabled={isBusy}
          style={[
            styles.primaryCta,
            {
              backgroundColor: colors.primary,
              borderRadius: radius.sm,
              opacity: isBusy ? 0.6 : 1,
            },
          ]}
        >
          {busyAction === 'sync' ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <>
              <RefreshCw size={15} color={colors.onPrimary} />
              <Text style={[styles.primaryCtaText, { color: colors.onPrimary }]}>
                立即加密同步
              </Text>
            </>
          )}
        </Pressable>
      </View>

      {/* Section 3: Conflict Keep-Both Resolver */}
      {conflicts.length > 0 ? (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.warningBg,
              borderColor: colors.warning,
              borderRadius: radius.md,
              borderWidth,
            },
          ]}
        >
          <View style={styles.cardTitleRow}>
            <AlertTriangle size={15} color={colors.warning} />
            <Text style={[styles.cardTitle, { color: colors.warning }]}>
              衝突處理區（Keep-Both Resolver · {conflicts.length} 筆）
            </Text>
          </View>
          {conflicts.map((conflict) => {
            const resolving = busyAction === `conflict-${conflict.recordId}`;
            return (
              <View
                key={conflict.recordId}
                style={[
                  styles.conflictItem,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radius.sm,
                    borderWidth,
                  },
                ]}
              >
                <View style={styles.conflictColumns}>
                  <View style={styles.conflictCol}>
                    <Text style={[styles.conflictTag, { color: colors.primary }]}>本機版本</Text>
                    <Text style={[styles.conflictName, { color: colors.text }]} numberOfLines={1}>
                      {conflict.localTx.name}
                    </Text>
                    <Text style={[styles.conflictAmt, { color: colors.text }]}>
                      {formatMoney(conflict.localTx.amount, conflict.localTx.currency)}
                    </Text>
                    <Text style={[styles.conflictMeta, { color: colors.textMuted }]} numberOfLines={2}>
                      {conflict.localTx.date} · {conflict.localTx.account} · {conflict.localTx.category}
                      {conflict.localTx.note ? `\n${conflict.localTx.note}` : ''}
                    </Text>
                  </View>

                  <View style={[styles.conflictDivider, { backgroundColor: colors.divider }]} />

                  <View style={styles.conflictCol}>
                    <Text style={[styles.conflictTag, { color: colors.accent }]}>
                      雲端版本 (v{conflict.remoteVersion})
                    </Text>
                    <Text style={[styles.conflictName, { color: colors.text }]} numberOfLines={1}>
                      {conflict.remoteTx.name}
                    </Text>
                    <Text style={[styles.conflictAmt, { color: colors.text }]}>
                      {formatMoney(conflict.remoteTx.amount, conflict.remoteTx.currency)}
                    </Text>
                    <Text style={[styles.conflictMeta, { color: colors.textMuted }]} numberOfLines={2}>
                      {conflict.remoteTx.date} · {conflict.remoteTx.account} · {conflict.remoteTx.category}
                      {conflict.remoteTx.note ? `\n${conflict.remoteTx.note}` : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.conflictBtnRow}>
                  <Pressable
                    onPress={() => handleResolveConflict(conflict, 'keep_local')}
                    disabled={resolving}
                    style={[
                      styles.conflictBtn,
                      {
                        backgroundColor: colors.primaryBg,
                        borderColor: colors.primary,
                        borderRadius: radius.sm,
                        borderWidth,
                      },
                    ]}
                  >
                    <Text style={[styles.conflictBtnText, { color: colors.primary }]}>保留本機</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleResolveConflict(conflict, 'keep_remote')}
                    disabled={resolving}
                    style={[
                      styles.conflictBtn,
                      {
                        backgroundColor: colors.accentBg,
                        borderColor: colors.accent,
                        borderRadius: radius.sm,
                        borderWidth,
                      },
                    ]}
                  >
                    <Text style={[styles.conflictBtnText, { color: colors.accent }]}>保留雲端</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleResolveConflict(conflict, 'keep_both')}
                    disabled={resolving}
                    style={[
                      styles.conflictBtn,
                      {
                        backgroundColor: colors.incomeBg,
                        borderColor: colors.income,
                        borderRadius: radius.sm,
                        borderWidth,
                      },
                    ]}
                  >
                    <Text style={[styles.conflictBtnText, { color: colors.income }]}>兩筆都保留</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Section 4: Taiwan e-Invoice CSV Auto Fetch */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: colors.border,
            borderRadius: radius.md,
            borderWidth,
          },
        ]}
      >
        <View style={styles.cardTitleRow}>
          <Inbox size={15} color={colors.accent} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            雲端發票 CSV 自動擷取
          </Text>
        </View>

        {forwardingAddress ? (
          <View
            style={[
              styles.aliasRow,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.sm,
                borderWidth,
              },
            ]}
          >
            <Text style={[styles.aliasText, { color: colors.text }]} numberOfLines={1}>
              {forwardingAddress}
            </Text>
            <Pressable
              onPress={handleCopyAlias}
              hitSlop={8}
              style={[
                styles.copyBtn,
                {
                  backgroundColor: colors.primaryBg,
                  borderColor: colors.primary,
                  borderRadius: radius.sm,
                  borderWidth,
                },
              ]}
            >
              <Copy size={12} color={colors.primary} />
              <Text style={[styles.copyBtnText, { color: colors.primary }]}>複製</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[styles.helperText, { color: colors.textMuted }]}>
            登入同步帳號後，將取得專屬發票轉寄信箱（inv-xxx@domain），可自動接收財政部電子發票 CSV。
          </Text>
        )}

        <View style={styles.invoiceActionsRow}>
          <Pressable
            onPress={handlePullInboxInvoices}
            disabled={isBusy || !config?.token}
            style={[
              styles.secondaryCta,
              {
                backgroundColor: colors.accentBg,
                borderColor: colors.accent,
                borderRadius: radius.sm,
                borderWidth,
                opacity: isBusy || !config?.token ? 0.55 : 1,
              },
            ]}
          >
            {busyAction === 'inbox' ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <>
                <Inbox size={14} color={colors.accent} />
                <Text style={[styles.secondaryCtaText, { color: colors.accent }]}>
                  拉取收件匣發票
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            onPress={handleImportInvoiceCsvFile}
            disabled={isBusy}
            style={[
              styles.secondaryCta,
              {
                backgroundColor: colors.incomeBg,
                borderColor: colors.income,
                borderRadius: radius.sm,
                borderWidth,
                opacity: isBusy ? 0.55 : 1,
              },
            ]}
          >
            {busyAction === 'csv' ? (
              <ActivityIndicator size="small" color={colors.income} />
            ) : (
              <>
                <FileUp size={14} color={colors.income} />
                <Text style={[styles.secondaryCtaText, { color: colors.income }]}>
                  匯入財政部發票 CSV
                </Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </SettingsModalFrame>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  bannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 17,
  },
  card: {
    padding: 12,
    gap: 9,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  miniGhostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  miniGhostBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  input: {
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontWeight: '600',
  },
  flexInput: {
    flex: 1,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  actionBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  linkToggle: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  securityNoticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  securityNoticeText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  syncMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  syncMetaText: {
    fontSize: 11,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  primaryCta: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryCtaText: {
    fontSize: 13.5,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  conflictItem: {
    padding: 10,
    gap: 8,
  },
  conflictColumns: {
    flexDirection: 'row',
    gap: 8,
  },
  conflictCol: {
    flex: 1,
    gap: 2,
  },
  conflictDivider: {
    width: 1,
  },
  conflictTag: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  conflictName: {
    fontSize: 13,
    fontWeight: '700',
  },
  conflictAmt: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  conflictMeta: {
    fontSize: 11,
    lineHeight: 15,
  },
  conflictBtnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  conflictBtn: {
    flex: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  conflictBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  aliasRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  aliasText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  copyBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  helperText: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  invoiceActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryCta: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  secondaryCtaText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
