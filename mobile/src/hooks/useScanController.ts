import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import {
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { useShallow } from 'zustand/react/shallow';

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
import { useFrameOutputContext, setGlobalHandlers } from '@/components/FrameOutputProvider';

export function useScanController() {
  const device = useCameraDevice('back');
  const { hasPermission, canRequestPermission, requestPermission } =
    useCameraPermission();
  const actions = useAppActions();

  // [FIX] FrameOutputContext에서 공유 상태 사용
  const {
    frameOutput,
    scanningSV,
    isFinishingSV,
    scanText,
    handleScanError: _contextHandleScanError,
    finishRef,
    scanStartTimeoutRef,
    clearScanStartTimeout,
  } = useFrameOutputContext();

  // 로컬 finishRef 사용 (Context의 finishRef는 공유용이므로 로컬로 관리)
  const localFinishRef = useRef<() => void>(() => {});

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

  // handleScanError (로컬에서 사용)
  const handleScanError = useCallback(
    (error: unknown, context: string) => {
      console.error(`[Scan Error] ${context}:`, error);
      actions.resetScan();
    },
    [actions],
  );

  // handleText (로컬에서 정의, 전역 핸들러에 등록)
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
          localFinishRef.current();
        }
      } catch (error) {
        handleScanError(error, 'handleText');
      }
    },
    [actions, scanningSV, handleScanError],
  );

  // 전역 핸들러 등록 (FrameOutputProvider의 worklet에서 사용)
  useEffect(() => {
    setGlobalHandlers({
      scanningSV,
      isFinishingSV,
      scanText,
      handleText,
      handleScanError,
    });
  }, [scanningSV, isFinishingSV, scanText, handleText, handleScanError]);

  // refineResult 콜백 정의 (finish에서 호출되므로 먼저 정의)
  const refineResult = useCallback(
    (
      rawText: string,
      merged: ParsedLabel,
      existingResult: ParsedLabel | null,
      scanRevision: number,
    ) => {
      try {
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

        actions.setAIStatus('refining');
        actions.setAIErrorMessage('');

        const AI_TIMEOUT_MS = 120_000;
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

            const hasSafetyClassification =
              apiResult.safetyClassification &&
              (apiResult.safetyClassification.safe.length > 0 ||
                apiResult.safetyClassification.moderate.length > 0 ||
                apiResult.safetyClassification.avoid.length > 0 ||
                apiResult.safetyClassification.allergen.length > 0);
            const hasProductSafetyClassification =
              !!apiResult.productSafetyClassification;
            const hasValidIngredients = apiResult.ingredients.length > 0;

            const refined: ParsedLabel = {
              ingredients: apiResult.ingredients,
              uncertain: [],
              allergens: merged.allergens,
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
                actions.setResult(refined);
                actions.setAIStatus('fallback');
              } else {
                actions.setAIStatus('fallback');
              }
              return;
            }

            const allUncertain = [
              ...(merged.uncertain ?? []),
              ...(existingResult?.uncertain ?? []),
            ];
            const newlyConfirmed = allUncertain.filter(uncertainItem =>
              apiResult.ingredients.some(ing =>
                similarToken(norm(ing), norm(uncertainItem)),
              ),
            );

            actions.setReviewedUncertain((prev: string[]) => [
              ...new Set([...prev, ...newlyConfirmed]),
            ]);

            if (actions.getScanRevision() === scanRevision) {
              actions.setResult(refined);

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

  // finish 콜백 정의 (useEffect에서 사용하려면 먼저 정의해야 함)
  const finish = useCallback(() => {
    try {
      console.log('[Scan] finish() called');
      isFinishingSV.setBlocking(true);
      clearScanStartTimeout();
      scanningSV.setBlocking(false);

      const sessionReadingEntries = actions.getSessionReadingEntries();
      if (sessionReadingEntries.length === 0) {
        // 판독 데이터가 없으면 스캔 초기화 상태로 리셋
        console.log('[Scan] No readings captured, resetting scan');
        actions.resetScan();
        return;
      }

      const readings = sessionReadingEntries.map(([, parsed]) => parsed);
      const currentResult = useAppStore.getState().result;
      const currentProductName = useAppStore.getState().productName;
      const cameFromList = useAppStore.getState().cameFromList;
      const currentAnalysisId = useAppStore.getState().analysisId;
      const scanRevision = actions.getScanRevision();

      const merged = mergeReadings(readings, { includeUnconfirmed: false });
      const displayResult = currentResult
        ? mergeAdditionalReadings(currentResult, merged, reviewedUncertain)
        : merged;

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

      let newAnalysisId = currentAnalysisId;
      if (!currentResult) {
        newAnalysisId = `${Date.now()}-${Math.random()
          .toString(36)
          .substring(2, 9)}`;
      } else if (cameFromList && currentAnalysisId) {
        newAnalysisId = currentAnalysisId;
      } else {
        newAnalysisId = `${Date.now()}-${Math.random()
          .toString(36)
          .substring(2, 9)}`;
        console.log(
          '[Scan] Created new analysisId for additional scan:',
          newAnalysisId,
        );
      }

      actions.setState(_state => ({
        result: displayResult,
        aiStatus: 'refining',
        aiErrorMessage: '',
        isScanning: false,
        analysisId: newAnalysisId,
      }));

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
        safetyClassification: currentResult?.safetyClassification,
        productSafetyClassification: currentResult?.productSafetyClassification,
      } as import('@/utils/labelParser').ParsedLabel;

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
    isFinishingSV,
  ]);

  // 로컬 finishRef와 Context의 finishRef 동기화
  useEffect(() => {
    localFinishRef.current = finish;
    if (finishRef) {
      finishRef.current = finish;
    }
  }, [finish, finishRef]);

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
  }, [actions, finish, scanningSV, clearScanStartTimeout, handleScanError, isFinishingSV, scanStartTimeoutRef]);

  const handlePressReset = useCallback(() => {
    clearScanStartTimeout();
    isFinishingSV.setBlocking(false);
    scanningSV.setBlocking(false);
    actions.resetScan();
  }, [actions, clearScanStartTimeout, scanningSV, isFinishingSV]);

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
  }, [actions, clearScanStartTimeout, scanningSV, handleScanError, isFinishingSV, scanStartTimeoutRef]);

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
  }, [clearScanStartTimeout, scanningSV, handleScanError, isFinishingSV, scanStartTimeoutRef]);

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
    frameOutput,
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