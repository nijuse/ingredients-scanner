// Jest setup file - runs before each test suite
// Import polyfills first to provide Web APIs for the ai package
import './src/polyfills';

// Mock AsyncStorage for tests
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

// Silence console.warn/error in tests unless explicitly testing them
const originalWarn = console.warn;
const originalError = console.error;

beforeAll(() => {
  console.warn = (...args) => {
    if (args[0]?.includes?.('[AI Parser]')) return;
    originalWarn.apply(console, args);
  };
  console.error = (...args) => {
    if (args[0]?.includes?.('[AI Parser]')) return;
    originalError.apply(console, args);
  };
});

afterAll(() => {
  console.warn = originalWarn;
  console.error = originalError;
});