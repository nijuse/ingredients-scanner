import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { baseStyles, spacing } from '@/theme/styles';

export default function SplashView() {
  return (
    <View style={styles.container}>
      <View style={styles.brandMark}>
        <Text style={styles.brandMarkText}>i</Text>
      </View>
      <Text style={styles.title}>INGREDIENT SCANNER</Text>
      <Text style={styles.subtitle}>이거 먹어도 될까 말까?</Text>
      <ActivityIndicator
        accessibilityLabel="앱을 불러오는 중"
        color="#d8f36a"
        size="small"
        style={styles.loader}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Use baseStyles.screenContainerDark but override alignItems/justifyContent for centering
  container: {
    ...baseStyles.screenContainerDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMark: {
    width: 56,
    height: 56,
    borderRadius: spacing.borderRadius.md,
    backgroundColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMarkText: {
    color: '#101714',
    fontSize: 34,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  title: {
    color: '#f4f6ef',
    fontSize: 17,
    fontWeight: '800',
    marginTop: spacing.sectionGap,
  },
  subtitle: {
    color: '#9ba59f',
    fontSize: 13,
    marginTop: spacing.smallGap,
  },
  loader: {
    marginTop: 25,
  },
});
