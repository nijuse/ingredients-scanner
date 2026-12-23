import { create } from 'zustand';
import type { CameraDevice, CameraFrameOutput } from 'react-native-vision-camera';

interface CameraState {
  // State
  cameraHasPermission: boolean;
  cameraDevice: CameraDevice | undefined;
  cameraFrameOutput: CameraFrameOutput | null;

  // Simple actions
  setCameraHasPermission: (hasPermission: boolean) => void;
  setCameraDevice: (device: CameraDevice | undefined) => void;
  setCameraFrameOutput: (frameOutput: CameraFrameOutput | null) => void;

  // UI actions
  onRequestPermission: () => void;
}

export const useCameraStore = create<CameraState>()(
  (set, _get) => ({
    // Initial state
    cameraHasPermission: false,
    cameraDevice: undefined,
    cameraFrameOutput: null,

    // Camera setters
    setCameraHasPermission: (hasPermission: boolean) =>
      set({ cameraHasPermission: hasPermission }),
    setCameraDevice: (device: CameraDevice | undefined) =>
      set({ cameraDevice: device }),
    setCameraFrameOutput: (frameOutput: CameraFrameOutput | null) =>
      set({ cameraFrameOutput: frameOutput }),

    // UI actions
    onRequestPermission: () => {
      // Actual permission handling is done by useScanController hook
      // This is a placeholder for the store interface
    },
  }),
);

// Selectors
export const useCameraHasPermission = () => useCameraStore(state => state.cameraHasPermission);
export const useCameraDevice = () => useCameraStore(state => state.cameraDevice);
export const useCameraFrameOutput = () => useCameraStore(state => state.cameraFrameOutput);
export const useCameraActions = () =>
  useCameraStore(state => ({
    setCameraHasPermission: state.setCameraHasPermission,
    setCameraDevice: state.setCameraDevice,
    setCameraFrameOutput: state.setCameraFrameOutput,
    onRequestPermission: state.onRequestPermission,
  }));