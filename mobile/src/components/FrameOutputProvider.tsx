import React, { createContext, useContext, useEffect, useRef, useCallback } from 'react';
import { useFrameOutput, type CameraFrameOutput } from 'react-native-vision-camera';
import { useTextRecognition } from 'react-native-vision-camera-ocr-plus';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';
import { useShallow } from 'zustand/react/shallow';

import { MAX_SAMPLES, MIN_DISTINCT, MIN_SAMPLES } from '@/constants';
import { useAppActions, useAppStore } from '@/store/index';
import { extractIngredientSection } from '@/utils/ingredientSection';
import type { ParsedLabel } from '@/utils/labelParser';
import {
  mergeAdditionalReadings,
  mergeReadings,
  parseLabel,
  norm,
  similarToken,
} from '@/utils/labelParser';

// FrameOutput Context
interface FrameOutputContextType {
  frameOutput: CameraFrameOutput | null;
  scanningSV: ReturnType<typeof createSynchronizable>;
  isFinishingSV: ReturnType<typeof createSynchronizable>;
  scanText: ReturnType<typeof useTextRecognition>['scanText'];
  handleText: (text: string) => void;
  handleScanError: (error: unknown, context: string) => void;
  finishRef: React.MutableRefObject<() => void>;
  scanStartTimeoutRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  clearScanStartTimeout: () => void;
}

const FrameOutputContext = createContext<FrameOutputContextType | null>(null);

export function useFrameOutputContext() {
  const context = useContext(FrameOutputContext);
  if (!context) {
    throw new Error('useFrameOutputContext must be used within FrameOutputProvider');
  }
  return context;
}

// 전역 핸들러 저장용 (worklet에서 접근 가능하게)
let globalHandlers: {
  scanningSV: ReturnType<typeof createSynchronizable>;
  isFinishingSV: ReturnType<typeof createSynchronizable>;
  scanText: ReturnType<typeof useTextRecognition>['scanText'];
  handleText: (text: string) => void;
  handleScanError: (error: unknown, context: string) => void;
} | null = null;

// 전역 핸들러 설정 함수 (useScanController에서 호출)
export function setGlobalHandlers(handlers: {
  scanningSV: ReturnType<typeof createSynchronizable>;
  isFinishingSV: ReturnType<typeof createSynchronizable>;
  scanText: ReturnType<typeof useTextRecognition>['scanText'];
  handleText: (text: string) => void;
  handleScanError: (error: unknown, context: string) => void;
}) {
  globalHandlers = handlers;
}

export function FrameOutputProvider({ children }: { children: React.ReactNode }) {
  const { scanText } = useTextRecognition({
    language: 'korean',
    frameSkipThreshold: 8,
  });
  const scanningSV = useRef(createSynchronizable(false)).current;
  const isFinishingSV = useRef(createSynchronizable(false)).current;
  const actions = useAppActions();

  const finishRef = useRef<() => void>(() => {});
  const scanStartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    isScanning,
    progress,
    result,
    reviewedUncertain,
  } = useAppStore(
    useShallow(state => ({
      isScanning: state.isScanning,
      progress: state.progress,
      result: state.result,
      reviewedUncertain: state.reviewedUncertain,
    })),
  );

  const handleScanError = useCallback((error: unknown, context: string) => {
    console.error(`[Scan Error] ${context}:`, error);
    actions.resetScan();
  }, [actions]);

  const handleText = useCallback(
    (text: string) => {
      try {
        if (!scanningSV.getBlocking()) return;

        const parsed = parseLabel(text);
        if (parsed.ingredients.length < 2) return;

        const { distinct, samples } = actions.addReading(text, parsed);
        actions.setProgress(samples);

        console.log('[Scan] handleText:', {
          distinct,
          samples,
          MIN_DISTINCT,
          MIN_SAMPLES,
          MAX_SAMPLES,
          shouldFinish:
            (distinct >= MIN_DISTINCT && samples >= MIN_SAMPLES) ||
            samples >= MAX_SAMPLES,
        });

        if (
          (distinct >= MIN_DISTINCT && samples >= MIN_SAMPLES) ||
          samples >= MAX_SAMPLES
        ) {
          console.log('[Scan] Finish condition met, calling finish');
          finishRef.current();
        }
      } catch (error) {
        handleScanError(error, 'handleText');
      }
    },
    [actions, scanningSV, handleScanError],
  );

  // 전역 핸들러 저장 (worklet에서 사용)
  globalHandlers = {
    scanningSV,
    isFinishingSV,
    scanText,
    handleText,
    handleScanError,
  };

  // [핵심] frameOutput 앱 전체에서 1회만 생성
  const frameOutput = useFrameOutput({
    pixelFormat: 'rgb',
    dropFramesWhileBusy: true,
    onFrame: (frame) => {
      'worklet';

      try {
        // 전역 핸들러 사용
        const handlers = globalHandlers;
        if (!handlers) return;

        const isBlocking = handlers.scanningSV.getBlocking();
        const isFinishing = handlers.isFinishingSV.getBlocking();

        if (isBlocking && !isFinishing) {
          const output = handlers.scanText(frame);

          if (output.resultText) {
            scheduleOnRN(handlers.handleText, output.resultText);
          }
        }
      } catch (error) {
        console.error('[Scan Error] frameOutput:', error);
      } finally {
        frame.dispose();
      }
    },
  });

  // frameOutput을 전역 스토어에 저장 (최초 1회)
  const setStoreFrameOutput = useAppStore(state => state.setCameraFrameOutput);
  useEffect(() => {
    if (frameOutput) {
      const existing = useAppStore.getState().cameraFrameOutput;
      if (!existing) {
        setStoreFrameOutput(frameOutput);
        console.log('[FrameOutputProvider] frameOutput created and stored globally');
      }
    }
  }, [frameOutput, setStoreFrameOutput]);

  const clearScanStartTimeout = useCallback(() => {
    if (scanStartTimeoutRef.current !== null) {
      clearTimeout(scanStartTimeoutRef.current);
      scanStartTimeoutRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearScanStartTimeout();
      scanningSV.setBlocking(false);
      isFinishingSV.setBlocking(false);
    },
    [clearScanStartTimeout, scanningSV],
  );

  const value: FrameOutputContextType = {
    frameOutput,
    scanningSV,
    isFinishingSV,
    scanText,
    handleText,
    handleScanError,
    finishRef,
    scanStartTimeoutRef,
    clearScanStartTimeout,
  };

  return (
    <FrameOutputContext.Provider value={value}>
      {children}
    </FrameOutputContext.Provider>
  );
}