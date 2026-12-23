import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { ParsedLabel } from '@/utils/labelParser';
import { MAX_READINGS } from '@/constants';
import type { AnalysisItem } from './historyStore';

// ============================================
// Re-export all individual stores (store hooks & action hooks only)
// ============================================
export { useScanStore, useScanActions } from './scanStore';
export { useAIStore, useAIActions } from './aiStore';
export { useUIStore, useUIActions } from './uiStore';
export { useCameraStore, useCameraActions } from './cameraStore';
export {
  historyStore,
  useHistoryStore,
  useHistoryActions,
  type AnalysisItem,
} from './historyStore';
export { useImageUploadStore, useImageUploadActions } from './imageUploadStore';
export { useSplashStore, useSplashActions } from './splashStore';

// ============================================
// Combined App Store (Backward Compatibility)
// ============================================
// This provides the same interface as the old monolithic store
// Components can continue to use `useAppStore` and `useAppActions`

type AIStatus = 'idle' | 'refining' | 'complete' | 'fallback' | 'error';

interface AppState {
  // State (from all stores)
  showSplash: boolean;
  isScanning: boolean;
  progress: number;
  result: ParsedLabel | null;
  aiStatus: AIStatus;
  showProductNameModal: boolean;
  productNameInput: string;
  productName: string;
  analysisId: string;
  reviewedUncertain: string[];
  aiErrorMessage: string;
  showConfirmModal: boolean;
  cameFromList: boolean;
  isProcessingImage: boolean;

  // Camera state
  cameraHasPermission: boolean;
  cameraDevice: CameraDevice | undefined;
  cameraFrameOutput: CameraFrameOutput | null;

  // Internal refs (not persisted)
  _readings: Map<string, ParsedLabel>;
  _scanRevision: number;
  _sessionKeys: Set<string>;
  _samples: number;
  // Auto-save flag for additional scans on saved items
  _pendingAutoSave: boolean;
  _autoSaveAnalysisId: string | null;
  // Origin fallback screen for additional scan (to return to correct tab's Result after scan)
  _additionalScanOriginFallback: 'Scanner' | 'List' | 'History' | null;

  // Simple actions
  setShowSplash: (show: boolean) => void;
  setIsScanning: (scanning: boolean) => void;
  setProgress: (progress: number) => void;
  setResult: (
    result:
      | ParsedLabel
      | null
      | ((prev: ParsedLabel | null) => ParsedLabel | null),
  ) => void;
  setAIStatus: (status: AIStatus) => void;
  setAIErrorMessage: (message: string) => void;
  setShowProductNameModal: (show: boolean) => void;
  setProductNameInput: (input: string) => void;
  setProductName: (name: string) => void;
  setAnalysisId: (id: string) => void;
  setReviewedUncertain: (
    items: string[] | ((prev: string[]) => string[]),
  ) => void;
  clearAICache: () => Promise<void>;
  // Camera setters
  setCameraHasPermission: (hasPermission: boolean) => void;
  setCameraDevice: (device: CameraDevice | undefined) => void;
  setCameraFrameOutput: (frameOutput: CameraFrameOutput | null) => void;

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

  // Duplicate check
  checkDuplicateProductName: (
    name: string,
  ) => Promise<{ isDuplicate: boolean; source: 'recent' | 'saved' | 'both' }>;
  // Check if current result is already saved
  checkIfAlreadySaved: () => Promise<boolean>;
  // Check if current analysis ID is already saved (for back button modal prevention)
  checkIfAlreadySavedById: (analysisId: string) => Promise<boolean>;

  // UI actions
  onPressMain: () => 'start' | 'finish';
  onPressRescan: () => void;
  onPressSave: () => void;
  onConfirmProductName: () => void;
  onCancelProductName: () => void;
  onConfirmSaveAndExit: () => void;
  onCancelSaveConfirm: () => void;
  onDismissAIError: () => void;
  onRequestPermission: () => void;
  onPressReset: () => void;
  executeSaveFromNavigator: () => Promise<void>;

