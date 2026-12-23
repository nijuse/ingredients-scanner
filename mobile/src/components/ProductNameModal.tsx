import React, { useRef, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  Alert,
} from 'react-native';

type ProductNameModalProps = {
  visible: boolean;
  value: string;
  onChangeText: (value: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  checkDuplicate?: (
    name: string,
  ) => Promise<{ isDuplicate: boolean; source: 'recent' | 'saved' | 'both' }>;
  required?: boolean;
};

export default function ProductNameModal({
  visible,
  value,
  onChangeText,
  onConfirm,
  onCancel,
  checkDuplicate,
  required = false,
}: ProductNameModalProps) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const focusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      focusTimeoutRef.current = setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    }
    return () => {
      if (focusTimeoutRef.current) {
        clearTimeout(focusTimeoutRef.current);
        focusTimeoutRef.current = null;
      }
    };
  }, [visible]);

  const handleConfirm = async () => {
    const trimmedValue = value.trim();

    // 필수 입력 검증
    if (required && !trimmedValue) {
      setError('제품명을 입력해 주세요.');
      return;
    }

    // 빈 값이고 필수가 아니면 그대로 진행 (기존 동작 유지)
    if (!trimmedValue) {
      onConfirm();
      return;
    }

    setError(null);
    // 중복 체크 함수가 있으면 실행
    if (checkDuplicate) {
      setIsChecking(true);
      try {
        const { isDuplicate, source } = await checkDuplicate(trimmedValue);
        if (isDuplicate) {
          let message = '';
          if (source === 'both') {
            message =
              '이미 최근 분석 기록과 저장된 목록에 같은 제품명이 있습니다.\n제품명을 이대로 입력하시겠습니까?';
          } else if (source === 'recent') {
            message =
              '이미 최근 분석 기록에 같은 제품명이 있습니다.\n제품명을 이대로 입력하시겠습니까?';
          } else if (source === 'saved') {
            message =
              '이미 저장된 목록에 같은 제품명이 있습니다.\n제품명을 이대로 입력하시겠습니까?';
          }

          Alert.alert(
            '중복 제품명',
            message,
            [
              { text: '취소', style: 'cancel' },
              { text: '확인', onPress: onConfirm },
            ],
            { cancelable: false },
          );
          setIsChecking(false);
          return;
        }
      } catch (error) {
        console.error('[ProductNameModal] Duplicate check error:', error);
      }
      setIsChecking(false);
    }

    onConfirm();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.title}>제품명 입력</Text>
          </View>
          <Text style={styles.message}>
            스캔된 제품의 이름을 입력해 주세요.
          </Text>
          <TextInput
            ref={inputRef}
            style={[styles.textInput, error && styles.textInputError]}
            value={value}
            onChangeText={text => {
              onChangeText(text);
              if (error) setError(null);
            }}
            placeholder="제품명 (예: 오리온 초코파이)"
            placeholderTextColor="#77847a"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={50}
          />
          {error && <Text style={styles.errorText}>{error}</Text>}
          <View style={styles.buttons}>
            <Pressable
              style={({ pressed }) => [
                styles.cancelButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel="취소"
              disabled={isChecking}
            >
              <Text style={styles.cancelButtonText}>취소</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.confirmButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={handleConfirm}
              accessibilityRole="button"
              accessibilityLabel="확인"
              disabled={isChecking}
            >
              <Text style={styles.confirmButtonText}>
                {isChecking ? '확인 중...' : '확인'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  container: {
    width: '100%',
    backgroundColor: '#1a241e',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#2a3830',
  },
  header: {
    marginBottom: 16,
  },
  title: {
    color: '#f4f6ef',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: '#9ba79e',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  textInput: {
    backgroundColor: '#101714',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2a3830',
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 20,
  },
  textInputError: {
    borderColor: '#ff6b6b',
    borderWidth: 2,
  },
  errorText: {
    color: '#ff6b6b',
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 16,
    textAlign: 'center',
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelButton: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButton: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },
  cancelButtonText: {
    color: '#d8f36a',
    fontSize: 15,
    fontWeight: '800',
  },
  confirmButtonText: {
    color: '#101714',
    fontSize: 15,
    fontWeight: '800',
  },
});
