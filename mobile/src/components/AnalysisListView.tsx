import React from 'react';
import {
  FlatList,
  StyleSheet,
  View,
  ActivityIndicator,
  Text,
  RefreshControl,
  Pressable,
} from 'react-native';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';
import AnalysedItem from './AnalysedItem';
import { baseStyles } from '@/theme/styles';
import type { AnalysisItem } from '@/store';
import { AICompareModal } from './AICompareModal';

/** Material Icons names used in the app for empty states */
type MaterialIconName =
  | 'home'
  | 'bookmark'
  | 'bookmark-border'
  | 'history'
  | 'arrow-back'
  | 'checklist'
  | 'check'
  | 'delete'
  | 'check-circle'
  | 'remove-circle'
  | 'close'
  | 'chevron-right'
  | 'list'
  | 'warning'
  | 'info'
  | 'error'
  | 'refresh'
  | 'download'
  | 'file-download'
  | 'more-vert'
  | 'share'
  | 'settings';

export interface AnalysisListViewProps {
  items: AnalysisItem[];
  loading: boolean;
  refreshing: boolean;
  isSelectionMode: boolean;
  selectedIndices: Set<number>;
  onRefresh: () => Promise<void>;
  handleItemPress: (item: AnalysisItem) => void;
  handleDelete: (item: AnalysisItem, index: number) => void;
  toggleSelectionMode: () => void;
  toggleItemSelection: (index: number) => void;
  handleBulkDelete: () => Promise<void>;
  handleCompareItems: () => Promise<void>;
  keyPrefix: string;
  emptyIcon: MaterialIconName; // MaterialIcons name
  emptyTitle: string;
  emptySubtitle: string;
  loadingText: string;
  // AI Compare Modal
  showCompareModal: boolean;
  compareModalItems: AnalysisItem[];
  setShowCompareModal: (show: boolean) => void;
}

export function AnalysisListView({
  items,
  loading,
  refreshing,
  isSelectionMode,
  selectedIndices,
  onRefresh,
  handleItemPress,
  handleDelete,
  toggleItemSelection,
  handleBulkDelete,
  handleCompareItems,
  keyPrefix,
  emptyIcon,
  emptyTitle,
  emptySubtitle,
  loadingText,
  showCompareModal,
  compareModalItems,
  setShowCompareModal,
}: AnalysisListViewProps) {
  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#d8f36a" />
        <Text style={styles.loadingText}>{loadingText}</Text>
      </View>
    );
  }

  if (items.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Icon name={emptyIcon} size={48} color="#77847a" />
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptySubtitle}>{emptySubtitle}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item, index) => `${keyPrefix}-${index}`}
        renderItem={({ item, index }) => (
          <AnalysedItem
            productName={item.productName}
            productSafetyClassification={
              item.result.productSafetyClassification
            }
            ingredients={item.result.ingredients}
            savedAt={item.savedAt}
            onPress={() => handleItemPress(item)}
            onDelete={() => handleDelete(item, index)}
            isSelectionMode={isSelectionMode}
            isSelected={selectedIndices.has(index)}
            onToggleSelection={() => toggleItemSelection(index)}
          />
        )}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#d8f36a']}
            progressBackgroundColor="#1a241e"
          />
        }
        contentContainerStyle={[
          styles.listContent,
          isSelectionMode && styles.listContentSelectionMode,
        ]}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        overScrollMode="never"
        scrollEnabled={items.length > 4}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Icon name={emptyIcon} size={48} color="#77847a" />
            <Text style={styles.emptyTitle}>{emptyTitle}</Text>
            <Text style={styles.emptySubtitle}>{emptySubtitle}</Text>
          </View>
        }
      />
      {isSelectionMode && selectedIndices.size > 0 && (
        <View style={styles.selectionBar}>
          <View style={styles.selectionBarTextContainer}>
            <Text style={styles.selectionBarText}>
              {selectedIndices.size}개 선택됨
            </Text>
          </View>
          {selectedIndices.size >= 2 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="선택한 항목 비교"
              onPress={handleCompareItems}
              style={({ pressed: _pressed }) => [
                styles.bulkCompareButton,
                _pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={styles.bulkCompareButtonText}>비교</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="선택한 항목 삭제"
            onPress={handleBulkDelete}
            style={({ pressed: _pressed }) => [
              styles.bulkDeleteButton,
              _pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={styles.bulkDeleteButtonText}>삭제</Text>
          </Pressable>
        </View>
      )}
      <AICompareModal
        visible={showCompareModal}
        onClose={() => setShowCompareModal(false)}
        items={compareModalItems}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: baseStyles.screenContainerDark,
  listContent: baseStyles.listContentContainer,
  listContentSelectionMode: {
    paddingBottom: 80, // Space for selection bar
  },
  loadingContainer: baseStyles.loadingContainer,
  loadingText: baseStyles.loadingText,
  emptyContainer: baseStyles.emptyContainer,
  emptyTitle: baseStyles.emptyTitle,
  emptySubtitle: baseStyles.emptySubtitle,
  selectionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#1a241e',
    borderTopWidth: 1,
    borderTopColor: '#2a3830',
  },
  selectionBarTextContainer: {
    flex: 1,
  },
  selectionBarText: {
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '600',
  },
  bulkCompareButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#d8f36a',
    borderRadius: 8,
  },
  bulkDeleteButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  bulkCompareButtonText: {
    color: '#101714',
    fontSize: 16,
    fontWeight: '700',
  },
  bulkDeleteButtonText: {
    color: '#ff4d4f',
    fontSize: 16,
    fontWeight: '700',
  },
});
