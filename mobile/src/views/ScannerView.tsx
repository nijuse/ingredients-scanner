import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  StyleSheet,
  Alert,
} from 'react-native';
import { Camera } from 'react-native-vision-camera';
import * as ImagePicker from 'react-native-image-picker';
import { useAppStore } from '@/store/index';
import { useShallow } from 'zustand/react/shallow';
import { useIsProcessingImage } from '@/store/index';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { baseStyles, spacing } from '@/theme/styles';
import { useScanController } from '@/hooks/useScanController';
import { FALLBACK_SCREEN_TO_TAB } from '@/constants';

export default function ScannerView() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();

  const { handlers: scanControllerHandlers } = useScanController();

  const { hasPermission, device, frameOutput, isScanning, progress, result } =
    useAppStore(
      useShallow(state => ({
        hasPermission: state.cameraHasPermission,
        device: state.cameraDevice,
        frameOutput: state.cameraFrameOutput,
        isScanning: state.isScanning,
        progress: state.progress,
        result: state.result,
      })),
    );

  // Debug: log camera state
  React.useEffect(() => {
    console.log('[ScannerView] camera state:', {
      hasPermission,
      device: !!device,
      frameOutput: !!frameOutput,
      isScanning,
      progress,
      result: !!result,
    });
  }, [hasPermission, device, frameOutput, isScanning, progress, result]);

  // Track previous isScanning value to detect scan completion (transition from true to false)
  const prevIsScanningRef = React.useRef(isScanning);

  // Track previous focus state to detect when returning from Result screen
  const prevFocusedRef = React.useRef(isFocused);

  // Auto-start scanning when view mounts with isScanning=true (e.g., from AnalysisResultView additional scan)
  const autoStartRef = React.useRef(false);
  React.useEffect(() => {
    if (isFocused && isScanning && !autoStartRef.current) {
      autoStartRef.current = true;
      console.log(
        '[ScannerView] Auto-starting scan (from additional scan navigation)',
      );
      scanControllerHandlers.startScanning?.();
    }
    // Reset auto-start flag when scanning stops
    if (!isScanning) {
      autoStartRef.current = false;
    }
  }, [isFocused, isScanning, scanControllerHandlers]);

  // Auto-navigate to Result screen when scan completes (only when Home tab is focused)
  React.useEffect(() => {
    const wasScanning = prevIsScanningRef.current;
    const isNowScanning = isScanning;
    const scanJustCompleted = wasScanning === true && isNowScanning === false;

    if (isFocused && scanJustCompleted && result && !isScanning) {
      console.log('[ScannerView] Scan completed, navigating to Result');
      const { analysisId, cameFromList, _additionalScanOriginFallback } =
        useAppStore.getState();

      // If there's an origin fallback screen from additional scan, navigate to that tab's Result
      if (_additionalScanOriginFallback) {
        const targetTab = FALLBACK_SCREEN_TO_TAB[_additionalScanOriginFallback];
        console.log(
          '[ScannerView] Navigating to origin tab Result:',
          targetTab,
        );

        // Clear the origin fallback after use
        useAppStore.getState().setAdditionalScanOriginFallback(null);

        // Navigate to the target tab's Result screen with params
        navigation.navigate(targetTab, {
          screen: 'Result',
          params: { analysisId, cameFromList },
        });
      } else {
        // Normal flow: navigate to current stack's Result (Home stack)
        navigation.navigate('Result', { analysisId, cameFromList });
      }
    }

    prevIsScanningRef.current = isScanning;
  }, [isFocused, result, isScanning, navigation]);

  // Reset scan state when Scanner becomes focused AFTER being unfocused (returning from Result screen)
  // and there's a result from a new scan (not additional scan from list).
  // This handles both header back and system back gesture.
  React.useEffect(() => {
    const wasFocused = prevFocusedRef.current;
    const isNowFocused = isFocused;
    const justReturned = wasFocused === false && isNowFocused === true;

    if (justReturned && !isScanning && result) {
      const { cameFromList, _additionalScanOriginFallback, resetScan } = useAppStore.getState();
      // Only reset for new scan flow (not additional scan from list/history)
      if (!cameFromList && !_additionalScanOriginFallback) {
        console.log('[ScannerView] Returned to Scanner from Result, resetting scan');
        resetScan();
      }
    }

    prevFocusedRef.current = isFocused;
  }, [isFocused, isScanning, result]);

  const productName = useAppStore(state => state.productName);
  const isProcessingImage = useIsProcessingImage();
  const { processUploadedImage, setIsProcessingImage } = useAppStore(
    useShallow(state => ({
      processUploadedImage: state.processUploadedImage,
      setIsProcessingImage: state.setIsProcessingImage,
    })),
  );

  const handleImageUpload = async () => {
    // Open image picker
    const pickerResult = await ImagePicker.launchImageLibrary({
      mediaType: 'photo',
      selectionLimit: 1,
      quality: 1,
    });

    if (
      !pickerResult.didCancel &&
      pickerResult.assets &&
      pickerResult.assets.length > 0
    ) {
      const imageUri = pickerResult.assets[0].uri;
      if (!imageUri) {
        Alert.alert('오류', '이미지를 불러올 수 없습니다.');
        return;
      }
      setIsProcessingImage(true);
      try {
        await processUploadedImage(imageUri);
      } catch (error) {
        console.error('[ScannerView] Image upload error:', error);
        Alert.alert('오류', '이미지 처리 중 오류가 발생했습니다.');
      } finally {
        setIsProcessingImage(false);
      }
    }
  };

  return (
    <View style={styles.homeView}>
      {/* Scrollable content area with paddingBottom for footer + stickyBar */}
      <View style={styles.contentWrapper}>
        <View style={styles.intro}>
          <Text style={styles.title}>
            {'원재료 정보를 프레임에 맞춰 스캔해주세요'}
          </Text>
        </View>
        <View style={styles.tipRow}>
          <Text style={styles.tipIcon}>i</Text>
          <Text style={styles.tipText}>
            {isScanning
              ? '충분한 판독 결과가 모이면 자동으로 종료됩니다.'
              : '원재료 글자가 선명하게 보이도록 맞춰주세요.'}
          </Text>
        </View>
        <View style={styles.previewFrame}>
          {hasPermission && device && frameOutput ? (
            <Camera
              style={styles.preview}
              device={device}
              isActive={true}
              outputs={[frameOutput]}
            />
          ) : (
            <View style={styles.cameraFallback}>
              {hasPermission ? (
                <ActivityIndicator color="#d8f36a" />
              ) : (
                <Text style={styles.permissionIcon}>◎</Text>
              )}

              <Text style={styles.fallbackTitle}>
                {hasPermission
                  ? '카메라를 준비하고 있어요'
                  : '카메라 권한이 필요해요'}
              </Text>

              {!hasPermission && (
                <Pressable
                  accessibilityRole="button"
                  style={styles.permissionButton}
                  onPress={scanControllerHandlers.onRequestPermission}
                >
                  <Text style={styles.permissionButtonText}>권한 허용하기</Text>
                </Pressable>
              )}
            </View>
          )}

          <View pointerEvents="none" style={styles.previewScrim} />

          <View pointerEvents="none" style={styles.scanFrame}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>

          <View style={styles.previewLabel}>
            <View style={styles.labelDot} />

            <Text style={styles.previewLabelText}>
              {isScanning
                ? `스캔 중... (${progress})`
                : result
                ? '인식 완료'
                : '원재료 정보 스캔'}
            </Text>
          </View>
        </View>
      </View>

      {/* Fixed footer positioned above StickyBar (60pt from bottom) */}
      <View
        style={[styles.footer, { paddingBottom: insets.bottom }]}
        pointerEvents="box-none"
      >
        {
          // 추가 스캔 모드 (isScanning && result): 결과 요약 + 스캔 UI 모두 표시
          isScanning && result ? (
            <>
              {/* 결과 요약 (제품명 + 원재료 개수) */}
              <View style={styles.resultSummary} pointerEvents="auto">
                {productName && productName.length > 0 && (
                  <Text style={styles.resultSummaryName} numberOfLines={1}>
                    {productName}
                  </Text>
                )}
                <Text style={styles.resultSummaryCount}>
                  원재료 {result.ingredients.length}개 인식
                </Text>
              </View>

              {/* 스캔 UI */}
              <View style={styles.tipRow} pointerEvents="auto">
                <Text style={styles.tipIcon}>i</Text>
                <Text style={styles.tipText}>
                  라벨을 천천히 조금씩 움직여 보세요
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="스캔 완료하기"
                onPress={scanControllerHandlers.onPressMain}
                style={({ pressed }) => [
                  styles.captureButton,
                  pressed && styles.captureButtonPressed,
                ]}
                pointerEvents="auto"
              >
                <View style={styles.captureIconOuter}>
                  <View style={styles.captureIconInner} />
                </View>
                <Text style={styles.captureButtonText}>스캔 완료하기</Text>
              </Pressable>

              <Text style={styles.footerCaption} pointerEvents="auto">
                현재 판독 횟수 {progress}회
              </Text>
            </>
          ) : // 초기 스캔 모드 (isScanning만 true): 스캔 UI만 표시
          isScanning ? (
            <>
              <View style={styles.tipRow} pointerEvents="auto">
                <Text style={styles.tipIcon}>i</Text>
                <Text style={styles.tipText}>
                  라벨을 천천히 조금씩 움직여 보세요
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="스캔 완료하기"
                onPress={scanControllerHandlers.onPressMain}
                style={({ pressed }) => [
                  styles.captureButton,
                  pressed && styles.captureButtonPressed,
                ]}
                pointerEvents="auto"
              >
                <View style={styles.captureIconOuter}>
                  <View style={styles.captureIconInner} />
                </View>
                <Text style={styles.captureButtonText}>스캔 완료하기</Text>
              </Pressable>

              <Text style={styles.footerCaption} pointerEvents="auto">
                현재 판독 횟수 {progress}회
              </Text>
            </>
          ) : // 결과 표시 모드 (result만 있음): 결과 요약 + 버튼들
          result ? (
            <>
              <View style={styles.resultSummary} pointerEvents="auto">
                {productName && productName.length > 0 && (
                  <Text style={styles.resultSummaryName} numberOfLines={1}>
                    {productName}
                  </Text>
                )}
                <Text style={styles.resultSummaryCount}>
                  원재료 {result.ingredients.length}개 인식
                </Text>
              </View>

              <View style={styles.buttonRow} pointerEvents="auto">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="추가 스캔"
                  onPress={scanControllerHandlers.onPressMain}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.captureButtonPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>추가 스캔</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="리셋"
                  onPress={scanControllerHandlers.onPressReset}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed && styles.captureButtonPressed,
                  ]}
                >
                  <Text style={styles.secondaryButtonText}>초기화</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="결과보기"
                  onPress={() => {
                    const { analysisId, cameFromList } = useAppStore.getState();
                    navigation.navigate('Result', { analysisId, cameFromList });
                  }}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.captureButtonPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>결과보기</Text>
                </Pressable>
              </View>
            </>
          ) : (
            // 초기 상태: 스캔 시작하기 + 업로드
            <View style={{ gap: 12 }} pointerEvents="auto">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="스캔 시작하기"
                onPress={scanControllerHandlers.onPressMain}
                style={({ pressed }) => [
                  styles.captureButton,
                  pressed && styles.captureButtonPressed,
                ]}
                pointerEvents="auto"
              >
                <View style={styles.captureIconOuter}>
                  <View style={styles.captureIconInner} />
                </View>
                <Text style={styles.captureButtonText}>스캔 시작하기</Text>
              </Pressable>

              <Text style={styles.footerCaption} pointerEvents="auto">
                카메라로 원재료명을 자동 인식합니다.
              </Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="원재료 사진 업로드"
                onPress={handleImageUpload}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.captureButtonPressed,
                ]}
                disabled={isProcessingImage}
                pointerEvents="auto"
              >
                <Text style={styles.secondaryButtonText}>
                  {isProcessingImage
                    ? '이미지 처리 중...'
                    : '원재료 사진 업로드'}
                </Text>
              </Pressable>
            </View>
          )
        }
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  homeView: {
    ...baseStyles.screenContainerDark,
    minHeight: 0,
    gap: spacing.sectionGap,
  },
  contentWrapper: { flex: 1, minHeight: 360 },
  intro: {
    marginTop: 12,
    marginBottom: 12,
  },
  title: { ...baseStyles.title, fontSize: 18 },
  subtitle: baseStyles.subtitle,
  previewFrame: {
    flex: 1,
    minHeight: 280,
    maxHeight: 460,
    backgroundColor: '#28332d',
    position: 'relative',
  },
  preview: {
    ...StyleSheet.absoluteFill,
    borderRadius: spacing.borderRadius.xxl,
  },
  cameraFallback: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.screenPaddingHorizontal,
    borderRadius: spacing.borderRadius.xxl,
  },
  permissionIcon: {
    color: '#d8f36a',
    fontSize: 44,
    marginBottom: 12,
  },
  fallbackTitle: {
    color: '#f4f6ef',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
    textAlign: 'center',
  },
  permissionButton: {
    backgroundColor: '#d8f36a',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 22,
    marginTop: 16,
  },
  permissionButtonText: {
    color: '#101714',
    fontSize: 13,
    fontWeight: '800',
  },
  previewScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6, 12, 8, 0.16)',
  },
  scanFrame: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    top: '16%',
    bottom: '8%',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#d8f36a',
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 9,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 9,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 9,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 9,
  },
  scanHint: {
    position: 'absolute',
    bottom: -30,
    alignSelf: 'center',
    backgroundColor: 'rgba(16, 23, 20, 0.72)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  scanHintText: {
    color: '#f4f6ef',
    fontSize: 11,
    fontWeight: '600',
  },
  previewLabel: {
    position: 'absolute',
    left: 16,
    top: 16,
    backgroundColor: 'rgba(16, 23, 20, 0.72)',
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  labelDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#d8f36a',
  },
  previewLabelText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  footer: {
    gap: spacing.componentGap,
  },
  resultSummary: {
    marginBottom: 8,
  },
  resultSummaryName: {
    color: '#f4f6ef',
    fontSize: 18,
    fontWeight: '800',
  },
  resultSummaryCount: {
    color: '#d8f36a',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryButton: {
    ...baseStyles.secondaryButton,
    height: 60,
    width: '100%',
  },
  secondaryButtonText: baseStyles.secondaryButtonText,
  primaryButton: {
    ...baseStyles.primaryButton,
    flex: 1,
  },
  primaryButtonText: baseStyles.primaryButtonText,
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  tipIcon: {
    color: '#d8f36a',
    fontSize: 14,
    marginRight: 7,
  },
  tipText: {
    flex: 1,
    color: '#aeb8b0',
    fontSize: 12,
  },
  captureButton: {
    height: 60,
    width: '100%',
    borderRadius: spacing.borderRadius.round,
    backgroundColor: '#d8f36a',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 11,
  },
  captureButtonPressed: baseStyles.buttonPressed,
  captureIconOuter: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#101714',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureIconInner: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#101714',
  },
  captureButtonText: {
    color: '#101714',
    fontSize: 16,
    fontWeight: '800',
  },
  footerCaption: {
    color: '#77847a',
    fontSize: 11,
    textAlign: 'center',
  },
});
