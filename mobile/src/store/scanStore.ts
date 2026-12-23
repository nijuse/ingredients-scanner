import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ParsedLabel } from '@/utils/labelParser';
import { MAX_READINGS } from '@/constants';

interface ScanState {
  // State
  isScanning: boolean;
  progress: number;
  result: ParsedLabel | null;

  // Internal refs (not persisted)
  _readings: Map<string, ParsedLabel>;
  _scanRevision: number;
  _sessionKeys: Set<string>;
  _samples: number;

  // Simple actions
  setIsScanning: (scanning: boolean) => void;
  setProgress: (progress: number) => void;
  setResult: (
    result:
      | ParsedLabel
      | null
      | ((prev: ParsedLabel | null) => ParsedLabel | null),
  ) => void;

  // Session management
  startSession: () => void;
  addReading: (
    text: string,
    parsed: ParsedLabel,
  ) => { distinct: number; samples: number };
  clearReadings: () => void;
  resetScan: () => void;
  getReadings: () => ParsedLabel[];
  getReadingEntries: () => [string, ParsedLabel][];
  getSessionReadingEntries: () => [string, ParsedLabel][];
  getScanRevision: () => number;

  // UI actions
  onPressMain: () => 'start' | 'finish';
  onPressRescan: () => void;
  onPressReset: () => void;
}

export const useScanStore = create<ScanState>()(
  persist(
    (set, get) => ({
      // Initial state
      isScanning: false,
      progress: 0,
      result: null,

      // Internal refs (not persisted)
      _readings: new Map(),
      _scanRevision: 0,
      _sessionKeys: new Set(),
      _samples: 0,

      // Simple setters
      setIsScanning: scanning => set({ isScanning: scanning }),
      setProgress: progress => set({ progress }),
      setResult: result =>
        set(state => {
          const nextResult =
            typeof result === 'function' ? result(state.result) : result;
          if (nextResult !== state.result) {
            console.log('[Scan] result updated:', nextResult);
          }
          return { result: nextResult };
        }),

      // Session management
      startSession: () => {
        console.log('[Scan] startSession called');
        set(state => ({
          isScanning: true,
          _scanRevision: state._scanRevision + 1,
          _sessionKeys: new Set(),
          _samples: 0,
          progress: 0,
        }));
      },

      addReading: (text: string, parsed: ParsedLabel) => {
        let distinct = 0;
        let samples = 0;

        set(state => {
          const map = new Map(state._readings);
          map.delete(text);
          map.set(text, parsed);

          // Maintain max readings
          while (map.size > MAX_READINGS) {
            map.delete(map.keys().next().value as string);
          }

          const sessionKeys = new Set(state._sessionKeys);
          sessionKeys.add(text);

          samples = state._samples + 1;
          distinct = sessionKeys.size;

          return {
            _readings: map,
            _sessionKeys: sessionKeys,
            _samples: samples,
          };
        });

        return { distinct, samples };
      },

      clearReadings: () =>
        set(state => {
          if (state.result !== null) {
            console.log('[Scan] result cleared:', null);
          }
          return {
            _readings: new Map(),
            result: null,
          };
        }),

      resetScan: () =>
        set(state => {
          if (state.result !== null) {
            console.log('[Scan] result cleared:', null);
          }
          return {
            _readings: new Map(),
            _scanRevision: state._scanRevision + 1,
            _sessionKeys: new Set(),
            _samples: 0,
            isScanning: false,
            progress: 0,
            result: null,
          };
        }),

      getReadings: () => {
        const { _readings } = get();
        return [..._readings.values()];
      },

      getReadingEntries: () => {
        const { _readings } = get();
        return [..._readings.entries()];
      },

      getSessionReadingEntries: () => {
        const { _readings, _sessionKeys } = get();
        return [..._sessionKeys].flatMap(key => {
          const parsed = _readings.get(key);
          return parsed ? [[key, parsed] as [string, ParsedLabel]] : [];
        });
      },

      getScanRevision: () => get()._scanRevision,

      // UI actions
      onPressMain: () => {
        const { isScanning } = get();

        if (isScanning) return 'finish';

        get().startSession();
        return 'start';
      },

      onPressRescan: () => {
        get().resetScan();
      },

      onPressReset: () => {
        get().resetScan();
      },
    }),
    {
      name: 'scan-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: () => ({}),
    },
  ),
);

// Selectors
export const useIsScanning = () => useScanStore(state => state.isScanning);
export const useProgress = () => useScanStore(state => state.progress);
export const useResult = () => useScanStore(state => state.result);
export const useScanActions = () =>
  useScanStore(state => ({
    addReading: state.addReading,
    getReadingEntries: state.getReadingEntries,
    getSessionReadingEntries: state.getSessionReadingEntries,
    getScanRevision: state.getScanRevision,
    resetScan: state.resetScan,
    onPressMain: state.onPressMain,
    onPressRescan: state.onPressRescan,
    onPressReset: state.onPressReset,
    setIsScanning: state.setIsScanning,
    setProgress: state.setProgress,
    setResult: state.setResult,
  }));