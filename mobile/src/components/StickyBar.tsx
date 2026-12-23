import React from 'react';
import { StyleSheet, Pressable, View } from 'react-native';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';

type StickyBarProps = {
  onPressHome: () => void;
  onPressSavedList: () => void;
  onPressRecentHistory: () => void;
};

export default function StickyBar({
  onPressHome,
  onPressSavedList,
  onPressRecentHistory,
}: StickyBarProps) {
  return (
    <View style={styles.stickyBar}>
      <Pressable
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="홈"
        onPress={onPressHome}
      >
        <Icon name="home" size={28} color="#d8f36a" />
      </Pressable>
      <Pressable
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="스캔"
        onPress={onPressHome}
      >
        <Icon name="camera" size={28} color="#d8f36a" />
      </Pressable>
      <Pressable
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="저장된 목록"
        onPress={onPressSavedList}
      >
        <Icon name="bookmark" size={28} color="#d8f36a" />
      </Pressable>
      <Pressable
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="최근 분석"
        onPress={onPressRecentHistory}
      >
        <Icon name="history" size={28} color="#d8f36a" />
      </Pressable>
    </View>
  );
}

export const styles = StyleSheet.create({
  stickyBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: '#101714',
  },
  iconButton: {
    padding: 10,
  },
});