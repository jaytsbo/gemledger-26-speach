import { Camera, Check, Image as ImageIcon, Mic, Send, X } from 'lucide-react-native';
import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAppTheme } from '../../theme/ThemeContext';
import { MONO_FONT } from '../ui/HudReticle';
import { SpringPressable } from '../ui/SpringPressable';
import { formatDuration } from './quickAddHelpers';

export interface AiComposerBarHandle {
  setText: (next: string) => void;
  clear: () => void;
  getText: () => string;
}

export interface AiComposerBarProps {
  disabled: boolean;
  isAnalyzingAI: boolean;
  isCompressingImage: boolean;
  isStartingRecording: boolean;
  hasAttachedImage: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  pulseAnim: Animated.Value;
  waveAnims: Animated.Value[];
  onDirtyChange: (dirty: boolean) => void;
  onSend: (text: string) => void;
  onPickImage: (source: 'camera' | 'library') => void;
  onStartVoice: () => void;
  onCancelVoice: () => void;
  onFinishVoice: () => void;
  placeholder?: string;
}

const AiComposerBarInner = forwardRef<AiComposerBarHandle, AiComposerBarProps>(
  function AiComposerBarInner(
    {
      disabled,
      isAnalyzingAI,
      isCompressingImage,
      isStartingRecording,
      hasAttachedImage,
      isRecording,
      recordingSeconds,
      pulseAnim,
      waveAnims,
      onDirtyChange,
      onSend,
      onPickImage,
      onStartVoice,
      onCancelVoice,
      onFinishVoice,
      placeholder,
    },
    ref,
  ) {
    const { colors, isChiikawa, radius, borderWidth } = useAppTheme();
    const [inputText, setInputText] = useState('');
    const textRef = useRef('');
    const dirtyRef = useRef(false);

    const applyText = useCallback(
      (next: string) => {
        textRef.current = next;
        setInputText(next);
        const nextDirty = next.trim() !== '';
        if (nextDirty !== dirtyRef.current) {
          dirtyRef.current = nextDirty;
          onDirtyChange(nextDirty);
        }
      },
      [onDirtyChange],
    );

    useImperativeHandle(
      ref,
      () => ({
        setText: (next: string) => applyText(next),
        clear: () => applyText(''),
        getText: () => textRef.current,
      }),
      [applyText],
    );

    const handleSendPress = useCallback(() => {
      onSend(textRef.current);
    }, [onSend]);

    const handleCameraPress = useCallback(() => {
      onPickImage('camera');
    }, [onPickImage]);

    const handleLibraryPress = useCallback(() => {
      onPickImage('library');
    }, [onPickImage]);

    const isInputDisabled = disabled || isAnalyzingAI || isCompressingImage;
    const isVoiceDisabled =
      disabled || isAnalyzingAI || isStartingRecording || isCompressingImage;
    const showVoiceButton = inputText.trim() === '' && !hasAttachedImage && !isCompressingImage;

    const pillRadius = isChiikawa ? 999 : radius.md;
    const inputRadius = isChiikawa ? radius.lg : radius.md;

    if (isRecording) {
      return (
        <View
          style={[
            styles.composerBar,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <SpringPressable
            pressedScale={0.92}
            haptic="light"
            onPress={onCancelVoice}
            accessibilityRole="button"
            accessibilityLabel="取消錄音"
            style={[
              styles.touchBtn,
              {
                backgroundColor: colors.chipBg,
                borderColor: colors.border,
                borderRadius: pillRadius,
                borderWidth,
              },
            ]}
          >
            <X size={18} color={colors.textSecondary} />
          </SpringPressable>

          <View
            style={[
              styles.recordingPill,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.accent,
                borderRadius: pillRadius,
                borderWidth,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.recordingDot,
                { backgroundColor: colors.danger, opacity: pulseAnim },
              ]}
            />
            <Text style={[styles.recordingLabel, { color: colors.text }]}>聆聽中...</Text>

            <View style={styles.waveformRow}>
              {waveAnims.map((anim, idx) => (
                <Animated.View
                  key={`wave-${idx}`}
                  style={[
                    styles.waveBar,
                    {
                      backgroundColor: colors.accent,
                      transform: [{ scaleY: anim }],
                    },
                  ]}
                />
              ))}
            </View>

            <Text style={[styles.recordingTimer, { color: colors.primary }]}>
              {formatDuration(recordingSeconds)}
            </Text>
          </View>

          <SpringPressable
            pressedScale={0.94}
            haptic="light"
            onPress={onFinishVoice}
            accessibilityRole="button"
            accessibilityLabel="完成並送出語音"
            style={[
              styles.voiceSendBtn,
              {
                backgroundColor: colors.primary,
                borderColor: colors.primary,
                borderRadius: pillRadius,
                borderWidth,
              },
            ]}
          >
            <Check size={16} color={colors.onPrimary} />
            <Text style={[styles.voiceSendText, { color: colors.onPrimary }]}>送出</Text>
          </SpringPressable>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.composerBar,
          { backgroundColor: colors.surface, borderTopColor: colors.border },
        ]}
      >
        <SpringPressable
          disabled={isInputDisabled}
          pressedScale={0.92}
          haptic="light"
          onPress={handleCameraPress}
          accessibilityRole="button"
          accessibilityLabel="拍攝收據"
          style={[
            styles.touchBtn,
            {
              backgroundColor: colors.chipBg,
              borderColor: colors.border,
              borderRadius: pillRadius,
              borderWidth,
              opacity: isInputDisabled ? 0.5 : 1,
            },
          ]}
        >
          <Camera size={18} color={colors.textSecondary} />
        </SpringPressable>

        <SpringPressable
          disabled={isInputDisabled}
          pressedScale={0.92}
          haptic="light"
          onPress={handleLibraryPress}
          accessibilityRole="button"
          accessibilityLabel="選擇相片"
          style={[
            styles.touchBtn,
            {
              backgroundColor: colors.chipBg,
              borderColor: colors.border,
              borderRadius: pillRadius,
              borderWidth,
              opacity: isInputDisabled ? 0.5 : 1,
            },
          ]}
        >
          <ImageIcon size={18} color={colors.textSecondary} />
        </SpringPressable>

        <TextInput
          value={inputText}
          onChangeText={applyText}
          editable={!isInputDisabled}
          placeholder={placeholder || '輸入消費描述，如：東京拉麵 1080 JPY 現金'}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={500}
          accessibilityLabel="輸入消費描述"
          onSubmitEditing={handleSendPress}
          style={[
            styles.aiTextInput,
            {
              backgroundColor: colors.inputBg,
              borderColor: colors.border,
              borderRadius: inputRadius,
              borderWidth,
              color: colors.text,
            },
          ]}
        />

        {showVoiceButton ? (
          <SpringPressable
            disabled={isVoiceDisabled}
            pressedScale={0.92}
            haptic="light"
            onPress={onStartVoice}
            accessibilityRole="button"
            accessibilityLabel="語音記帳"
            style={[
              styles.touchBtn,
              {
                backgroundColor: colors.primary,
                borderColor: colors.primary,
                borderRadius: pillRadius,
                borderWidth,
                opacity: isVoiceDisabled ? 0.45 : 1,
              },
            ]}
          >
            {isAnalyzingAI || isStartingRecording ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Mic size={18} color={colors.onPrimary} />
            )}
          </SpringPressable>
        ) : (
          <SpringPressable
            disabled={isInputDisabled}
            pressedScale={0.92}
            haptic="light"
            onPress={handleSendPress}
            accessibilityRole="button"
            accessibilityLabel="送出 AI 解析"
            style={[
              styles.touchBtn,
              {
                backgroundColor: colors.primary,
                borderColor: colors.primary,
                borderRadius: pillRadius,
                borderWidth,
                opacity: isInputDisabled ? 0.45 : 1,
              },
            ]}
          >
            {isAnalyzingAI || isCompressingImage ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Send size={17} color={colors.onPrimary} />
            )}
          </SpringPressable>
        )}
      </View>
    );
  },
);

export const AiComposerBar = React.memo(AiComposerBarInner);

const styles = StyleSheet.create({
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  touchBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiTextInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 96,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  recordingPill: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  recordingLabel: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO_FONT,
  },
  waveformRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 20,
  },
  waveBar: {
    width: 3,
    height: 16,
    borderRadius: 2,
  },
  recordingTimer: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  voiceSendBtn: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  voiceSendText: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
});