  // Simple setters for new state
  setShowConfirmModal: (show: boolean) => void;
  setIsProcessingImage: (processing: boolean) => void;
  setCameFromList: (value: boolean) => void;
  setAdditionalScanOriginFallback: (
    value: 'Scanner' | 'List' | 'History' | null,
  ) => void;
  // Atomic multi-field update
  setState: (
    partial: Partial<AppState> | ((state: AppState) => Partial<AppState>),
  ) => void;

  // 이미지 업로드 처리
  processUploadedImage: (imageUri: string) => Promise<void>;

  // 히스토리/저장목록에서 아이템 클릭 시 분석 결과 로드 후 결과 페이지로 이동
  loadAnalysisItem: (item: AnalysisItem) => void;
}

// Create a combined store that syncs all individual stores
// We use a single store for backward compatibility but it delegates to individual stores internally
import { clearAICache } from '@/utils/aiIngredientParser';
import { Platform, Alert } from 'react-native';
import type {
  CameraDevice,
  CameraFrameOutput,
} from 'react-native-vision-camera';
import { createTextRecognitionPlugin } from 'react-native-vision-camera-ocr-plus/src/scanText';
import { parseLabel, refineWithAI } from '@/utils/labelParser';
import { extractIngredientSection } from '@/utils/ingredientSection';
import { isAIEnabled } from '@/config/ai';
import { historyStore } from './historyStore';

// We'll create a facade store that reads from individual stores
// For now, let's create a proper combined store that maintains the exact same behavior

// Since we need backward compatibility and the old store had complex cross-store actions,
// we'll create a new combined store that replicates the exact same behavior

