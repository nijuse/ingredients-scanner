import React, { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';

/** Material Icons names used in the app */
type MaterialIconName =
  | 'home'
  | 'bookmark'
  | 'bookmark-border'
  | 'history'
  | 'arrow-back'
  | 'checklist'
  | 'check'
  | 'delete'
  | 'check-circle'
  | 'remove-circle'
  | 'close'
  | 'chevron-right'
  | 'list'
  | 'warning'
  | 'info'
  | 'error'
  | 'refresh'
  | 'download'
  | 'file-download'
  | 'more-vert'
  | 'share'
  | 'settings';

/** Slot-based Header for extensibility */
type HeaderSlotProps = {
  /** Left slot - typically back button or brand mark */
  left?: ReactNode;
  /** Center slot - typically title */
  center?: ReactNode;
  /** Right slot - typically action buttons */
  right?: ReactNode;
};

/** Legacy props for backward compatibility */
type HeaderLegacyProps = {
  onPressHome?: () => void;
  onPressBack?: () => void;
  onPressRight?: () => void;
  title?: string;
};

type HeaderProps = HeaderSlotProps & HeaderLegacyProps;

function DefaultLeft({
  onPressHome,
  onPressBack,
}: Pick<HeaderLegacyProps, 'onPressHome' | 'onPressBack'>) {
  if (onPressBack) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로 가기"
        onPress={onPressBack}
        style={styles.backButton}
      >
        <Icon name="arrow-back" size={24} color="#f4f6ef" />
      </Pressable>
    );
  }
  if (!onPressHome) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="홈으로"
      onPress={onPressHome}
      style={styles.homeButton}
    >
      <View style={styles.brandMark}>
        <Text style={styles.brandMarkText}>i</Text>
      </View>
    </Pressable>
  );
}

function DefaultCenter({ title }: Pick<HeaderLegacyProps, 'title'>) {
  return (
    <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
      {title ?? 'INGREDIENT SCANNER'}
    </Text>
  );
}

function DefaultRight({
  onPressRight,
}: Pick<HeaderLegacyProps, 'onPressRight'>) {
  if (onPressRight) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="더보기"
        onPress={onPressRight}
        style={styles.downloadButton}
      >
        <Icon name="more-vert" size={24} color="#f4f6ef" />
      </Pressable>
    );
  }
  return <View style={styles.headerSpacer} />;
}

export default function Header({
  left,
  center,
  right,
  onPressHome,
  onPressBack,
  onPressRight,
  title,
}: HeaderProps) {
  const hasSlotProps =
    left !== undefined || center !== undefined || right !== undefined;

  // If using new slot API, don't render legacy defaults unless explicitly provided
  // For slot props that are explicitly undefined, fall back to legacy defaults
  const renderLeft = hasSlotProps ? (
    left ?? <DefaultLeft onPressHome={onPressHome} onPressBack={onPressBack} />
  ) : (
    <DefaultLeft onPressHome={onPressHome} onPressBack={onPressBack} />
  );
  const renderCenter = hasSlotProps ? (
    center ?? <DefaultCenter title={title} />
  ) : (
    <DefaultCenter title={title} />
  );
  const renderRight = hasSlotProps ? (
    right ?? <DefaultRight onPressRight={onPressRight} />
  ) : (
    <DefaultRight onPressRight={onPressRight} />
  );

  return (
    <View style={styles.header}>
      <View style={styles.leftSlot}>{renderLeft}</View>
      <View style={styles.centerSlot}>{renderCenter}</View>
      <View style={styles.rightSlot}>{renderRight}</View>
    </View>
  );
}

export const styles = StyleSheet.create({
  header: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  leftSlot: {
    flex: 0,
    minWidth: 44,
  },
  centerSlot: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  rightSlot: {
    flex: 0,
    minWidth: 44,
    alignItems: 'flex-end',
  },
  backButton: {
    padding: 8,
    backgroundColor: 'transparent',
  },
  homeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  brandMarkText: {
    color: '#101714',
    fontSize: 20,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  headerTitle: {
    color: '#f4f6ef',
    fontSize: 20,
    fontWeight: '800',
  },
  headerSpacer: {
    width: 40,
  },
  downloadButton: {
    padding: 8,
    backgroundColor: 'transparent',
  },
  textButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'transparent',
  },
  textButtonLabel: {
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '700',
  },
  liveBadge: {
    height: 27,
    borderRadius: 14,
    backgroundColor: '#202a24',
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#d8f36a',
  },
  liveText: {
    color: '#d8f36a',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
});

/** Convenience components for common header configurations */
export const HeaderLeft = {
  BackButton: ({ onPress }: { onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="뒤로 가기"
      onPress={onPress}
      style={styles.backButton}
    >
      <Icon name="arrow-back" size={24} color="#f4f6ef" />
    </Pressable>
  ),
  HomeButton: ({ onPress }: { onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="홈으로"
      onPress={onPress}
      style={styles.homeButton}
    >
      <View style={styles.brandMark}>
        <Text style={styles.brandMarkText}>i</Text>
      </View>
    </Pressable>
  ),
};

export const HeaderCenter = {
  Title: ({ title = 'INGREDIENT SCANNER' }: { title?: string }) => (
    <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail">
      {title}
    </Text>
  ),
};

export const HeaderRight = {
  /** Download results button */
  DownloadButton: ({ onPress }: { onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="분석 결과 저장"
      onPress={onPress}
      style={styles.downloadButton}
    >
      <Icon name="file-download" size={24} color="#f4f6ef" />
    </Pressable>
  ),
  /** Generic action button with customizable icon and label */
  ActionButton: ({
    onPress,
    iconName = 'more-vert',
    accessibilityLabel = '액션',
    color = '#f4f6ef',
    size = 24,
    style,
  }: {
    onPress: () => void;
    iconName?: MaterialIconName;
    accessibilityLabel?: string;
    color?: string;
    size?: number;
    style?: typeof styles.downloadButton;
  }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.downloadButton, style]}
    >
      <Icon name={iconName} size={size} color={color} />
    </Pressable>
  ),
  /** Text-based action button */
  TextButton: ({
    onPress,
    label,
    accessibilityLabel,
    style,
  }: {
    onPress: () => void;
    label: string;
    accessibilityLabel?: string;
    style?: typeof styles.textButton;
  }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={[styles.textButton, style]}
    >
      <Text style={styles.textButtonLabel}>{label}</Text>
    </Pressable>
  ),
  /** Close button (X icon) */
  CloseButton: ({ onPress }: { onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="닫기"
      onPress={onPress}
      style={styles.downloadButton}
    >
      <Icon name="close" size={24} color="#f4f6ef" />
    </Pressable>
  ),
  /** Share button */
  ShareButton: ({ onPress }: { onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="공유"
      onPress={onPress}
      style={styles.downloadButton}
    >
      <Icon name="share" size={24} color="#f4f6ef" />
    </Pressable>
  ),
  /** Settings/gear button */
  SettingsButton: ({ onPress }: { onPress: () => void }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="설정"
      onPress={onPress}
      style={styles.downloadButton}
    >
      <Icon name="settings" size={24} color="#f4f6ef" />
    </Pressable>
  ),
  Spacer: () => <View style={styles.headerSpacer} />,
};
