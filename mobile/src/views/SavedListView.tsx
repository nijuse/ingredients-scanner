import React, { useEffect } from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { useAnalysisList } from '@/hooks/useAnalysisList';
import { AnalysisListView } from '@/components/AnalysisListView';

export default function SavedListView() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const config = {
    storageKey: 'savedAnalyses',
    emptyIcon: 'bookmark-border',
    emptyTitle: '저장된 분석 결과가 없습니다',
    emptySubtitle: '분석 결과를 저장하면 이곳에 표시됩니다',
    loadingText: '저장된 목록을 불러오는 중...',
    deleteConfirmMessage: (productName: string) =>
      `"${productName}" 분석 결과를 삭제하시겠습니까?`,
    bulkDeleteConfirmMessage: (count: number) =>
      `선택한 ${count}개의 분석 결과를 삭제하시겠습니까?`,
    keyPrefix: 'saved',
    logPrefix: 'SavedListView',
  } as const;

  const {
    items,
    loading,
    refreshing,
    isSelectionMode,
    selectedIndices,
    onRefresh,
    handleItemPress,
    handleDelete,
    toggleSelectionMode,
    toggleItemSelection,
    handleBulkDelete,
    handleCompareItems,
    showCompareModal,
    compareModalItems,
    setShowCompareModal,
  } = useAnalysisList({ ...config, navigation });

  // Update navigator header right button based on selection mode
  useEffect(() => {
    const headerRight = isSelectionMode
      ? () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="선택 모드 취소"
            onPress={toggleSelectionMode}
            style={({ pressed: _pressed }) => ({
              paddingHorizontal: 12,
              paddingVertical: 8,
              backgroundColor: 'transparent',
            })}
            android_ripple={{ color: 'transparent' }}
          >
            <Text style={styles.headerRightText}>취소</Text>
          </Pressable>
        )
      : items.length > 0
        ? () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="선택 모드 시작"
              onPress={toggleSelectionMode}
              style={({ pressed: _pressed }) => ({
                paddingHorizontal: 12,
                paddingVertical: 8,
                backgroundColor: 'transparent',
              })}
              android_ripple={{ color: 'transparent' }}
            >
              <Text style={styles.headerRightText}>선택</Text>
            </Pressable>
          )
        : null;

    navigation.setOptions({ headerRight });
  }, [isSelectionMode, items.length, navigation, toggleSelectionMode]);

  return (
    <AnalysisListView
      items={items}
      loading={loading}
      refreshing={refreshing}
      isSelectionMode={isSelectionMode}
      selectedIndices={selectedIndices}
      onRefresh={onRefresh}
      handleItemPress={handleItemPress}
      handleDelete={handleDelete}
      toggleSelectionMode={toggleSelectionMode}
      toggleItemSelection={toggleItemSelection}
      handleBulkDelete={handleBulkDelete}
      handleCompareItems={handleCompareItems}
      keyPrefix={config.keyPrefix}
      emptyIcon={config.emptyIcon}
      emptyTitle={config.emptyTitle}
      emptySubtitle={config.emptySubtitle}
      loadingText={config.loadingText}
      showCompareModal={showCompareModal}
      compareModalItems={compareModalItems}
      setShowCompareModal={setShowCompareModal}
    />
  );
}

const styles = StyleSheet.create({
  headerRightText: {
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '700',
  },
});