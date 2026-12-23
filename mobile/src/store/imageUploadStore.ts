import { create } from 'zustand';

interface ImageUploadState {
  // State
  isProcessingImage: boolean;

  // Simple actions
  setIsProcessingImage: (processing: boolean) => void;
}

export const useImageUploadStore = create<ImageUploadState>()(
  (set) => ({
    // Initial state
    isProcessingImage: false,

    // Simple setters
    setIsProcessingImage: (processing: boolean) => set({ isProcessingImage: processing }),
  }),
);

// Selectors
export const useIsProcessingImage = () => useImageUploadStore(state => state.isProcessingImage);
export const useImageUploadActions = () =>
  useImageUploadStore(state => ({
    setIsProcessingImage: state.setIsProcessingImage,
  }));