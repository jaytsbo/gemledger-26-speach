import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';
import { useLedgerStore } from '../store/useLedgerStore';
import type { ThemePreset } from '../types/ledger';
import {
  FINTECH_DARK_COLORS,
  FINTECH_RADIUS,
  getThemeColors,
  getThemeRadius,
  ThemeColors,
  ThemeMode,
  ThemeRadius,
} from './colors';

const THEME_STORAGE_KEY = 'GEMLEDGER_THEME_MODE';
const THEME_PRESET_STORAGE_KEY = 'GEMLEDGER_THEME_PRESET';

export interface ThemeContextValue {
  mode: ThemeMode;
  preset: ThemePreset;
  isDark: boolean;
  isFintech: boolean;
  isCyberpunk: boolean;
  isChiikawa: boolean;
  showHudReticle: boolean;
  borderWidth: number;
  colors: ThemeColors;
  radius: ThemeRadius;
  setMode: (mode: ThemeMode) => void;
  setPreset: (preset: ThemePreset) => void;
  toggleTheme: () => void;
  togglePreset: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  preset: 'fintech',
  isDark: true,
  isFintech: true,
  isCyberpunk: false,
  isChiikawa: false,
  showHudReticle: false,
  borderWidth: 1,
  colors: FINTECH_DARK_COLORS,
  radius: FINTECH_RADIUS,
  setMode: () => {},
  setPreset: () => {},
  toggleTheme: () => {},
  togglePreset: () => {},
});

function readStoredThemeMode(): ThemeMode | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      const val = globalThis.localStorage.getItem(THEME_STORAGE_KEY);
      if (val === 'light' || val === 'dark' || val === 'system') {
        return val;
      }
    }
  } catch {
    // Ignore storage read errors on restricted environments
  }
  return null;
}

function writeStoredThemeMode(mode: ThemeMode): void {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      globalThis.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage write errors
  }
}

function isValidThemePreset(val: unknown): val is ThemePreset {
  return val === 'fintech' || val === 'cyberpunk' || val === 'chiikawa';
}

function readStoredThemePreset(): ThemePreset | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      const val = globalThis.localStorage.getItem(THEME_PRESET_STORAGE_KEY);
      if (isValidThemePreset(val)) {
        return val;
      }
    }
  } catch {
    // Ignore storage read errors on restricted environments
  }
  return null;
}

function writeStoredThemePreset(preset: ThemePreset): void {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      globalThis.localStorage.setItem(THEME_PRESET_STORAGE_KEY, preset);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const storeThemeMode = useLedgerStore((s) => s.settings.themeMode);
  const storeThemePreset = useLedgerStore((s) => s.settings.themePreset);
  const storeInitialized = useLedgerStore((s) => s.initialized);
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [preset, setPresetState] = useState<ThemePreset>('fintech');
  const pendingThemeRef = useRef<ThemeMode | null>(null);
  const pendingPresetRef = useRef<ThemePreset | null>(null);

  useEffect(() => {
    const saved = readStoredThemeMode();
    if (saved) {
      console.log(`[ThemeContext/init] RestoreWeb - Mode:${saved}`);
      setModeState(saved);
    }
    const savedPreset = readStoredThemePreset();
    if (savedPreset) {
      console.log(`[ThemeContext/init] RestoreWeb - Preset:${savedPreset}`);
      setPresetState(savedPreset);
    }
  }, []);

  useEffect(() => {
    if (pendingThemeRef.current) return;
    if (
      !readStoredThemeMode() &&
      (storeThemeMode === 'light' || storeThemeMode === 'dark' || storeThemeMode === 'system')
    ) {
      console.log(`[ThemeContext/syncStore] Sync - Mode:${storeThemeMode}`);
      setModeState(storeThemeMode);
    }
  }, [storeThemeMode]);

  useEffect(() => {
    if (pendingPresetRef.current) return;
    if (!readStoredThemePreset() && isValidThemePreset(storeThemePreset)) {
      console.log(`[ThemeContext/syncStore] Sync - Preset:${storeThemePreset}`);
      setPresetState(storeThemePreset);
    }
  }, [storeThemePreset]);

  useEffect(() => {
    if (!storeInitialized) return;
    const patch: { themeMode?: ThemeMode; themePreset?: ThemePreset } = {};
    if (pendingThemeRef.current) {
      patch.themeMode = pendingThemeRef.current;
      pendingThemeRef.current = null;
    }
    if (pendingPresetRef.current) {
      patch.themePreset = pendingPresetRef.current;
      pendingPresetRef.current = null;
    }
    if (!patch.themeMode && !patch.themePreset) return;
    console.log(
      `[ThemeContext/flushPending] Persist - Mode:${patch.themeMode ?? 'keep'}, Preset:${patch.themePreset ?? 'keep'}`,
    );
    useLedgerStore
      .getState()
      .updateSettings(patch)
      .catch(() => {});
  }, [storeInitialized]);

  const setMode = useCallback((nextMode: ThemeMode) => {
    console.log(`[ThemeContext/setMode] Update - Mode:${nextMode}`);
    setModeState(nextMode);
    writeStoredThemeMode(nextMode);
    const store = useLedgerStore.getState();
    if (!store.initialized) {
      pendingThemeRef.current = nextMode;
      console.log(`[ThemeContext/setMode] Deferred - Waiting for store initialization, Mode:${nextMode}`);
      return;
    }
    pendingThemeRef.current = null;
    store
      .updateSettings({ themeMode: nextMode })
      .catch(() => {});
  }, []);

  const setPreset = useCallback((nextPreset: ThemePreset) => {
    console.log(`[ThemeContext/setPreset] Update - Preset:${nextPreset}`);
    setPresetState(nextPreset);
    writeStoredThemePreset(nextPreset);
    const store = useLedgerStore.getState();
    if (!store.initialized) {
      pendingPresetRef.current = nextPreset;
      console.log(
        `[ThemeContext/setPreset] Deferred - Waiting for store initialization, Preset:${nextPreset}`,
      );
      return;
    }
    pendingPresetRef.current = null;
    store
      .updateSettings({ themePreset: nextPreset })
      .catch(() => {});
  }, []);

  const isDark = useMemo(() => {
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    return systemScheme === 'dark';
  }, [mode, systemScheme]);

  const isFintech = preset === 'fintech';
  const isCyberpunk = preset === 'cyberpunk';
  const isChiikawa = preset === 'chiikawa';
  const showHudReticle = isCyberpunk;
  const borderWidth = isChiikawa ? 1.5 : 1;

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = isDark ? 'light' : 'dark';
    setMode(next);
  }, [isDark, setMode]);

  const togglePreset = useCallback(() => {
    const next: ThemePreset =
      preset === 'fintech' ? 'cyberpunk' : preset === 'cyberpunk' ? 'chiikawa' : 'fintech';
    setPreset(next);
  }, [preset, setPreset]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      preset,
      isDark,
      isFintech,
      isCyberpunk,
      isChiikawa,
      showHudReticle,
      borderWidth,
      colors: getThemeColors(preset, isDark),
      radius: getThemeRadius(preset),
      setMode,
      setPreset,
      toggleTheme,
      togglePreset,
    }),
    [
      mode,
      preset,
      isDark,
      isFintech,
      isCyberpunk,
      isChiikawa,
      showHudReticle,
      borderWidth,
      setMode,
      setPreset,
      toggleTheme,
      togglePreset,
    ],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
