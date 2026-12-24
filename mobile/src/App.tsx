import React, { useEffect } from 'react';
import { StatusBar, StyleSheet, View, ActivityIndicator } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AppNavigator from '@/navigation/AppNavigator';
import { useAppStore } from '@/store/index';
import { usePermissions } from '@/hooks/usePermissions';
import { healthService } from './services/api/health.service';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const showSplash = useAppStore(store => store.showSplash);
  const setShowSplash = useAppStore(store => store.setShowSplash);
  const aiStatus = useAppStore(store => store.aiStatus);

  // Initialize permissions when app starts (after splash)
  const { initializePermissions } = usePermissions();

  useEffect(() => {
    const checkServer = async () => {
      try {
        const result = await healthService.check();

        console.log('서버 연결 성공:', result);
      } catch (error) {
        console.error('서버 연결 실패:', error);
      }
    };

    checkServer();
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => setShowSplash(false), 1000);
    return () => clearTimeout(timeout);
  }, [setShowSplash]);

  // Initialize permissions after splash screen
  useEffect(() => {
    if (!showSplash) {
      initializePermissions();
    }
  }, [showSplash, initializePermissions]);

  if (showSplash) {
    return (
      <View style={styles.splashContainer}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#d8f36a" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppNavigator />

      {/* Global AI Loading Overlay */}
      {aiStatus === 'refining' && (
        <View style={styles.loadingOverlay} pointerEvents="box-none">
          <ActivityIndicator
            style={styles.loadingContainer}
            pointerEvents="auto"
            size="large"
            color="#d8f36a"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#101714',
  },
  splashContainer: {
    flex: 1,
    backgroundColor: '#101714',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingContainer: {
    alignItems: 'center',
    gap: 16,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(16, 23, 20, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
});

export default App;
