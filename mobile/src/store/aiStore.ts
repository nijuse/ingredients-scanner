import { create } from 'zustand';
import { clearAICache } from '@/utils/aiIngredientParser';

type AIStatus = 'idle' | 'refining' | 'complete' | 'fallback' | 'error';

interface AIState {
  // State
  aiStatus: AIStatus;
  aiErrorMessage: string;
  reviewedUncertain: string[];

  // Simple actions
  setAIStatus: (status: AIStatus) => void;
  setAIErrorMessage: (message: string) => void;
  setReviewedUncertain: (items: string[]) => void;
  clearAICache: () => Promise<void>;

  // UI actions
  onDismissAIError: () => void;
}

export const useAIStore = create<AIState>()(
  (set, _get) => ({
    // Initial state
    aiStatus: 'idle',
    aiErrorMessage: '',
    reviewedUncertain: [],

    // Simple setters
    setAIStatus: status => set({ aiStatus: status }),
    setAIErrorMessage: (message: string) => set({ aiErrorMessage: message }),
    setReviewedUncertain: (items: string[]) => set({ reviewedUncertain: items }),
    clearAICache: async () => {
      await clearAICache();
      console.log('[Store] AI cache cleared');
    },

    // UI actions
    onDismissAIError: () => {
      set({ aiStatus: 'fallback', aiErrorMessage: '' });
    },
  }),
);

// Selectors
export const useAIStatus = () => useAIStore(state => state.aiStatus);
export const useAIErrorMessage = () => useAIStore(state => state.aiErrorMessage);
export const useReviewedUncertain = () => useAIStore(state => state.reviewedUncertain);
export const useAIActions = () =>
  useAIStore(state => ({
    setAIStatus: state.setAIStatus,
    setAIErrorMessage: state.setAIErrorMessage,
    setReviewedUncertain: state.setReviewedUncertain,
    clearAICache: state.clearAICache,
    onDismissAIError: state.onDismissAIError,
  }));