export const useAppStore = create<AppState>()((set, get) => ({
  // Initial state (merged from all stores)
  showSplash: true,
  isScanning: false,
  progress: 0,
  result: null,
  aiStatus: 'idle',
  aiErrorMessage: '',
  showProductNameModal: false,
  productNameInput: '',
  productName: '',
  analysisId: '',
  reviewedUncertain: [],
  showConfirmModal: false,
  cameFromList: false,
  isProcessingImage: false,

  // Camera state
  cameraHasPermission: false,
  cameraDevice: undefined,
  cameraFrameOutput: null,

  // Internal refs (not persisted)
  _readings: new Map(),
  _scanRevision: 0,
  _sessionKeys: new Set(),
  _samples: 0,
  _pendingAutoSave: false,
  _autoSaveAnalysisId: null,
  _additionalScanOriginFallback: null,

  // Simple setters
  setShowSplash: show => set({ showSplash: show }),
  setIsScanning: scanning => set({ isScanning: scanning }),
  setProgress: progress => set({ progress }),
  // Atomic multi-field update (for race condition prevention)
  setState: (partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)) => set(partial),
  setResult: result =>
    set(state => {
      const nextResult =
        typeof result === 'function' ? result(state.result) : result;
      if (nextResult !== state.result) {
        console.log('[Scan] result updated:', nextResult);
      }
      return { result: nextResult };
    }),
  setAIStatus: status => set({ aiStatus: status }),
  setAIErrorMessage: (message: string) => set({ aiErrorMessage: message }),
  setShowProductNameModal: show => set({ showProductNameModal: show }),
  setProductNameInput: input => set({ productNameInput: input }),
  setProductName: (name: string) => set({ productName: name }),
  setAnalysisId: (id: string) => set({ analysisId: id }),
  setReviewedUncertain: items =>
      set(state => ({
        reviewedUncertain:
          typeof items === 'function' ? items(state.reviewedUncertain) : items,
      })),
  setShowConfirmModal: (show: boolean) => set({ showConfirmModal: show }),
  setIsProcessingImage: (processing: boolean) =>
    set({ isProcessingImage: processing }),
  setCameFromList: (value: boolean) => set({ cameFromList: value }),
  setAdditionalScanOriginFallback: (
    value: 'Scanner' | 'List' | 'History' | null,
  ) => set({ _additionalScanOriginFallback: value }),
  // Camera setters
  setCameraHasPermission: (hasPermission: boolean) =>
    set({ cameraHasPermission: hasPermission }),
  setCameraDevice: (device: CameraDevice | undefined) =>
    set({ cameraDevice: device }),
  setCameraFrameOutput: (frameOutput: CameraFrameOutput | null) =>
    set({ cameraFrameOutput: frameOutput }),
  clearAICache: async () => {
    await clearAICache();
    console.log('[Store] AI cache cleared');
  },

  // Session management
  startSession: () => {
    console.log('[Scan] startSession called');
    set(state => {
      // Preserve analysisId if we came from list (additional scan on saved/history item)
      const shouldPreserveAnalysisId = state.cameFromList;
      return {
        isScanning: true,
        _scanRevision: state._scanRevision + 1,
        aiStatus: 'idle',
        _sessionKeys: new Set(),
        _samples: 0,
        progress: 0,
        analysisId: shouldPreserveAnalysisId ? state.analysisId : '',
      };
    });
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
        aiStatus: 'idle',
        aiErrorMessage: '',
        showProductNameModal: false,
        productNameInput: '',
        productName: '',
        analysisId: '',
        reviewedUncertain: [],
        cameFromList: false,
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

  // 중복 제품명 확인 (recentAnalyses, savedAnalyses 모두 확인)
  checkDuplicateProductName: async (name: string) => {
    return historyStore.checkDuplicateProductName(name);
  },

  // 현재 분석 결과가 이미 저장되어 있는지 확인 (analysisId로 확인 - 제품명 중복과 무관하게 구분)
  checkIfAlreadySaved: async () => {
    const { analysisId } = get();
    if (!analysisId) {
      return false;
    }
    return historyStore.checkIfAlreadySaved(analysisId);
  },

  // 현재 분석 ID가 저장목록에 있는지 확인 (뒤로가기 시 저장 모달 방지용)
  checkIfAlreadySavedById: async (analysisId: string) => {
    return historyStore.checkIfAlreadySavedById(analysisId);
  },

  // UI actions - scan side effects are handled by useScanController.
  onPressMain: () => {
    const { isScanning } = get();

    if (isScanning) return 'finish';

    // ScannerView의 "추가 스캔": 기존 결과를 유지하고 새 판독 세션을 시작한다.
    get().startSession();
    return 'start';
  },

  onPressRescan: () => {
    // AnalysisResultView에서 "원재료 추가 스캔": 새로운 제품 스캔을 위해 기존 결과 초기화 후 홈으로 이동
    // Navigation은 React Navigation이 처리하므로 상태만 리셋
    get().resetScan();
  },

  onPressSave: () => {
    // TODO: Implement download/share functionality
    const { result, productName } = get();
    console.log('[Download] Result:', { result, productName });
    // This could be implemented with react-native-share or similar
  },

  onConfirmProductName: () => {
    const {
      result,
      productNameInput,
      aiStatus,
      analysisId: currentAnalysisId,
    } = get();
    if (!result) return;

    const trimmedName = productNameInput.trim();
    if (trimmedName) {
      // 기존 analysisId가 있으면 재사용 (스캔 시 생성된 ID 유지), 없으면 새로 생성
      const analysisId =
        currentAnalysisId ||
        `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      set({ productName: trimmedName, analysisId });

      // 제품명이 입력되면 최근 분석 히스토리(recentAnalyses)에 저장
      const recentItem = {
        analysisId,
        productName: trimmedName,
        result: result,
        savedAt: new Date().toISOString(),
      };
      // Fire-and-forget async save to recentAnalyses
      (async () => {
        try {
          await historyStore.saveToRecentAnalyses(recentItem);
        } catch (error) {
          console.error('[Store] Failed to save to recentAnalyses:', error);
        }
      })();
    }
    set({ showProductNameModal: false, productNameInput: '' });

    // 제품명 입력 완료 시 AI 정제가 진행 중이었다면 완료 상태로 변경하여 로딩 해제
    // (사용자가 모달을 닫은 시점에는 이미 스캔이 완료된 상태이므로)
    if (aiStatus === 'refining') {
      set({ aiStatus: 'complete' });
    }
  },

  onCancelProductName: () => {
    const { aiStatus } = get();
    set({
      showProductNameModal: false,
      productNameInput: '',
    });
    // 취소 시에도 AI 정제가 진행 중이었다면 완료 상태로 변경하여 로딩 해제
    if (aiStatus === 'refining') {
      set({ aiStatus: 'complete' });
    }
  },

  // 저장 확인 모달 액션
  onConfirmSaveAndExit: () => {
    const { onPressSave } = get();
    onPressSave();
    set({ showConfirmModal: false });
    // Navigation은 React Navigation의 headerLeft에서 처리
  },

  onCancelSaveConfirm: () => {
    set({ showConfirmModal: false });
    // Navigation은 React Navigation의 headerLeft에서 처리
  },

  // 저장 확인 모달 액션 (내비게이터에서 호출 - 저장 후 자동으로 뒤로가기 처리됨)
  executeSaveFromNavigator: async () => {
    const {
      result: currentResult,
      productName: currentProductName,
      analysisId: currentAnalysisId,
      cameFromList,
    } = get();
    if (!currentResult) return;

    const itemData = {
      analysisId: currentAnalysisId,
      productName: currentProductName,
      result: currentResult,
      savedAt: new Date().toISOString(),
    };

    try {
      // cameFromList이고 analysisId가 있는 경우: 기존 저장 항목 업데이트
      // 그렇지 않은 경우: 새로운 항목으로 저장
      if (cameFromList && currentAnalysisId) {
        console.log(
          '[Store] executeSaveFromNavigator updating existing saved analysis:',
          currentAnalysisId,
        );
        const updated = await historyStore.updateSavedAnalysis(
          currentAnalysisId,
          {
            productName: currentProductName,
            result: currentResult,
          },
        );
        if (!updated) {
          console.warn('[Store] Update failed, falling back to new save');
          await historyStore.saveToSavedAnalyses(itemData);
        }
      } else {
        // 새로운 저장
        console.log('[Store] executeSaveFromNavigator saving as new analysis');
        await historyStore.saveToSavedAnalyses(itemData);
      }
      console.log('[Store] executeSaveFromNavigator saved:', itemData);
    } catch (error) {
      console.error('[Store] executeSaveFromNavigator failed:', error);
    }
  },

  onDismissAIError: () => {
    set({ aiStatus: 'fallback', aiErrorMessage: '' });
  },

  onRequestPermission: () => {
    // Actual permission handling is done by useScanController hook
    // This is a placeholder for the store interface
  },

  onPressReset: () => {
    // Delegate to resetScan
    get().resetScan();
  },

  // 이미지 업로드 처리
  processUploadedImage: async (imageUri: string) => {
    const {
      setIsProcessingImage,
      setAIStatus,
      setAIErrorMessage,
      setIsScanning,
      setProgress,
      setResult,
      getScanRevision,
      setAnalysisId,
    } = get();

    try {
      setIsProcessingImage(true);
      setIsScanning(true);
      setProgress(1);

      console.log('[Image Upload] Starting OCR for:', imageUri);

      // createTextRecognitionPlugin을 사용하여 한국어 OCR 설정
      const { recognizer } = createTextRecognitionPlugin({
        language: 'korean',
      });

      // Recognizer를 한국어로 설정
      recognizer.configure({
        language: 'korean',
        scanRegion: undefined,
        frameSkipThreshold: 10,
        useLightweightMode: false,
      });

      // URI 정규화 (PhotoRecognizer와 동일하게 처리 - iOS는 file:// 제거, Android는 file:// 보장)
      let processUri = imageUri;
      if (Platform.OS === 'ios') {
        processUri = imageUri.replace('file://', '');
      } else {
        const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(processUri);
        if (!hasScheme) {
          processUri = `file://${processUri}`;
        }
      }

      // 정적 이미지 OCR 수행
      const ocrResult = await recognizer.recognizePhoto(processUri, 'portrait');

      const recognizedText = ocrResult.resultText;
      console.log('[Image Upload] OCR Result:', recognizedText);

      if (!recognizedText || recognizedText.trim().length === 0) {
        throw new Error(
          '이미지에서 텍스트를 인식할 수 없습니다. 더 선명한 사진을 올려주세요.',
        );
      }

      // OCR 결과 파싱 (기존 라벨 파서 재사용)
      const parsed = parseLabel(recognizedText);

      if (parsed.ingredients.length < 2) {
        throw new Error(
          '원재료 정보를 충분히 인식하지 못했습니다. 원재료 부분이 잘 보이도록 다시 촬영해 주세요.',
        );
      }

      // 결과 저장
      setResult(parsed);

      // 분석 세션 ID 생성 (타임스탬프 + 랜덤 문자열)
      const analysisId = `${Date.now()}-${Math.random()
        .toString(36)
        .substring(2, 9)}`;
      setAnalysisId(analysisId);

      // AI 정제 실행 (일반 스캔과 동일한 플로우)
      const scanRevision = getScanRevision();

      if (isAIEnabled()) {
        // AI 정제 시작
        setAIStatus('refining');
        setAIErrorMessage('');

        // OCR 텍스트에서 원재료 섹션 추출 (AI 컨텍스트용)
        const ingredientSection =
          extractIngredientSection(recognizedText) ??
          parsed.ingredients.join(', ');
        const combinedOcrText = `원재료명 및 함량\n${ingredientSection}\n알레르기`;

        try {
          const refined = await refineWithAI(
            combinedOcrText,
            parsed,
            scanRevision,
          );

          // AI 정제가 실제로 의미 있는 결과를 냈는지 확인
          // - safetyClassification 또는 productSafetyClassification이 추가되었으면 성공
          // - ingredients가 비어있으면 실패
          const hasSafetyClassification =
            refined.safetyClassification &&
            (refined.safetyClassification.safe.length > 0 ||
              refined.safetyClassification.moderate.length > 0 ||
              refined.safetyClassification.avoid.length > 0);
          const hasProductSafetyClassification =
            !!refined.productSafetyClassification;
          const hasValidIngredients = refined.ingredients.length > 0;

          if (hasSafetyClassification || hasProductSafetyClassification) {
            // AI가 안전도 분류를 추가한 경우: 정제된 결과 사용
            setResult(refined);
            setAIStatus('complete');
          } else if (hasValidIngredients) {
            // 안전도 분류는 없지만 유효한 재료가 있는 경우: 재료만 업데이트하고 fallback
            setResult(refined);
            setAIStatus('fallback');
          } else {
            // AI가 빈 결과를 반환한 경우: 원본 유지하고 fallback
            setAIStatus('fallback');
          }
          setAIErrorMessage('');
        } catch (aiError) {
          console.warn('[Image Upload] AI refinement failed:', aiError);
          const errorMessage =
            aiError instanceof Error ? aiError.message : String(aiError);
          setAIStatus('error');
          setAIErrorMessage(errorMessage);
        }
      } else {
        // AI 비활성화 시 fallback
        setAIStatus('fallback');
      }

      // Navigation은 react-navigation이 처리하므로 상태만 설정
      // ResultScreen으로 이동은 ScannerView에서 navigation.navigate('Result')로 처리
    } catch (error) {
      console.error('[Image Upload] Error:', error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : '이미지 처리 중 오류가 발생했습니다.';

      // Show error as Alert popup
      Alert.alert('오류', errorMessage);

      setAIStatus('error');
      setAIErrorMessage(errorMessage);

      // Navigation은 react-navigation이 처리
    } finally {
      setIsProcessingImage(false);
      setIsScanning(false);
    }
  },

  // 히스토리/저장목록에서 아이템 클릭 시 분석 결과 로드
  loadAnalysisItem: (item: AnalysisItem) => {
    // 기존 데이터에 analysisId가 없는 경우 새로 생성 (하위 호환성)
    const analysisId =
      item.analysisId ||
      `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    set({
      result: item.result as ParsedLabel,
      productName: item.productName,
      analysisId,
      aiStatus: 'fallback', // 기존 데이터이므로 AI 정제 완료 상태로 설정
      showProductNameModal: false,
      reviewedUncertain: [],
      cameFromList: true,
    });
    // Navigation은 react-navigation이 처리 (SavedListView/RecentHistoryView에서 navigation.navigate('Result', { cameFromList: true }))
  },
}));

// Selectors for common derived state (backward compatible)
export const useIsScanning = () => useAppStore(state => state.isScanning);
export const useProgress = () => useAppStore(state => state.progress);
export const useResult = () => useAppStore(state => state.result);
export const useAIStatus = () => useAppStore(state => state.aiStatus);
export const useAIErrorMessage = () =>
  useAppStore(state => state.aiErrorMessage);
export const useShowSplash = () => useAppStore(state => state.showSplash);
export const useShowProductNameModal = () =>
  useAppStore(state => state.showProductNameModal);
export const useProductNameInput = () =>
  useAppStore(state => state.productNameInput);
export const useProductName = () => useAppStore(state => state.productName);
export const useAnalysisId = () => useAppStore(state => state.analysisId);
export const useIsProcessingImage = () =>
  useAppStore(state => state.isProcessingImage);
export const useCameFromList = () => useAppStore(state => state.cameFromList);

// Stable store actions used by the scan controller.
export const useAppActions = () =>
  useAppStore(
    useShallow(state => ({
      addReading: state.addReading,
      getReadingEntries: state.getReadingEntries,
      getSessionReadingEntries: state.getSessionReadingEntries,
      getScanRevision: state.getScanRevision,
      checkDuplicateProductName: state.checkDuplicateProductName,
      checkIfAlreadySaved: state.checkIfAlreadySaved,
      checkIfAlreadySavedById: state.checkIfAlreadySavedById,
      resetScan: state.resetScan,
      onPressMain: state.onPressMain,
      onPressRescan: state.onPressRescan,
      onPressSave: state.onPressSave,
      onConfirmProductName: state.onConfirmProductName,
      onCancelProductName: state.onCancelProductName,
      onConfirmSaveAndExit: state.onConfirmSaveAndExit,
      onCancelSaveConfirm: state.onCancelSaveConfirm,
      executeSaveFromNavigator: state.executeSaveFromNavigator,
      onDismissAIError: state.onDismissAIError,
      onRequestPermission: state.onRequestPermission,
      onPressReset: state.onPressReset,
      onChangeProductName: state.setProductNameInput,
      setIsScanning: state.setIsScanning,
      setProgress: state.setProgress,
      setResult: state.setResult,
      setAIStatus: state.setAIStatus,
      setAIErrorMessage: state.setAIErrorMessage,
      setShowProductNameModal: state.setShowProductNameModal,
      setShowConfirmModal: state.setShowConfirmModal,
      setProductNameInput: state.setProductNameInput,
      setProductName: state.setProductName,
      setAnalysisId: state.setAnalysisId,
      setReviewedUncertain: state.setReviewedUncertain,
      setCameFromList: state.setCameFromList,
      setAdditionalScanOriginFallback: state.setAdditionalScanOriginFallback,
      clearAICache: state.clearAICache,
      loadAnalysisItem: state.loadAnalysisItem,
      // Atomic multi-field update
      setState: state.setState,
      // Camera setters
      setCameraHasPermission: state.setCameraHasPermission,
      setCameraDevice: state.setCameraDevice,
      setCameraFrameOutput: state.setCameraFrameOutput,
      // Image upload
      setIsProcessingImage: state.setIsProcessingImage,
      processUploadedImage: state.processUploadedImage,
    })),
  );
