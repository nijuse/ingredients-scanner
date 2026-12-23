import { create } from 'zustand';

interface UIState {
  // State
  showProductNameModal: boolean;
  productNameInput: string;
  productName: string;
  analysisId: string;
  showConfirmModal: boolean;
  cameFromList: boolean;

  // Simple actions
  setShowProductNameModal: (show: boolean) => void;
  setProductNameInput: (input: string) => void;
  setProductName: (name: string) => void;
  setAnalysisId: (id: string) => void;
  setShowConfirmModal: (show: boolean) => void;
  setCameFromList: (value: boolean) => void;

  // UI actions (simple ones that don't need cross-store access)
  onConfirmProductName: () => void;
  onCancelProductName: () => void;
  onConfirmSaveAndExit: () => void;
  onCancelSaveConfirm: () => void;
}

export const useUIStore = create<UIState>()(
  (set, _get) => ({
    // Initial state
    showProductNameModal: false,
    productNameInput: '',
    productName: '',
    analysisId: '',
    showConfirmModal: false,
    cameFromList: false,

    // Simple setters
    setShowProductNameModal: show => set({ showProductNameModal: show }),
    setProductNameInput: input => set({ productNameInput: input }),
    setProductName: (name: string) => set({ productName: name }),
    setAnalysisId: (id: string) => set({ analysisId: id }),
    setShowConfirmModal: (show: boolean) => set({ showConfirmModal: show }),
    setCameFromList: (value: boolean) => set({ cameFromList: value }),

    // UI actions - these need cross-store access, so they're implemented in the combined store
    // Here we just provide the interface
    onConfirmProductName: () => {
      // Implementation in combined store
      console.warn('[UIStore] onConfirmProductName called - use combined store');
    },

    onCancelProductName: () => {
      // Implementation in combined store
      console.warn('[UIStore] onCancelProductName called - use combined store');
    },

    onConfirmSaveAndExit: () => {
      set({ showConfirmModal: false });
    },

    onCancelSaveConfirm: () => {
      set({ showConfirmModal: false });
    },
  }),
);

// Selectors
export const useShowProductNameModal = () => useUIStore(state => state.showProductNameModal);
export const useProductNameInput = () => useUIStore(state => state.productNameInput);
export const useProductName = () => useUIStore(state => state.productName);
export const useAnalysisId = () => useUIStore(state => state.analysisId);
export const useShowConfirmModal = () => useUIStore(state => state.showConfirmModal);
export const useCameFromList = () => useUIStore(state => state.cameFromList);
export const useUIActions = () =>
  useUIStore(state => ({
    setShowProductNameModal: state.setShowProductNameModal,
    setProductNameInput: state.setProductNameInput,
    setProductName: state.setProductName,
    setAnalysisId: state.setAnalysisId,
    setShowConfirmModal: state.setShowConfirmModal,
    setCameFromList: state.setCameFromList,
    onConfirmProductName: state.onConfirmProductName,
    onCancelProductName: state.onCancelProductName,
    onConfirmSaveAndExit: state.onConfirmSaveAndExit,
    onCancelSaveConfirm: state.onCancelSaveConfirm,
  }));