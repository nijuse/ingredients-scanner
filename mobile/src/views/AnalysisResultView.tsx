import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';
import ConfirmModal from '@/components/ConfirmModal';
import ProductNameModal from '@/components/ProductNameModal';
import { useAppStore, useAppActions } from '@/store/index';
import { historyStore } from '@/store/historyStore';

type AIStatus = 'idle' | 'refining' | 'complete' | 'fallback' | 'error';
import { useShallow } from 'zustand/react/shallow';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { baseStyles, spacing } from '@/theme/styles';

function IngredientSeparator() {
  return <View style={styles.separator} />;
}

// Helper functions for product safety classification display
function getSafetyCategoryLabel(
  category: 'safe' | 'moderate' | 'avoid',
): string {
  const labels: Record<'safe' | 'moderate' | 'avoid', string> = {
    safe: '먹어도 돼요',
    moderate: '쏘쏘',
    avoid: '먹지말아요',
  };
  return labels[category];
}

function getSafetyBadgeTextColor(
  category: 'safe' | 'moderate' | 'avoid',
): string {
  const colors: Record<'safe' | 'moderate' | 'avoid', string> = {
    safe: '#4ade80',
    moderate: '#fbbf24',
    avoid: '#f87171',
  };
  return colors[category];
}

function getSafetyIcon(
  category: 'safe' | 'moderate' | 'avoid',
): 'check-circle' | 'remove-circle' | 'close' {
  const icons: Record<
    'safe' | 'moderate' | 'avoid',
    'check-circle' | 'remove-circle' | 'close'
  > = {
    safe: 'check-circle',
    moderate: 'remove-circle',
    avoid: 'close',
  };
  return icons[category];
}

import type { IngredientSafetyCategory } from '@/utils/labelParser';

type CategorizedIngredient = {
  name: string;
  category: IngredientSafetyCategory;
  reason?: string;
};

function IngredientsList({
  ingredients,
  uncertain,
}: {
  ingredients: CategorizedIngredient[];
  uncertain?: string[];
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitle}>
          <Icon name="list" size={18} color="#d8f36a" />
          <Text style={styles.sectionTitleText}>
            전체 원재료 ({ingredients.length})
          </Text>
        </View>
      </View>
      <FlatList
        data={ingredients}
        keyExtractor={(item, index) => `ingredient-${index}`}
        renderItem={({ item, index }) => (
          <View style={styles.ingredientRow}>
            <View style={styles.ingredientIndex}>
              <Text style={styles.ingredientIndexText}>{index + 1}</Text>
            </View>
            <View style={styles.ingredientContent}>
              <Text style={styles.ingredientText}>{item.name}</Text>
              {item.reason && (
                <Text style={styles.ingredientReason}>{item.reason}</Text>
              )}
            </View>
            {uncertain?.some(
              u =>
                u.replace(/\s/g, '').toLowerCase() ===
                item.name.replace(/\s/g, '').toLowerCase(),
            ) && <View style={styles.uncertainDot} />}
          </View>
        )}
        ItemSeparatorComponent={IngredientSeparator}
        ListEmptyComponent={
          <Text style={styles.emptyText}>인식된 원재료가 없습니다.</Text>
        }
      />
    </View>
  );
}

// Header save button component - defined outside to avoid re-creation on every render
function HeaderSaveButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="분석 결과 저장"
      style={styles.headerSaveButton}
    >
      <Icon name="file-download" size={24} color="#d8f36a" />
    </Pressable>
  );
}

type AnalysisResultViewProps = {
  originFallbackScreen?: 'Scanner' | 'List' | 'History';
};

