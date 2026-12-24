import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import {
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
  type Frame,
} from 'react-native-vision-camera';
import { useTextRecognition } from 'react-native-vision-camera-ocr-plus';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';
import { useShallow } from 'zustand/react/shallow';

import { isAIEnabled, getAIConfig } from '@/config/ai';
import { MAX_SAMPLES, MIN_DISTINCT, MIN_SAMPLES } from '@/constants';
import { useAppActions, useAppStore } from '@/store/index';
import { historyStore } from '@/store/historyStore';
import { extractIngredientSection } from '@/utils/ingredientSection';
import type { ParsedLabel } from '@/utils/labelParser';
import {
  mergeAdditionalReadings,
  mergeReadings,
  parseLabel,
  norm,
  similarToken,
} from '@/utils/labelParser';
import {
  refineFromText,
  type ScanResult as APIScanResult,
} from '@/services/api/scan.service';

export function useScanController() {
  const device = useCameraDevice('back');
  const { hasPermission, canRequestPermission, requestPermission } =
    useCameraPermission();
  const { scanText } = useTextRecognition({
    language: 'korean',
    frameSkipThreshold: 8,
  });
  const scanningSV = useMemo(() => createSynchronizable(false), []);
  const isFinishingSV = useMemo(() => createSynchronizable(false), []);
  const actions = useAppActions();

  const finishRef = useRef<() => void>(() => {});
  const scanStartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const {
    isScanning,
    progress,
    result,
    aiStatus,
    showProductNameModal,
    reviewedUncertain,
    showConfirmModal,
  } = useAppStore(
    useShallow(state => ({
      isScanning: state.isScanning,
      progress: state.progress,
      result: state.result,
      aiStatus: state.aiStatus,
      showProductNameModal: state.showProductNameModal,
      reviewedUncertain: state.reviewedUncertain,
      showConfirmModal: state.showConfirmModal,
    })),
  );

  // Sync camera state to store
  useEffect(() => {
    actions.setCameraHasPermission(hasPermission);
  }, [hasPermission, actions]);

  useEffect(() => {
    actions.setCameraDevice(device);
  }, [device, actions]);

  // handleScanError must be defined before handleText since handleText uses it
  const handleScanError = useCallback(
    (error: unknown, context: string) => {
      console.error(`[Scan Error] ${context}:`, error);
      // Reset scan state to initial state
      actions.resetScan();
      // Navigation is handled by the component using useNavigation
    },
    [actions],
  );

  // handleText must be defined before useFrameOutput since onFrame uses it
  const handleText = useCallback(
    (text: string) => {
      try {
        if (!scanningSV.getBlocking()) return;

        const parsed = parseLabel(text);
        if (parsed.ingredients.length < 2) return;

        const { distinct, samples } = actions.addReading(text, parsed);
        actions.setProgress(samples);

        // Debug logging to diagnose early termination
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

  // Memoize onFrame callback to prevent frameOutput from changing on every render
  // scanningSV is intentionally omitted from deps to avoid Reanimated warning:
  // "Tried to modify key `current` of an object which has been already passed to a worklet"
  // scanningSV is stable (created once with useMemo) and only read (getBlocking) in the worklet.
  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';

      try {
        const isBlocking = scanningSV.getBlocking();
        const isFinishing = isFinishingSV.getBlocking();

        if (isBlocking && !isFinishing) {
          const output = scanText(frame);

          if (output.resultText) {
            scheduleOnRN(handleText, output.resultText);
          }
        }
      } catch (error) {
        console.error('[Scan Error] frameOutput:', error);
      } finally {
        frame.dispose();
      }
    },
    [scanningSV, isFinishingSV, scanText, handleText],
  );

  const frameOutput = useFrameOutput({
    pixelFormat: 'rgb',
    dropFramesWhileBusy: true,
    onFrame,
  });

  useEffect(() => {
    actions.setCameraFrameOutput(frameOutput);
  }, [frameOutput, actions]);

  useEffect(() => {
    if (!hasPermission && canRequestPermission) {
      requestPermission().catch(error => {
        console.warn('카메라 권한 요청에 실패했습니다.', error);
      });
    }
  }, [canRequestPermission, hasPermission, requestPermission]);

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

  const refineResult = useCallback(
    (
      rawText: string,
      merged: ParsedLabel,
      existingResult: ParsedLabel | null,
      scanRevision: number,
    ) => {
      try {
        if (!isAIEnabled()) {
          actions.setAIStatus('fallback');
          return;
        }

        // === AI 검토 전 콘솔 출력 ===
        console.log('=== [AI 검토 전] ===');
        console.log('입력 OCR 텍스트 (앞 500자):', rawText.substring(0, 500));
        console.log('합쳐진 파싱 결과 (forAIRefinement):', {
          ingredients: merged.ingredients,
          uncertain: merged.uncertain,
          allergens: merged.allergens,
        });
        console.log(
          '기존 결과 (currentResult):',
          existingResult
            ? {
                ingredients: existingResult.ingredients,
                uncertain: existingResult.uncertain,
                allergens: existingResult.allergens,
              }
            : null,
        );
        console.log('scanRevision:', scanRevision);

        // Bypass cache on first scan or when there are many uncertain items
        const uncertainCount = (merged.uncertain ?? []).length;
        const shouldBypassCache = scanRevision === 1 || uncertainCount > 10;

        actions.setAIStatus('refining');
        actions.setAIErrorMessage('');

        // Timeout wrapper for backend API call
        const AI_TIMEOUT_MS = 120_000; // 2 minutes for backend (includes fallback models)
        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        let isCancelled = false;

        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            if (!isCancelled) {
              isCancelled = true;
              reject(new Error('AI refinement timed out'));
            }
          }, AI_TIMEOUT_MS);
        });

        console.log('[Scan] Starting backend AI refinement...');

        // Prepare request for backend
        const request = {
          rawOcrText: rawText,
          parsedIngredients: merged.ingredients,
          uncertainIngredients: merged.uncertain ?? [],
        };

        const apiPromise = refineFromText(request);

        Promise.race([apiPromise, timeoutPromise])
          .then((apiResult: APIScanResult) => {
            if (timeoutId) clearTimeout(timeoutId);
            if (isCancelled) return;

            // === AI 검토 후 콘솔 출력 ===
            console.log('=== [AI 검토 후 - 백엔드] ===');
            console.log('백엔드 정제 결과:', {
              ingredients: apiResult.ingredients,
              safetyClassification: apiResult.safetyClassification
                ? {
                    safe: apiResult.safetyClassification.safe.map(item => ({
                      ...item,
                      category: 'safe' as const,
                    })),
                    moderate: apiResult.safetyClassification.moderate.map(
                      item => ({
                        ...item,
                        category: 'moderate' as const,
                      }),
                    ),
                    avoid: apiResult.safetyClassification.avoid.map(item => ({
                      ...item,
                      category: 'avoid' as const,
                    })),
                    allergen: apiResult.safetyClassification.allergen.map(
                      item => ({
                        ...item,
                        category: 'allergen' as const,
                      }),
                    ),
                  }
                : undefined,
              productSafetyClassification:
                apiResult.productSafetyClassification,
            });
            console.log('변화된 항목 수:', {
              before: merged.ingredients.length,
              after: apiResult.ingredients.length,
              diff: apiResult.ingredients.length - merged.ingredients.length,
            });
            console.log(
              '제거된 항목:',
              merged.ingredients.filter(
                i => !apiResult.ingredients.some(r => r === i),
              ),
            );
            console.log(
              '추가된 항목:',
              apiResult.ingredients.filter(
                i => !merged.ingredients.some(m => m === i),
              ),
            );

            // Check if result has valid classifications
            const hasSafetyClassification =
              apiResult.safetyClassification &&
              (apiResult.safetyClassification.safe.length > 0 ||
                apiResult.safetyClassification.moderate.length > 0 ||
                apiResult.safetyClassification.avoid.length > 0 ||
                apiResult.safetyClassification.allergen.length > 0);
            const hasProductSafetyClassification =
              !!apiResult.productSafetyClassification;
            const hasValidIngredients = apiResult.ingredients.length > 0;

            // Convert backend response to ParsedLabel format
            const refined: ParsedLabel = {
              ingredients: apiResult.ingredients,
              uncertain: [], // Backend already refines everything, no uncertain items
              allergens: merged.allergens, // Keep allergens from rule-based parser
              score: apiResult.ingredients.length,
              safetyClassification: apiResult.safetyClassification
                ? {
                    safe: apiResult.safetyClassification.safe.map(item => ({
                      ...item,
                      category: 'safe' as const,
                    })),
                    moderate: apiResult.safetyClassification.moderate.map(
                      item => ({
                        ...item,
                        category: 'moderate' as const,
                      }),
                    ),
                    avoid: apiResult.safetyClassification.avoid.map(item => ({
                      ...item,
                      category: 'avoid' as const,
                    })),
                    allergen: apiResult.safetyClassification.allergen.map(
                      item => ({
                        ...item,
                        category: 'allergen' as const,
                      }),
                    ),
                  }
                : undefined,
              productSafetyClassification:
                apiResult.productSafetyClassification,
            };

            if (!hasSafetyClassification && !hasProductSafetyClassification) {
              if (hasValidIngredients) {
                // 안전도 분류는 없지만 유효한 재료가 있는 경우: 재료만 업데이트하고 fallback
                actions.setResult(refined);
                actions.setAIStatus('fallback');
              } else {
                // AI가 빈 결과를 반환한 경우: 원본 유지하고 fallback
                actions.setAIStatus('fallback');
              }
              return;
            }

            // Determine which uncertain items were confirmed by AI
            const allUncertain = [
              ...(merged.uncertain ?? []),
              ...(existingResult?.uncertain ?? []),
            ];
            const newlyConfirmed = allUncertain.filter(uncertainItem =>
              apiResult.ingredients.some(ing =>
                similarToken(norm(ing), norm(uncertainItem)),
              ),
            );

            // Update reviewedUncertain to include newly confirmed items
            actions.setReviewedUncertain((prev: string[]) => [
              ...new Set([...prev, ...newlyConfirmed]),
            ]);

            // Only update the result if scanRevision still matches
            if (actions.getScanRevision() === scanRevision) {
              actions.setResult(refined);

              // Auto-update saved analysis with AI-refined result if this is an additional scan on a saved item
              const {
                cameFromList: aiCameFromList,
                analysisId: aiAnalysisId,
                productName: aiProductName,
              } = useAppStore.getState();
              if (aiCameFromList && aiAnalysisId) {
                console.log(
                  '[Scan] Auto-updating saved analysis after AI refinement:',
                  aiAnalysisId,
                );
                historyStore
                  .updateSavedAnalysis(aiAnalysisId, {
                    productName: aiProductName,
                    result: refined,
                  })
                  .then(updated => {
                    if (updated) {
                      console.log(
                        '[Scan] Saved analysis auto-updated with AI result successfully',
                      );
                    } else {
                      console.warn('[Scan] AI auto-update failed');
                    }
                  });
              }
            }

            // Always update AI status to 'complete' so loading indicator stops
            actions.setAIStatus('complete');
            actions.setAIErrorMessage('');
          })
          .catch(error => {
            if (timeoutId) clearTimeout(timeoutId);
            console.warn('[App] Backend AI refinement failed:', error);
            console.log(
              '[App] AI refinement error details:',
              error instanceof Error ? error.stack : String(error),
            );
            const errorMessage =
              error instanceof Error ? error.message : String(error);
            // Always update AI status to 'error' so loading indicator stops
            actions.setAIStatus('error');
            actions.setAIErrorMessage(errorMessage);
          });
      } catch (error) {
        console.error('[Scan Error] refineResult (sync):', error);
        console.log(
          '[Scan Error] refineResult sync error stack:',
          error instanceof Error ? error.stack : String(error),
        );
        actions.setAIStatus('fallback');
      }
    },
    [actions],
  );

  const finish = useCallback(() => {
    try {
      console.log('[Scan] finish() called');
      isFinishingSV.setBlocking(true);
      clearScanStartTimeout();
      scanningSV.setBlocking(false);

      const sessionReadingEntries = actions.getSessionReadingEntries();
      if (sessionReadingEntries.length === 0) return;

      const readings = sessionReadingEntries.map(([, parsed]) => parsed);
      const currentResult = useAppStore.getState().result;
      const currentProductName = useAppStore.getState().productName;
      const cameFromList = useAppStore.getState().cameFromList;
      const currentAnalysisId = useAppStore.getState().analysisId;
      const scanRevision = actions.getScanRevision();

      // For initial display: only use confirmed items (appeared 2+ times) to avoid OCR noise
      const merged = mergeReadings(readings, { includeUnconfirmed: false });
      const displayResult = currentResult
        ? mergeAdditionalReadings(currentResult, merged, reviewedUncertain)
        : merged;

      // 추가 스캔 시 기존 데이터 콘솔 출력
      if (currentResult) {
        console.log('=== 추가 스캔: 기존 데이터 ===');
        console.log('제품명:', currentProductName);
        console.log('원재료:', currentResult.ingredients);
        console.log('알레르기:', currentResult.allergens);
        console.log('불확실 항목:', currentResult.uncertain ?? []);
        console.log('점수:', currentResult.score);
        console.log('cameFromList:', cameFromList);
        console.log('기존 analysisId:', currentAnalysisId);
      }
      // Use ALL historical readings (including previous scans) for AI context
      // so the AI sees the full OCR text matching the combined ingredients
      const allReadingEntries = actions.getReadingEntries();
      const ingredientSections = Array.from(
        new Set(
          allReadingEntries
            .map(
              ([rawText, parsed]: [
                string,
                import('@/utils/labelParser').ParsedLabel,
              ]) =>
                extractIngredientSection(rawText) ??
                parsed.ingredients.join(', '),
            )
            .filter(Boolean),
        ),
      );
      const combinedOcrText = `원재료명 및 함량\n${ingredientSections.join(
        '\n',
      )}\n알레르기`;

      console.log('=== 스캔 완료 ===');
      console.log('원재료:', displayResult.ingredients);
      console.log('알레르기:', displayResult.allergens);
      console.log('불확실 항목:', displayResult.uncertain ?? []);
      console.log('점수:', displayResult.score);
      console.log('개별 판독 수:', readings.length);
      readings.forEach((reading, index) => {
        console.log(`  판독 ${index + 1}:`, reading.ingredients);
      });

      // 분석 세션 ID 처리 (atomic update 전에 미리 생성)
      // - 초기 스캔인 경우 (!currentResult): 새로운 analysisId 생성
      // - 추가 스캔이고 cameFromList인 경우: 기존 analysisId 유지 (저장된 아이템 업데이트용)
      // - 추가 스캔이고 cameFromList가 아닌 경우: 새로운 analysisId 생성 (새로운 분석으로 저장)
      let newAnalysisId = currentAnalysisId;
      if (!currentResult) {
        newAnalysisId = `${Date.now()}-${Math.random()
          .toString(36)
          .substring(2, 9)}`;
      } else if (cameFromList && currentAnalysisId) {
        // cameFromList인 경우 기존 analysisId 유지 (startSession에서 이미 보존됨)
        newAnalysisId = currentAnalysisId;
      } else {
        // 추가 스캔이지만 리스트에서 온 게 아닌 경우 (새로운 제품 스캔 중 추가 스캔)
        newAnalysisId = `${Date.now()}-${Math.random()
          .toString(36)
          .substring(2, 9)}`;
        console.log(
          '[Scan] Created new analysisId for additional scan:',
          newAnalysisId,
        );
      }

      // Single atomic update: result + isScanning=false + aiStatus=refining
      // This ensures Result screen receives complete data when auto-navigating
      actions.setState(_state => ({
        result: displayResult,
        aiStatus: 'refining',
        aiErrorMessage: '',
        isScanning: false,
        analysisId: newAnalysisId,
      }));

      // Auto-update saved analysis if this is an additional scan on a saved item
      if (cameFromList && currentAnalysisId) {
        console.log(
          '[Scan] Auto-updating saved analysis after merge:',
          currentAnalysisId,
        );
        historyStore
          .updateSavedAnalysis(currentAnalysisId, {
            productName: currentProductName,
            result: displayResult,
          })
          .then(updated => {
            if (updated) {
              console.log('[Scan] Saved analysis auto-updated successfully');
            } else {
              console.warn('[Scan] Auto-update failed');
            }
          });
      }

      // NOTE: Product name modal is now shown in AnalysisResultView when AI analysis completes
      // (aiStatus becomes 'complete', 'fallback', or 'error')
      // This prevents the modal from appearing before AI refinement finishes.
      // Navigation to Result screen is handled by ScannerView via navigation.navigate('Result')

      // For AI refinement: combine previous confirmed ingredients + previous uncertain
      // with new scan data so AI reviews the complete picture
      // (previous confirmed + previous uncertain + new confirmed + new uncertain)
      const forAIRefinement = {
        ingredients: [
          ...(currentResult?.ingredients ?? []),
          ...merged.ingredients,
        ],
        uncertain: [
          ...(currentResult?.uncertain ?? []),
          ...(merged.uncertain ?? []),
        ],
        allergens: Array.from(
          new Set([...(currentResult?.allergens ?? []), ...merged.allergens]),
        ),
        score: 0,
        // Preserve existing AI classifications for AI context
        safetyClassification: currentResult?.safetyClassification,
        productSafetyClassification: currentResult?.productSafetyClassification,
      } as import('@/utils/labelParser').ParsedLabel;

      // Delay AI refinement to let camera session fully stop (prevents AVCaptureSession crashes on orientation change)
      setTimeout(() => {
        refineResult(
          combinedOcrText,
          forAIRefinement,
          currentResult,
          scanRevision,
        );
      }, 300);
    } catch (error) {
      handleScanError(error, 'finish');
    }
  }, [
    actions,
    clearScanStartTimeout,
    refineResult,
    scanningSV,
    reviewedUncertain,
    handleScanError,
  ]);

  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  const handleRequestPermission = useCallback(async () => {
    try {
      const granted = await requestPermission();
      if (!granted) Alert.alert('권한이 부여되지 않았습니다.');
    } catch (error) {
      Alert.alert(`오류: ${String(error)}`);
    }
  }, [requestPermission]);

  const handlePressMain = useCallback(() => {
    try {
      const action = actions.onPressMain();
      if (action === 'finish') {
        finish();
        return;
      }

      // Starting a new scan session (additional scan or initial scan).
      // Add a small delay to let the native camera session settle after
      // the previous session's teardown, preventing AVCaptureSession crashes.
      clearScanStartTimeout();
      isFinishingSV.setBlocking(false);
      scanStartTimeoutRef.current = setTimeout(() => {
        scanStartTimeoutRef.current = null;
        if (!useAppStore.getState().isScanning) return;
        scanningSV.setBlocking(true);
      }, 300);
    } catch (error) {
      handleScanError(error, 'handlePressMain');
    }
  }, [actions, finish, scanningSV, clearScanStartTimeout, handleScanError]);

  const handlePressReset = useCallback(() => {
    clearScanStartTimeout();
    isFinishingSV.setBlocking(false);
    scanningSV.setBlocking(false);
    actions.resetScan();
  }, [actions, clearScanStartTimeout, scanningSV]);

  const handlePressRescan = useCallback(() => {
    try {
      actions.onPressRescan();
      clearScanStartTimeout();
      scanStartTimeoutRef.current = setTimeout(() => {
        scanStartTimeoutRef.current = null;
        if (!useAppStore.getState().isScanning) return;
        isFinishingSV.setBlocking(false);
        scanningSV.setBlocking(true);
      }, 300);
    } catch (error) {
      handleScanError(error, 'handlePressRescan');
    }
  }, [actions, clearScanStartTimeout, scanningSV, handleScanError]);

  // Auto-start scanning when navigating from AnalysisResultView with isScanning=true
  // This starts the OCR blocking without calling onPressMain (which would call finish() when isScanning=true)
  const startScanning = useCallback(() => {
    try {
      clearScanStartTimeout();
      isFinishingSV.setBlocking(false);
      scanStartTimeoutRef.current = setTimeout(() => {
        scanStartTimeoutRef.current = null;
        if (!useAppStore.getState().isScanning) return;
        scanningSV.setBlocking(true);
      }, 300);
    } catch (error) {
      handleScanError(error, 'startScanning');
    }
  }, [clearScanStartTimeout, scanningSV, handleScanError]);

  const handlePressDownload = useCallback(() => {
    try {
      actions.onPressSave();
    } catch (error) {
      handleScanError(error, 'handlePressDownload');
    }
  }, [actions, handleScanError]);

  const handleConfirmProductName = useCallback(() => {
    actions.onConfirmProductName();
  }, [actions]);

  const handleCancelProductName = useCallback(() => {
    actions.onCancelProductName();
  }, [actions]);

  return {
    state: {
      isScanning,
      progress,
      result,
      aiStatus,
      showProductNameModal,
      showConfirmModal,
    },
    handlers: {
      onRequestPermission: handleRequestPermission,
      onPressMain: handlePressMain,
      onPressReset: handlePressReset,
      onPressRescan: handlePressRescan,
      onPressSave: handlePressDownload,
      onConfirmProductName: handleConfirmProductName,
      onCancelProductName: handleCancelProductName,
      onConfirmSaveAndExit: actions.onConfirmSaveAndExit,
      onCancelSaveConfirm: actions.onCancelSaveConfirm,
      onChangeProductName: actions.setProductNameInput,
      startScanning,
    },
  };
}
