import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface SplashState {
  // State
  showSplash: boolean;

  // Simple actions
  setShowSplash: (show: boolean) => void;
}

export const useSplashStore = create<SplashState>()(
  persist(
    (set) => ({
      // Initial state
      showSplash: true,

      // Simple setter
      setShowSplash: show => set({ showSplash: show }),
    }),
    {
      name: 'splash-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: state => ({
        showSplash: state.showSplash,
      }),
    },
  ),
);

// Selectors
export const useShowSplash = () => useSplashStore(state => state.showSplash);
export const useSplashActions = () =>
  useSplashStore(state => ({
    setShowSplash: state.setShowSplash,
  }));