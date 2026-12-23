module.exports = {
  preset: '@react-native/jest-preset',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  transformIgnorePatterns: [
    'node_modules/(?!(?:@react-native|react-native|metro|babel|@workflow|@ungap|web-streams-polyfill|fast-text-encoding)/)',
  ],
};
