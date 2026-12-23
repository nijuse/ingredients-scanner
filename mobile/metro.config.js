const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname);

const config = {
  transformer: {
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: true,
        inlineRequires: true,
      },
    }),
    unstable_allowRequireContext: true,
  },
  // Ensure ESM packages are properly transformed
  resolver: {
    unstable_enablePackageExports: true,
  },
  // Transform these ESM packages from node_modules (don't skip them)
  transformIgnorePatterns: [
    'node_modules/(?!(?:@ungap|web-streams-polyfill|fast-text-encoding|@google|protobufjs)/)',
  ],
};

module.exports = mergeConfig(defaultConfig, config);
