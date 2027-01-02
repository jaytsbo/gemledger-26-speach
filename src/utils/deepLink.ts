export const QUICK_ADD_DEEP_LINKS = {
  aiVoice: 'gemledger://quick-add?mode=ai&voice=1',
  ai: 'gemledger://quick-add?mode=ai',
  manual: 'gemledger://quick-add?mode=manual',
} as const;

export interface QuickAddDeepLinkParams {
  mode?: string | string[];
  voice?: string | string[];
  editId?: string | string[];
  projectId?: string | string[];
}

export interface QuickAddDeepLinkResult {
  initialMode: 'manual' | 'ai';
  autoStartVoice: boolean;
  editId?: string;
  projectId?: string;
}

function getFirstParam(value?: string | string[]): string | undefined {
  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' ? first.trim() : undefined;
  }
  return typeof value === 'string' ? value.trim() : undefined;
}

function isTruthyVoiceFlag(value?: string): boolean {
  if (!value) return false;
  const normalized = value.toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

export function parseQuickAddDeepLinkParams(
  params: QuickAddDeepLinkParams,
): QuickAddDeepLinkResult {
  const editIdRaw = getFirstParam(params.editId);
  const editId = editIdRaw ? editIdRaw : undefined;
  const modeRaw = getFirstParam(params.mode)?.toLowerCase();
  const voiceRaw = getFirstParam(params.voice);
  const projectIdRaw = getFirstParam(params.projectId);
  const projectId = projectIdRaw ? projectIdRaw : undefined;

  let result: QuickAddDeepLinkResult;
  if (editId) {
    result = {
      initialMode: 'manual',
      autoStartVoice: false,
      editId,
    };
  } else if (isTruthyVoiceFlag(voiceRaw)) {
    result = {
      initialMode: 'ai',
      autoStartVoice: true,
      ...(projectId ? { projectId } : {}),
    };
  } else if (modeRaw === 'ai') {
    result = {
      initialMode: 'ai',
      autoStartVoice: false,
      ...(projectId ? { projectId } : {}),
    };
  } else if (projectId) {
    result = {
      initialMode: modeRaw === 'manual' ? 'manual' : 'ai',
      autoStartVoice: false,
      projectId,
    };
  } else {
    result = {
      initialMode: 'manual',
      autoStartVoice: false,
    };
  }

  console.log(
    `[deepLink/parseQuickAddDeepLinkParams] Parsed - mode=${modeRaw ?? 'none'}, voice=${voiceRaw ?? 'none'}, editId=${editId ?? 'none'}, projectId=${projectId ?? 'none'} -> initialMode=${result.initialMode}, autoStartVoice=${result.autoStartVoice}`,
  );

  return result;
}
