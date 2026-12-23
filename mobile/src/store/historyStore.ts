import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ParsedLabel } from '@/utils/labelParser';

export interface AnalysisItem {
  analysisId?: string;
  productName: string;
  result: ParsedLabel;
  savedAt: string;
}

// Using a simple object with functions (not a Zustand store since no local state)
export const historyStore = {
  // 중복 제품명 확인 (recentAnalyses, savedAnalyses 모두 확인)
  checkDuplicateProductName: async (name: string) => {
    const trimmedName = name.trim().toLowerCase();
    if (!trimmedName) {
      return { isDuplicate: false, source: 'recent' as const };
    }

    try {
      const [recentResult, savedResult] = await Promise.all([
        AsyncStorage.getItem('recentAnalyses'),
        AsyncStorage.getItem('savedAnalyses'),
      ]);

      const recent = recentResult ? JSON.parse(recentResult) : [];
      const saved = savedResult ? JSON.parse(savedResult) : [];

      const recentHasDuplicate = recent.some(
        (item: AnalysisItem) => item.productName.trim().toLowerCase() === trimmedName,
      );
      const savedHasDuplicate = saved.some(
        (item: AnalysisItem) => item.productName.trim().toLowerCase() === trimmedName,
      );

      if (recentHasDuplicate && savedHasDuplicate) {
        return { isDuplicate: true, source: 'both' as const };
      } else if (recentHasDuplicate) {
        return { isDuplicate: true, source: 'recent' as const };
      } else if (savedHasDuplicate) {
        return { isDuplicate: true, source: 'saved' as const };
      }

      return { isDuplicate: false, source: 'recent' as const };
    } catch (error) {
      console.error('[HistoryStore] Failed to check duplicate product name:', error);
      return { isDuplicate: false, source: 'recent' as const };
    }
  },

  // 현재 분석 ID가 저장목록에 있는지 확인
  checkIfAlreadySaved: async (analysisId: string) => {
    if (!analysisId) {
      return false;
    }

    try {
      const savedResult = await AsyncStorage.getItem('savedAnalyses');
      const saved = savedResult ? JSON.parse(savedResult) : [];

      return saved.some((item: AnalysisItem) => item.analysisId === analysisId);
    } catch (error) {
      console.error('[HistoryStore] Failed to check if already saved:', error);
      return false;
    }
  },

  // 현재 분석 ID가 저장목록에 있는지 확인 (뒤로가기 시 저장 모달 방지용)
  checkIfAlreadySavedById: async (analysisId: string) => {
    if (!analysisId) {
      return false;
    }

    try {
      const savedResult = await AsyncStorage.getItem('savedAnalyses');
      const saved = savedResult ? JSON.parse(savedResult) : [];

      return saved.some((item: AnalysisItem) => item.analysisId === analysisId);
    } catch (error) {
      console.error('[HistoryStore] Failed to check if already saved by ID:', error);
      return false;
    }
  },

  // Save to recent analyses
  saveToRecentAnalyses: async (item: AnalysisItem) => {
    try {
      const existing = await AsyncStorage.getItem('recentAnalyses');
      const recent = existing ? JSON.parse(existing) : [];
      recent.unshift(item);
      // 최대 50개까지만 유지
      if (recent.length > 50) recent.length = 50;
      await AsyncStorage.setItem('recentAnalyses', JSON.stringify(recent));
      console.log('[HistoryStore] Saved to recentAnalyses:', item);
    } catch (error) {
      console.error('[HistoryStore] Failed to save to recentAnalyses:', error);
    }
  },

  // Save to saved analyses
  saveToSavedAnalyses: async (item: AnalysisItem) => {
    try {
      const existing = await AsyncStorage.getItem('savedAnalyses');
      const saved = existing ? JSON.parse(existing) : [];
      saved.unshift(item);
      await AsyncStorage.setItem('savedAnalyses', JSON.stringify(saved));
      console.log('[HistoryStore] Saved to savedAnalyses:', item);
    } catch (error) {
      console.error('[HistoryStore] Failed to save to savedAnalyses:', error);
    }
  },

  // Update existing saved analysis by analysisId
  updateSavedAnalysis: async (analysisId: string, updatedItem: Partial<AnalysisItem>) => {
    if (!analysisId) {
      console.warn('[HistoryStore] Cannot update: analysisId is empty');
      return false;
    }
    try {
      const existing = await AsyncStorage.getItem('savedAnalyses');
      const saved = existing ? JSON.parse(existing) : [];
      const index = saved.findIndex((item: AnalysisItem) => item.analysisId === analysisId);
      if (index === -1) {
        console.warn('[HistoryStore] Item not found for update:', analysisId);
        return false;
      }
      // Merge updated fields with existing item, update savedAt to now
      const updated = { ...saved[index], ...updatedItem, savedAt: new Date().toISOString() };
      // Remove from current position and add to top (like a new save)
      saved.splice(index, 1);
      saved.unshift(updated);
      await AsyncStorage.setItem('savedAnalyses', JSON.stringify(saved));
      console.log('[HistoryStore] Updated and moved to top savedAnalyses:', updated);
      return true;
    } catch (error) {
      console.error('[HistoryStore] Failed to update savedAnalyses:', error);
      return false;
    }
  },
};

export const useHistoryStore = () => historyStore;
export const useHistoryActions = () => historyStore;