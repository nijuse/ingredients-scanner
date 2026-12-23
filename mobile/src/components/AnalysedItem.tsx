import React, { useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  Animated,
  PanResponder,
} from 'react-native';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';

interface AnalysedItemProps {
  productName: string;
  productSafetyClassification?: {
    category: 'safe' | 'moderate' | 'avoid';
    reason: string;
  };
  ingredients: string[];
  onPress: () => void;
  onDelete?: () => void;
  savedAt?: string;
  // Selection mode props
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelection?: () => void;
}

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

function getSafetyBadgeColor(category: 'safe' | 'moderate' | 'avoid'): string {
  const colors: Record<'safe' | 'moderate' | 'avoid', string> = {
    safe: '#4ade80',
    moderate: '#fbbf24',
    avoid: '#f87171',
  };
  return colors[category];
}

function getSafetyIcon(category: 'safe' | 'moderate' | 'avoid'): 'check-circle' | 'remove-circle' | 'close' {
  const icons: Record<'safe' | 'moderate' | 'avoid', 'check-circle' | 'remove-circle' | 'close'> = {
    safe: 'check-circle',
    moderate: 'remove-circle',
    avoid: 'close',
  };
  return icons[category];
}

function truncateIngredients(ingredients: string[], maxLines: number): string {
  const displayIngredients = ingredients.slice(0, maxLines);
  const text = displayIngredients.join(', ');
  if (ingredients.length > maxLines) {
    return text + '...';
  }
  return text;
}

const DELETE_BUTTON_WIDTH = 80;
const SWIPE_THRESHOLD = 40;

export default function AnalysedItem({
  productName,
  productSafetyClassification,
  ingredients,
  onPress,
  onDelete,
  savedAt,
  isSelectionMode = false,
  isSelected = false,
  onToggleSelection,
}: AnalysedItemProps) {
  const ingredientText = truncateIngredients(ingredients, 2);

  const translateX = useRef(new Animated.Value(0)).current;
  const isOpen = useRef(false);
  const offsetX = useRef(0);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        translateX.setOffset(offsetX.current);
        translateX.setValue(0);
      },
      onPanResponderMove: (_, gestureState) => {
        const dx = gestureState.dx;
        // Current total position = offset + dx
        const currentOffset = offsetX.current;
        let newValue = currentOffset + dx;

        // Clamp between -DELETE_BUTTON_WIDTH (fully open) and 0 (fully closed)
        newValue = Math.min(Math.max(newValue, -DELETE_BUTTON_WIDTH), 0);

        translateX.setValue(newValue);
      },
      onPanResponderRelease: (_, gestureState) => {
        const dx = gestureState.dx;
        const velocity = gestureState.vx;

        // Determine if we should open or close based on position and velocity
        const shouldOpen = dx < -SWIPE_THRESHOLD || velocity < -0.5;
        const targetX = shouldOpen ? -DELETE_BUTTON_WIDTH : 0;

        Animated.spring(translateX, {
          toValue: targetX,
          useNativeDriver: true,
          tension: 100,
          friction: 8,
        }).start();

        translateX.setOffset(targetX);
        offsetX.current = targetX;
        isOpen.current = shouldOpen;
      },
    }),
  ).current;

  // Close swipe when pressing the main content
  const handleContentPress = () => {
    if (isOpen.current) {
      closeSwipe();
    } else if (!isSelectionMode) {
      onPress();
    }
  };

  const closeSwipe = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      tension: 100,
      friction: 8,
    }).start();
    translateX.setOffset(0);
    offsetX.current = 0;
    isOpen.current = false;
  };

  const handleDeletePress = () => {
    closeSwipe();
    onDelete?.();
  };

  const handleSelectionPress = () => {
    if (isSelectionMode && onToggleSelection) {
      onToggleSelection();
    }
  };

  const animatedStyle = {
    transform: [{ translateX }],
  };

  return (
    <View
      style={styles.container}
      {...panResponder.panHandlers}
    >
      {/* Background delete button */}
      <Pressable
        style={styles.deleteButton}
        onPress={handleDeletePress}
        accessibilityRole="button"
        accessibilityLabel={`${productName} 삭제`}
      >
        <Icon name="delete" size={24} color="#ffffff" />
      </Pressable>

      {/* Foreground content that swipes */}
      <Animated.View style={[styles.item, animatedStyle]}>
        <Pressable
          accessibilityRole={isSelectionMode ? 'checkbox' : 'button'}
          accessibilityLabel={`분석 결과: ${productName}`}
          accessibilityState={isSelectionMode ? { checked: isSelected } : undefined}
          onPress={isSelectionMode ? handleSelectionPress : handleContentPress}
          style={({ pressed }) => [
            styles.itemContent,
            pressed && styles.itemPressed,
            isSelectionMode && styles.itemSelectionMode,
          ]}
        >
          {/* Selection checkbox - shown on the left when in selection mode */}
          {isSelectionMode && (
            <Pressable
              onPress={handleSelectionPress}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={isSelected ? '선택됨' : '선택 안됨'}
              style={styles.checkboxContainer}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <View
                style={[
                  styles.checkbox,
                  isSelected && styles.checkboxSelected,
                ]}
              >
                {isSelected && (
                  <Icon name="check" size={18} color="#101714" style={styles.checkIcon} />
                )}
              </View>
            </Pressable>
          )}

          <View style={styles.itemInner}>
            {/* Header row with product name and safety badge */}
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Text style={styles.productName} numberOfLines={2}>
                  {productName}
                </Text>
                {productSafetyClassification && (
                  <View style={styles.safetyBadgeContainer}>
                    <Icon
                      name={getSafetyIcon(productSafetyClassification.category)}
                      size={14}
                      color={getSafetyBadgeColor(
                        productSafetyClassification.category,
                      )}
                    />
                    <Text
                      style={[
                        styles.safetyBadgeText,
                        {
                          color: getSafetyBadgeColor(
                            productSafetyClassification.category,
                          ),
                        },
                      ]}
                    >
                      {getSafetyCategoryLabel(productSafetyClassification.category)}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Ingredients - max 2 lines with ellipsis */}
            {ingredients.length > 0 && (
              <Text style={styles.ingredientsText} numberOfLines={2}>
                {ingredientText}
              </Text>
            )}

            {/* Date */}
            {savedAt && (
              <Text style={styles.dateText}>
                {new Date(savedAt).toLocaleDateString('ko-KR', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </Text>
            )}
          </View>

          {!isSelectionMode && (
            <Icon
              name="chevron-right"
              size={20}
              color="#77847a"
              style={styles.chevron}
            />
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1a241e',
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2a3830',
    overflow: 'hidden',
  },
  item: {
    backgroundColor: '#1a241e',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  itemPressed: {
    opacity: 0.8,
    backgroundColor: '#202a24',
    borderRadius: 16,
  },
  itemInner: {
    flex: 1,
    flexDirection: 'column',
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'column',
    gap: 6,
  },
  productName: {
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  safetyBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  safetyBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  ingredientsText: {
    color: '#9ba79e',
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 18,
  },
  dateText: {
    color: '#77847a',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 4,
  },
  chevron: {
    marginLeft: 12,
  },
  deleteButton: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: DELETE_BUTTON_WIDTH,
    borderRadius: 16,
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Selection mode styles
  itemSelectionMode: {
    backgroundColor: '#202a24',
  },
  checkboxContainer: {
    width: 28,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: '#77847a',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  checkboxSelected: {
    backgroundColor: '#d8f36a',
    borderColor: '#d8f36a',
  },
  checkIcon: {
    // check icon is centered via checkbox justifyContent/alignItems
  },
});