export default function AnalysisResultView({
  originFallbackScreen,
}: AnalysisResultViewProps) {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();

  const {
    result,
    productName,
    aiStatus,
    aiErrorMessage,
    showConfirmModal,
    showProductNameModal,
    productNameInput,
  } = useAppStore(
    useShallow(state => ({
      result: state.result,
      productName: state.productName,
      aiStatus: state.aiStatus,
      aiErrorMessage: state.aiErrorMessage,
      showConfirmModal: state.showConfirmModal,
      showProductNameModal: state.showProductNameModal,
      productNameInput: state.productNameInput,
    })),
  );

  const {
    onPressMain,
    onDismissAIError,
    onCancelSaveConfirm,
    onChangeProductName,
    onConfirmProductName,
    onCancelProductName,
    setShowConfirmModal,
    checkDuplicateProductName,
    checkIfAlreadySaved,
    setAIStatus,
    setAdditionalScanOriginFallback,
    setProductNameInput,
    setShowProductNameModal,
  } = useAppActions();

  // Check if already saved
  const [isAlreadySaved, setIsAlreadySaved] = useState(false);

  useEffect(() => {
    if (productName && productName.trim()) {
      checkIfAlreadySaved().then(setIsAlreadySaved);
    } else {
      setIsAlreadySaved(false);
    }
  }, [productName, checkIfAlreadySaved]);

  // AnalysisResultView 내부 저장 처리
  const handleSave = useCallback(() => {
    const { result: currentResult } = useAppStore.getState();
    if (!currentResult) return;
    setShowConfirmModal(true);
  }, [setShowConfirmModal]);

  // Memoize headerRight as a function (React Navigation expects a function that returns a React element)
  const headerRight = useMemo(() => {
    if (!result || isAlreadySaved) return undefined;
    return () => <HeaderSaveButton onPress={handleSave} />;
  }, [result, isAlreadySaved, handleSave]);

  // Set header right button for save
  useLayoutEffect(() => {
    if (!result) return;
    navigation.setOptions({ headerRight });
  }, [navigation, result, headerRight]);

  // 원재료 추가 스캔 핸들러 - 기존 결과 유지하며 새 판독 세션 시작 후 Scanner 화면으로 이동
  const handleRescan = () => {
    onPressMain(); // startSession() 호출: result, productName 유지하며 새 스캔 세션 시작
    // 현재 탭의 fallbackScreen을 저장해두었다가 스캔 완료 후 해당 탭의 Result로 돌아가도록 함
    // 다른 탭(저장목록/최근분석)의 Result에서 온 경우: Home 탭의 root(Scanner)로 이동
    // Home 스택 내부(Scanner → Result)에서 온 경우: 기존 Scanner로 pop (인스턴스 재사용)
    if (originFallbackScreen && originFallbackScreen !== 'Scanner') {
      setAdditionalScanOriginFallback(originFallbackScreen);
      navigation.navigate('Home');
    } else {
      navigation.goBack();
    }
  };

  // 이미지 업로드 등으로 aiStatus가 'idle'인 상태로 결과 화면에 진입한 경우
  // fallback으로 전환하여 제품명 입력 모달이 뜨도록 함
  // 단, 추가 스캔 플로우에서 AI 정제 중(refining) 또는 완료(complete) 상태였다면 fallback으로 강제 전환하지 않음
  const prevAIStatusForFallbackRef = useRef(aiStatus);
  useEffect(() => {
    const wasRefiningOrComplete =
      prevAIStatusForFallbackRef.current === 'refining' ||
      prevAIStatusForFallbackRef.current === 'complete';

    if (result && aiStatus === 'idle' && !wasRefiningOrComplete) {
      console.log(
        '[AnalysisResultView] Detected idle status with result, transitioning to fallback',
      );
      setAIStatus('fallback');
    }

    // Update ref for next render
    prevAIStatusForFallbackRef.current = aiStatus;
  }, [result, aiStatus, setAIStatus]);

  // 실제 저장 실행 (확인 모달에서 호출) - AsyncStorage에 히스토리로 저장
  const executeSave = async () => {
    const {
      result: currentResult,
      productName: currentProductName,
      analysisId: currentAnalysisId,
      cameFromList,
    } = useAppStore.getState();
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
          '[AnalysisResultView] Updating existing saved analysis:',
          currentAnalysisId,
        );
        const updated = await historyStore.updateSavedAnalysis(
          currentAnalysisId,
          {
            productName: currentProductName,
            result: currentResult,
          },
        );
        if (updated) {
          console.log(
            '[AnalysisResultView] Successfully updated saved analysis',
          );
        } else {
          console.warn(
            '[AnalysisResultView] Update failed, falling back to new save',
          );
          // Fallback to saving as new item
          const existing = await AsyncStorage.getItem('savedAnalyses');
          const saved = existing ? JSON.parse(existing) : [];
          saved.unshift(itemData);
          await AsyncStorage.setItem('savedAnalyses', JSON.stringify(saved));
        }
      } else {
        // 새로운 저장
        console.log('[AnalysisResultView] Saving as new analysis');
        const existing = await AsyncStorage.getItem('savedAnalyses');
        const saved = existing ? JSON.parse(existing) : [];
        saved.unshift(itemData);
        await AsyncStorage.setItem('savedAnalyses', JSON.stringify(saved));
      }
      console.log('[AnalysisResultView] Saved to history:', itemData);
      // 저장 완료 후 isAlreadySaved 상태 갱신 (저장 버튼 숨김)
      setIsAlreadySaved(true);
    } catch (error) {
      console.error('[AnalysisResultView] Failed to save:', error);
    } finally {
      // 저장 완료 후 확인 모달 닫기 (중복 저장 방지)
      setShowConfirmModal(false);
    }
  };

  useEffect(() => {
    if (result) {
      // The onReady logic can be handled directly here if needed
    }
  }, [result]);

  // Show product name modal when AI analysis completes (if no product name exists)
  // This prevents the modal from appearing before AI refinement finishes
  const prevAIStatusRef = React.useRef<AIStatus | null>(null);
  const isMountedRef = React.useRef(false);
  React.useEffect(() => {
    const isAIComplete =
      aiStatus === 'complete' ||
      aiStatus === 'fallback' ||
      aiStatus === 'error';
    const wasRefining = prevAIStatusRef.current === 'refining';
    const wasIdle = prevAIStatusRef.current === 'idle';

    // Show modal when:
    // 1. AI analysis completes (transition from refining to complete/fallback/error)
    // 2. AI is disabled and goes directly from idle to fallback
    // 3. Component mounts with AI already complete (e.g., image upload flow where AI finishes before navigation)
    //    - detected by prevAIStatusRef.current === null (first render) and isAIComplete === true
    // and there's no product name yet and modal isn't already showing
    const mountedWithComplete =
      !isMountedRef.current &&
      isAIComplete &&
      prevAIStatusRef.current === null;

    if (
      (((wasRefining || wasIdle) && isAIComplete) || mountedWithComplete) &&
      !productName &&
      !showProductNameModal
    ) {
      console.log(
        '[AnalysisResultView] AI analysis complete, showing product name modal',
        { wasRefining, wasIdle, mountedWithComplete, aiStatus },
      );
      const { setShowProductNameModal } = useAppStore.getState();
      setShowProductNameModal(true);
    }

    // Track mount state and update prev status
    if (!isMountedRef.current) {
      isMountedRef.current = true;
    }
    // Update prevAIStatusRef for next render, but only for refining/idle states
    // (so we can detect transitions FROM refining/idle TO complete)
    if (aiStatus === 'refining' || aiStatus === 'idle') {
      prevAIStatusRef.current = aiStatus;
    } else if (prevAIStatusRef.current === null) {
      // On first render with complete status, set prev to current so we don't re-trigger
      prevAIStatusRef.current = aiStatus;
    }
  }, [aiStatus, productName, showProductNameModal]);

  if (!result) return null;

  // Merge safetyClassification into a single array with reasons
  const allIngredients: CategorizedIngredient[] = [
    ...(result.safetyClassification?.safe ?? []),
    ...(result.safetyClassification?.moderate ?? []),
    ...(result.safetyClassification?.avoid ?? []),
    ...(result.safetyClassification?.allergen ?? []),
  ];

  const ingredientsToShow =
    allIngredients.length > 0
      ? allIngredients
      : result.ingredients.map(name => ({
          name,
          category: 'moderate' as const,
          reason: undefined,
        }));

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {result.productSafetyClassification && (
          <View style={styles.productSafetyContainer}>
            <Icon
              name={getSafetyIcon(result.productSafetyClassification.category)}
              size={22}
              color={getSafetyBadgeTextColor(
                result.productSafetyClassification.category,
              )}
            />
            <Text
              style={[
                styles.productSafetyText,
                {
                  color: getSafetyBadgeTextColor(
                    result.productSafetyClassification.category,
                  ),
                },
              ]}
            >
              {getSafetyCategoryLabel(
                result.productSafetyClassification.category,
              )}
            </Text>
          </View>
        )}
        {/* Product Info Card */}
        <View style={styles.productCard}>
          <View style={styles.productInfoWrap}>
            <View style={styles.productInfo}>
              {productName && productName.length > 0 && (
                <View style={styles.productNameRow}>
                  <Text style={styles.productName} numberOfLines={2}>
                    {productName}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="제품명 수정"
                    onPress={() => {
                      setProductNameInput(productName);
                      setShowProductNameModal(true);
                    }}
                    style={styles.editButton}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Icon name="edit" size={20} color="#d8f36a" />
                  </Pressable>
                </View>
              )}
              <Text style={styles.productMeta}>
                원재료 {result.ingredients.length}개{' '}
                {result.allergens.length > 0 &&
                  `· 알레르기 ${result.allergens.length}개`}
              </Text>
            </View>

            {aiStatus === 'complete' && (
              <Text style={styles.aiStatus}>AI 원재료 정리 완료</Text>
            )}

            {aiStatus === 'fallback' && (
              <Text style={styles.aiStatusFallback}>
                기본 분석 결과를 표시 중이에요
              </Text>
            )}

            {aiStatus === 'error' && (
              <View style={styles.aiErrorContainer}>
                <Icon name="error" size={16} color="#ff6b6b" />
                <View style={styles.aiErrorContent}>
                  <Text style={styles.aiErrorTitle}>AI 정리 실패</Text>
                  <Text style={styles.aiErrorMessage} numberOfLines={3}>
                    {aiErrorMessage || '알 수 없는 오류가 발생했습니다.'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="오류 닫기"
                  onPress={onDismissAIError}
                  style={styles.aiErrorDismissButton}
                >
                  <Text style={styles.aiErrorDismissText}>확인</Text>
                </Pressable>
              </View>
            )}

            {result.uncertain && result.uncertain.length > 0 && (
              <View style={styles.uncertainBadge}>
                <Icon name="info" size={14} color="#ffb340" />
                <Text style={styles.uncertainText}>
                  {`${result.uncertain.length}개 항목은 1회만 인식되어 정확도가 낮을 수 있어요`}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Allergens Section */}
        {result.allergens.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionTitle}>
              <Icon name="warning" size={18} color="#ff6b6b" />
              <Text style={styles.sectionTitleText}>알레르기 주의 성분</Text>
            </View>
            <View style={styles.chipContainer}>
              {result.allergens.map((allergen, index) => (
                <View key={index} style={styles.allergenChip}>
                  <Text style={styles.allergenChipText}>{allergen}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Ingredients List */}
        <IngredientsList
          ingredients={ingredientsToShow}
          uncertain={result.uncertain}
        />

        {/* Action Buttons */}
        <View style={styles.buttonContainer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="원재료 추가 스캔"
            onPress={handleRescan}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Icon name="refresh" size={20} color="#d8f36a" />
            <Text style={styles.secondaryButtonText}>원재료 추가 스캔</Text>
          </Pressable>
        </View>
      </ScrollView>
      <ConfirmModal
        visible={showConfirmModal}
        onConfirm={executeSave}
        onCancel={onCancelSaveConfirm}
        title="분석 결과 저장"
        message="분석 결과를 저장하시겠습니까?"
        confirmButtonText="저장"
      />
      <ProductNameModal
        visible={showProductNameModal}
        value={productNameInput}
        onChangeText={onChangeProductName}
        onConfirm={onConfirmProductName}
        onCancel={onCancelProductName}
        checkDuplicate={checkDuplicateProductName}
        required={true}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Main container - using baseStyles.screenContainerDark (has paddingHorizontal: 24, backgroundColor: '#101714')
  container: baseStyles.screenContainerDark,

  // ScrollView fills the container
  scrollView: {
    flex: 1,
  },

  // Content container with top padding for the product safety badge
  contentContainer: {
    ...baseStyles.contentContainer,
    paddingTop: 6,
  },

  // Product card - extends baseStyles.card with custom layout
  productCard: {
    ...baseStyles.card,
    borderRadius: spacing.borderRadius.xl,
    padding: spacing.cardPadding,
    marginBottom: spacing.sectionGap,
    flexDirection: 'row',
    alignItems: 'center',
  },

  productInfoWrap: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    flex: 1,
    gap: 14,
  },

  productIcon: {
    width: 52,
    height: 52,
    borderRadius: spacing.borderRadius.md,
    backgroundColor: 'rgba(216, 243, 106, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  saveButton: {
    width: 52,
    height: 52,
    borderRadius: spacing.borderRadius.md,
    backgroundColor: 'rgba(216, 243, 106, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },

  headerSaveButton: {
    padding: 8,
    backgroundColor: 'transparent',
  },

  productInfo: {
    flex: 1,
  },

  productNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  editButton: {
    padding: 4,
    borderRadius: spacing.borderRadius.sm,
  },

  productName: {
    color: '#f4f6ef',
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 26,
    letterSpacing: -0.4,
  },

  productMeta: {
    color: '#9ba79e',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },

  aiStatus: {
    color: '#d8f36a',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 12,
  },

  aiStatusFallback: {
    color: '#ffb340',
  },

  uncertainBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(255, 179, 64, 0.12)',
    borderRadius: spacing.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 179, 64, 0.3)',
    alignSelf: 'flex-start',
  },

  uncertainText: {
    color: '#ffb340',
    fontSize: 11,
    fontWeight: '700',
  },

  productSafetyText: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    includeFontPadding: false,
  },

  productSafetyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 16,
  },

  section: baseStyles.section,

  sectionHeader: baseStyles.sectionHeader,

  sectionTitle: baseStyles.sectionTitle,

  sectionTitleText: baseStyles.sectionTitleText,

  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.itemGap,
    marginTop: spacing.componentGap,
  },

  allergenChip: {
    ...baseStyles.chip,
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderRadius: spacing.borderRadius.round,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },

  allergenChipText: {
    ...baseStyles.chipText,
    color: '#ff6b6b',
  },

  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 14,
  },

  ingredientIndex: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(216, 243, 106, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  ingredientIndexText: {
    color: '#d8f36a',
    fontSize: 12,
    fontWeight: '800',
  },

  ingredientContent: {
    flex: 1,
  },

  ingredientText: baseStyles.bodyText,

  ingredientReason: baseStyles.captionText,

  uncertainDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ffb340',
  },

  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: spacing.borderRadius.md,
    borderWidth: 1,
  },

  categoryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },

  separator: baseStyles.dividerInset,

  emptyText: {
    color: '#77847a',
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 40,
  },

  buttonContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22,
  },

  secondaryButton: {
    ...baseStyles.secondaryButton,
    flex: 1,
  },

  secondaryButtonText: baseStyles.secondaryButtonText,

  primaryButton: {
    width: 120,
    ...baseStyles.primaryButton,
  },

  primaryButtonText: baseStyles.primaryButtonText,

  buttonPressed: baseStyles.buttonPressed,

  aiErrorContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: spacing.componentGap,
    padding: spacing.cardPaddingHorizontal,
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderRadius: spacing.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },

  aiErrorContent: {
    flex: 1,
    minWidth: 0,
  },

  aiErrorTitle: {
    color: '#ff6b6b',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },

  aiErrorMessage: {
    color: '#ffb340',
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 16,
  },

  aiErrorDismissButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(255, 107, 107, 0.2)',
    borderRadius: spacing.borderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.4)',
    marginTop: 4,
  },

  aiErrorDismissText: {
    color: '#ff6b6b',
    fontSize: 11,
    fontWeight: '700',
  },
});
