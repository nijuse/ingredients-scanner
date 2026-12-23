import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';
import { classifyIngredients } from '@/utils/aiIngredientParser';
import type { AnalysisItem } from '@/store';

interface AICompareModalProps {
  visible: boolean;
  onClose: () => void;
  items: AnalysisItem[];
}

interface CompareItemInternal {
  productName: string;
  ingredients: string[];
  productSafetyClassification?: {
    category: 'safe' | 'moderate' | 'avoid';
    reason: string;
  };
  safetyClassification?: {
    safe: Array<{ name: string; category: string; reason?: string }>;
    moderate: Array<{ name: string; category: string; reason?: string }>;
    avoid: Array<{ name: string; category: string; reason?: string }>;
  };
}

interface ProductSummary {
  name: string;
  safe: number;
  moderate: number;
  avoid: number;
  productCategory: 'safe' | 'moderate' | 'avoid';
  productReason: string;
}

interface ScoredProductSummary extends ProductSummary {
  score: number;
}

/** Normalize ingredient name for fuzzy matching (remove parentheses content, trim spaces) */
function normalizeIngredientName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, '') // Remove parentheses content
    .replace(/\[[^\]]*\]/g, '') // Remove bracket content
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Check if two ingredient names match (fuzzy match for OCR/formatting differences) */
function ingredientsMatch(ing1: string, ing2: string): boolean {
  const norm1 = normalizeIngredientName(ing1);
  const norm2 = normalizeIngredientName(ing2);
  if (norm1 === norm2) return true;
  // Check if one contains the other (for partial matches like "설탕" vs "설탕(국내산)")
  return norm1.includes(norm2) || norm2.includes(norm1);
}

