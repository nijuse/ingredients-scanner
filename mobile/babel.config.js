module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    [
      'module-resolver',
      {
        root: ['./'],
        alias: {
          '@': './src',
        },
      },
    ],
    [
      'module:react-native-dotenv',
      { moduleName: 'react-native-dotenv', allowUndefined: true },
    ],
    'react-native-worklets/plugin',
  ],
};
