import { create } from 'zustand';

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

  // UI actions
  onDismissAIError: () => void;
}

export const useAIStore = create<AIState>()(set => ({
  // Initial state
  aiStatus: 'idle',
  aiErrorMessage: '',
  reviewedUncertain: [],

  // Simple setters
  setAIStatus: status => set({ aiStatus: status }),
  setAIErrorMessage: message => set({ aiErrorMessage: message }),
  setReviewedUncertain: items => set({ reviewedUncertain: items }),

  // UI actions
  onDismissAIError: () => {
    set({ aiStatus: 'fallback', aiErrorMessage: '' });
  },
}));

// Selectors
export const useAIStatus = () => useAIStore(state => state.aiStatus);
export const useAIErrorMessage = () =>
  useAIStore(state => state.aiErrorMessage);
export const useReviewedUncertain = () =>
  useAIStore(state => state.reviewedUncertain);

export const useAIActions = () =>
  useAIStore(state => ({
    setAIStatus: state.setAIStatus,
    setAIErrorMessage: state.setAIErrorMessage,
    setReviewedUncertain: state.setReviewedUncertain,
    onDismissAIError: state.onDismissAIError,
  }));
