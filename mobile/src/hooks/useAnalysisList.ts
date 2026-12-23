import { useEffect, useState, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { useAppActions } from '@/store';
import type { AnalysisItem } from '@/store';
import { useIsFocused } from '@react-navigation/native';

export interface UseAnalysisListConfig {
  storageKey: string;
  emptyIcon: string;
  emptyTitle: string;
  emptySubtitle: string;
  loadingText: string;
  deleteConfirmMessage: (productName: string) => string;
  bulkDeleteConfirmMessage: (count: number) => string;
  keyPrefix: string;
  logPrefix: string;
  navigation?: NavigationProp<ParamListBase>; // Optional: pass screen's navigation for nested stacks
}

export interface UseAnalysisListReturn {
  items: AnalysisItem[];
  loading: boolean;
  refreshing: boolean;
  isSelectionMode: boolean;
  selectedIndices: Set<number>;
  loadData: () => Promise<void>;
  onRefresh: () => Promise<void>;
  handleItemPress: (item: AnalysisItem) => void;
  handleDelete: (item: AnalysisItem, index: number) => void;
  toggleSelectionMode: () => void;
  toggleItemSelection: (index: number) => void;
  handleBulkDelete: () => Promise<void>;
  handleCompareItems: () => Promise<void>;
  setItems: React.Dispatch<React.SetStateAction<AnalysisItem[]>>;
  navigation: NavigationProp<ParamListBase>;
  // AI Compare Modal
  showCompareModal: boolean;
  compareModalItems: AnalysisItem[];
  setShowCompareModal: (show: boolean) => void;
}

export function useAnalysisList(
  config: UseAnalysisListConfig,
): UseAnalysisListReturn {
  const defaultNavigation = useNavigation<NavigationProp<ParamListBase>>();
  const navigation = (config.navigation ??
    defaultNavigation) as NavigationProp<ParamListBase>;
  const { loadAnalysisItem } = useAppActions();
  const isFocused = useIsFocused();

  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(
    new Set(),
  );
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [compareModalItems, setCompareModalItems] = useState<AnalysisItem[]>(
    [],
  );

  const loadData = async () => {
    try {
      const stored = await AsyncStorage.getItem(config.storageKey);
      const parsed = stored ? JSON.parse(stored) : [];
      setItems(parsed);
    } catch (error) {
      console.error(`[${config.logPrefix}] Failed to load:`, error);
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
  };

  // Load data on mount
  useEffect(() => {
    loadData();
  }, []);

  // Refresh data when screen gains focus (e.g., returning from Result screen after save)
  useEffect(() => {
    if (isFocused && !loading) {
      loadData();
    }
  }, [isFocused, loading]);

  const handleItemPress = (item: AnalysisItem) => {
    loadAnalysisItem(item);
    navigation.navigate('Result', {
      cameFromList: true,
      analysisId: item.analysisId,
    });
  };

  const handleDelete = async (item: AnalysisItem, index: number) => {
    Alert.alert('삭제 확인', config.deleteConfirmMessage(item.productName), [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            const stored = await AsyncStorage.getItem(config.storageKey);
            const parsed = stored ? JSON.parse(stored) : [];
            const updated = parsed.filter(
              (_: AnalysisItem, i: number) => i !== index,
            );
            await AsyncStorage.setItem(
              config.storageKey,
              JSON.stringify(updated),
            );
            setItems(updated);
            console.log(
              `[${config.logPrefix}] Item deleted:`,
              item.productName,
            );
          } catch (error) {
            console.error(`[${config.logPrefix}] Failed to delete:`, error);
          }
        },
      },
    ]);
  };

  const handleCompareItems = async () => {
    if (selectedIndices.size < 2) return;

    const selectedItems = Array.from(selectedIndices).map(
      index => items[index],
    );

    setCompareModalItems(selectedItems);
    setShowCompareModal(true);
    // Exit selection mode after starting comparison
    setIsSelectionMode(false);
    setSelectedIndices(new Set());
  };

  const toggleSelectionMode = useCallback(() => {
    setIsSelectionMode(prev => {
      const newMode = !prev;
      if (!newMode) {
        setSelectedIndices(new Set());
      }
      return newMode;
    });
  }, []);

  const toggleItemSelection = useCallback((index: number) => {
    setSelectedIndices(prev => {
      const newSet = new Set(prev);
      if (newSet.has(index)) {
        newSet.delete(index);
      } else {
        newSet.add(index);
      }
      return newSet;
    });
  }, []);

  const handleBulkDelete = async () => {
    if (selectedIndices.size === 0) return;

    Alert.alert(
      '삭제 확인',
      config.bulkDeleteConfirmMessage(selectedIndices.size),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            try {
              const stored = await AsyncStorage.getItem(config.storageKey);
              const parsed = stored ? JSON.parse(stored) : [];
              const updated = parsed.filter(
                (_: AnalysisItem, i: number) => !selectedIndices.has(i),
              );
              await AsyncStorage.setItem(
                config.storageKey,
                JSON.stringify(updated),
              );
              setItems(updated);
              setIsSelectionMode(false);
              setSelectedIndices(new Set());
              console.log(
                `[${config.logPrefix}] Bulk deleted:`,
                selectedIndices.size,
                'items',
              );
            } catch (error) {
              console.error(
                `[${config.logPrefix}] Failed to bulk delete:`,
                error,
              );
            }
          },
        },
      ],
    );
  };

  // Reset selection mode when items change (e.g., after bulk delete)
  useEffect(() => {
    if (isSelectionMode && items.length === 0) {
      setIsSelectionMode(false);
      setSelectedIndices(new Set());
    }
  }, [items.length, isSelectionMode]);

  return {
    items,
    loading,
    refreshing,
    isSelectionMode,
    selectedIndices,
    loadData,
    onRefresh,
    handleItemPress,
    handleDelete,
    toggleSelectionMode,
    toggleItemSelection,
    handleBulkDelete,
    handleCompareItems,
    setItems,
    navigation,
    showCompareModal,
    compareModalItems,
    setShowCompareModal,
  };
}
