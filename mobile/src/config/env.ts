import { Platform } from 'react-native';

const API_HOST = Platform.select({
  android: 'http://10.0.2.2:3000',
  ios: 'http://192.168.200.90:3000',
  default: 'http://192.168.200.90:3000',
});

export const API_BASE_URL = API_HOST;
