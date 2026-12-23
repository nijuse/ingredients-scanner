import { useEffect, useCallback } from 'react';
import { useAppStore } from '@/store';

/**
 * Hook to initialize and request all necessary permissions at app startup.
 * Currently handles camera permission initialization (photo library is handled by react-native-image-picker on-demand).
 */
export function usePermissions() {
  const cameraHasPermission = useAppStore(state => state.cameraHasPermission);

  // Request camera permission using react-native-vision-camera's built-in handling
  // This is a placeholder - actual camera permission is handled by useCameraPermission in useScanController
  const requestCameraPermission = useCallback(async () => {
    // Camera permission is handled by react-native-vision-camera's useCameraPermission hook
    // which is used in useScanController. We just ensure the store is synced.
    // The actual request happens in useScanController's useEffect.
    return cameraHasPermission;
  }, [cameraHasPermission]);

  // Initialize all permissions
  const initializePermissions = useCallback(async () => {
    // Camera permission will be requested by useScanController when ScannerView mounts
    // We just log the current state
    console.log('[Permissions] Initialized. Camera:', cameraHasPermission);

    // Note: Photo library permission is handled automatically by react-native-image-picker
    // when the user taps "원재료 사진 업로드" button in ScannerView
  }, [cameraHasPermission]);

  // Run permission initialization once on mount
  useEffect(() => {
    initializePermissions();
  }, [initializePermissions]);

  return {
    requestCameraPermission,
    initializePermissions,
  };
}