export function AICompareModal({ visible, onClose, items }: AICompareModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<{
    productName: string;
    reason: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Prepare compare data AND run AI comparison when items change
  useEffect(() => {
    if (!visible) {
      // Reset state when modal closes
      setLoading(true);
      setError(null);
      setRecommendation(null);
      setAiError(null);
      setAiLoading(false);
      return;
    }

    let isMounted = true;

    async function prepareAndCompare() {
      setLoading(true);
      setError(null);
      setRecommendation(null);
      setAiError(null);
      setAiLoading(false);

      if (!items || items.length < 2) {
        if (isMounted) {
          setError('비교할 항목이 부족합니다. 2개 이상 선택해 주세요.');
          setLoading(false);
        }
        return;
      }

      // Immediately run AI comparison after data is prepared
      if (!isMounted) return;
      setLoading(false);
      setAiLoading(true);
      setAiError(null);
      setRecommendation(null);

      try {
        // Collect all unique ingredients from all products
        const currentCompareItems: CompareItemInternal[] = items.map((item: AnalysisItem) => ({
          productName: item.productName,
          ingredients: item.result.ingredients ?? [],
          productSafetyClassification: item.result.productSafetyClassification,
          safetyClassification: item.result.safetyClassification,
        }));

        const allIngredients = Array.from(
          new Set(currentCompareItems.flatMap((item: CompareItemInternal) => item.ingredients)),
        );

        // Classify all ingredients
        const classificationResult = await classifyIngredients(allIngredients);

        // Check for AI classification error
        if (classificationResult.error) {
          throw new Error(classificationResult.error);
        }

        // Build a lookup map for fuzzy ingredient matching
        const classificationMap = new Map<string, typeof classificationResult.ingredientClassifications[0]>();
        for (const ic of classificationResult.ingredientClassifications) {
          classificationMap.set(normalizeIngredientName(ic.name), ic);
        }

        // Build comparison summary
        const productSummaries: ProductSummary[] = currentCompareItems.map((item: CompareItemInternal) => {
          // Count ingredients by category using fuzzy matching
          let itemAvoidCount = 0;
          let itemSafeCount = 0;
          let itemModerateCount = 0;

          for (const ing of item.ingredients) {
            const normIng = normalizeIngredientName(ing);
            const matched = classificationMap.get(normIng);

            if (matched) {
              if (matched.category === 'avoid') itemAvoidCount++;
              else if (matched.category === 'safe') itemSafeCount++;
              else itemModerateCount++;
            } else {
              // If no match, check for partial matches
              let found = false;
              for (const [key, ic] of classificationMap.entries()) {
                if (ingredientsMatch(ing, key)) {
                  if (ic.category === 'avoid') itemAvoidCount++;
                  else if (ic.category === 'safe') itemSafeCount++;
                  else itemModerateCount++;
                  found = true;
                  break;
                }
              }
              if (!found) itemModerateCount++; // Default to moderate if unclassified
            }
          }

          return {
            name: item.productName,
            safe: itemSafeCount,
            moderate: itemModerateCount,
            avoid: itemAvoidCount,
            productCategory: item.productSafetyClassification?.category ?? 'moderate',
            productReason: item.productSafetyClassification?.reason || '',
          };
        });

        // Determine winner (least avoid ingredients, most safe ingredients)
        const scored: ScoredProductSummary[] = productSummaries.map((p: ProductSummary) => ({
          ...p,
          score: p.safe * 2 - p.avoid * 3 + p.moderate * 0.5,
        }));
        scored.sort((a: ScoredProductSummary, b: ScoredProductSummary) => b.score - a.score);


        const winner = scored[0];
        console.log('[AICompareModal] Winner:', winner);

        // Generate brief recommendation reason (2 lines)
        const winnerAvoidCount = winner.avoid;
        const winnerSafeCount = winner.safe;

        let reason = '';
        if (winnerAvoidCount === 0 && winnerSafeCount > 0) {
          reason = `${winner.name}은(는) 피해야 할 원재료가 없고, ${winnerSafeCount}개의 좋은 원재료를 포함하고 있습니다.`;
        } else if (winnerAvoidCount === 0) {
          reason = `${winner.name}은(는) 피해야 할 원재료가 없어 가장 안전합니다.`;
        } else if (winnerSafeCount > 0) {
          reason = `${winner.name}은(는) ${winnerSafeCount}개의 좋은 원재료가 있고, 피해야 할 원재료가 ${winnerAvoidCount}개로 가장 적습니다.`;
        } else {
          reason = `${winner.name}은(는) 피해야 할 원재료가 ${winnerAvoidCount}개로 가장 적어 비교적 안전합니다.`;
        }

        console.log('[AICompareModal] Setting recommendation:', { productName: winner.name, reason });

        if (isMounted) {
          setRecommendation({
            productName: winner.name,
            reason,
          });
        }
      } catch (e) {
        console.error('[AICompareModal] AI comparison failed:', e);
        if (isMounted) {
          setAiError('AI 비교 분석 중 오류가 발생했습니다. 다시 시도해 주세요.');
        }
      } finally {
        if (isMounted) {
          setAiLoading(false);
        }
      }
    }
    prepareAndCompare();

    return () => {
      isMounted = false;
    };
  }, [visible, items]);

  // Memoize content to prevent unnecessary re-renders
  const content = useMemo(() => {
    if (loading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#d8f36a" />
          <Text style={styles.loadingText}>비교 분석 중...</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={styles.errorContainer}>
          <Icon name="error-outline" size={40} color="#ff4d4f" />
          <Text style={styles.errorTitle}>비교할 수 없습니다</Text>
          <Text style={styles.errorSubtitle}>{error}</Text>
          <Pressable
            onPress={onClose}
            style={styles.backButton}
            android_ripple={{ color: 'transparent' }}
          >
            <Text style={styles.backButtonText}>닫기</Text>
          </Pressable>
        </View>
      );
    }

    if (aiLoading) {
      return (
        <View style={styles.contentContainer}>
          <View style={styles.aiLoadingContainer}>
            <ActivityIndicator size="large" color="#d8f36a" />
            <Text style={styles.aiLoadingText}>AI 분석 중...</Text>
          </View>
        </View>
      );
    }

    if (aiError) {
      return (
        <View style={styles.contentContainer}>
          <View style={styles.aiErrorContainer}>
            <Icon name="error-outline" size={40} color="#ff4d4f" />
            <Text style={styles.aiErrorTitle}>AI 분석 실패</Text>
            <Text style={styles.aiErrorText}>{aiError}</Text>
            <Pressable
              onPress={() => {
                // Re-run by toggling a key or using a ref - for now just close and reopen
                setAiError(null);
              }}
              style={styles.aiButton}
              android_ripple={{ color: 'transparent' }}
              accessibilityLabel="다시 시도"
            >
              <Text style={styles.aiButtonText}>다시 시도</Text>
            </Pressable>
          </View>
        </View>
      );
    }

    if (recommendation) {
      console.log('[AICompareModal] Rendering recommendation:', recommendation);
      return (
        <View style={styles.contentContainer}>
          <View style={styles.recommendationContainer}>
            <View style={styles.recommendationIcon}>
              <Icon name="emoji-events" size={40} color="#d8f36a" />
            </View>
            <Text style={styles.recommendationLabel}>
              "{recommendation.productName}"을(를) 추천합니다
            </Text>
            <Text style={styles.recommendationReason}>
              {recommendation.reason}
            </Text>
          </View>
        </View>
      );
    }

    // Fallback for edge cases (should not normally reach here)
    return (
      <View style={styles.contentContainer}>
        <View style={styles.emptyContainer}>
          <Icon name="help-outline" size={40} color="#77847a" />
          <Text style={styles.emptyTitle}>비교할 데이터가 없습니다</Text>
          <Text style={styles.emptySubtitle}>
            목록에서 2개 이상의 제품을 선택해 주세요.
          </Text>
        </View>
      </View>
    );
  }, [loading, error, aiLoading, aiError, recommendation, onClose]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="닫기"
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>AI 추천 결과</Text>
            <Pressable
              onPress={onClose}
              style={styles.closeButton}
              android_ripple={{ color: 'transparent' }}
              accessibilityLabel="닫기"
            >
              <Icon name="close" size={22} color="#f4f6ef" />
            </Pressable>
          </View>
          {content}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: '85%',
    maxWidth: 320,
    backgroundColor: '#1a241e',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2a3830',
    overflow: 'hidden',
    flexDirection: 'column',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#2a3830',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#f4f6ef',
  },
  closeButton: {
    padding: 6,
  },
  contentContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: '#77847a',
  },
  errorContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
  },
  errorTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: '700',
    color: '#ff4d4f',
  },
  errorSubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#a8b8a8',
    textAlign: 'center',
  },
  backButton: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: '#d8f36a',
    borderRadius: 8,
  },
  backButtonText: {
    color: '#101714',
    fontSize: 15,
    fontWeight: '700',
  },
  recommendationContainer: {
    alignItems: 'center',
    paddingVertical: 12,
    width: '100%',
  },
  recommendationIcon: {
    marginBottom: 12,
  },
  recommendationLabel: {
    fontSize: 17,
    fontWeight: '800',
    color: '#d8f36a',
    textAlign: 'center',
    marginBottom: 10,
    lineHeight: 24,
  },
  recommendationReason: {
    fontSize: 13,
    color: '#e8ebe4',
    textAlign: 'center',
    lineHeight: 20,
  },
  aiLoadingContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  aiLoadingText: {
    marginTop: 10,
    fontSize: 13,
    color: '#77847a',
  },
  aiErrorContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  aiErrorTitle: {
    marginTop: 10,
    fontSize: 15,
    fontWeight: '700',
    color: '#ff4d4f',
  },
  aiErrorText: {
    marginTop: 4,
    fontSize: 12,
    color: '#a8b8a8',
    textAlign: 'center',
  },
  aiButton: {
    width: '100%',
    paddingHorizontal: 32,
    paddingVertical: 12,
    backgroundColor: '#d8f36a',
    borderRadius: 10,
    alignItems: 'center',
  },
  aiButtonText: {
    color: '#101714',
    fontSize: 15,
    fontWeight: '700',
  },
  readyContainer: {
    alignItems: 'center',
    paddingVertical: 12,
    width: '100%',
  },
  readyIcon: {
    marginBottom: 12,
  },
  readyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#d8f36a',
    textAlign: 'center',
    marginBottom: 6,
    lineHeight: 24,
  },
  readySubtitle: {
    fontSize: 13,
    color: '#e8ebe4',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: '700',
    color: '#ff4d4f',
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#a8b8a8',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 10,
    backgroundColor: '#2a3830',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d8f36a',
  },
  retryButtonText: {
    color: '#d8f36a',
    fontSize: 14,
    fontWeight: '700',
  },
});