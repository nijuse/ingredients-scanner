This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

> **Note**: Make sure you have completed the [Set Up Your Environment](https://reactnative.dev/docs/set-up-your-environment) guide before proceeding.

## Step 1: Start Metro

First, you will need to run **Metro**, the JavaScript build tool for React Native.

To start the Metro dev server, run the following command from the root of your React Native project:

```sh
# Using npm
npm start

# OR using Yarn
yarn start
```

## Step 2: Build and run your app

With Metro running, open a new terminal window/pane from the root of your React Native project, and use one of the following commands to build and run your Android or iOS app:

### Android

```sh
# Using npm
npm run android

# OR using Yarn
yarn android
```

### iOS

For iOS, remember to install CocoaPods dependencies (this only needs to be run on first clone or after updating native deps).

The first time you create a new project, run the Ruby bundler to install CocoaPods itself:

```sh
bundle install
```

Then, and every time you update your native dependencies, run:

```sh
bundle exec pod install
```

For more information, please visit [CocoaPods Getting Started guide](https://guides.cocoapods.org/using/getting-started.html).

```sh
# Using npm
npm run ios

# OR using Yarn
yarn ios
```

If everything is set up correctly, you should see your new app running in the Android Emulator, iOS Simulator, or your connected device.

This is one way to run your app — you can also build it directly from Android Studio or Xcode.

## Step 3: Modify your app

Now that you have successfully run the app, let's make changes!

Open `App.tsx` in your text editor of choice and make some changes. When you save, your app will automatically update and reflect these changes — this is powered by [Fast Refresh](https://reactnative.dev/docs/fast-refresh).

When you want to forcefully reload, for example to reset the state of your app, you can perform a full reload:

- **Android**: Press the <kbd>R</kbd> key twice or select **"Reload"** from the **Dev Menu**, accessed via <kbd>Ctrl</kbd> + <kbd>M</kbd> (Windows/Linux) or <kbd>Cmd ⌘</kbd> + <kbd>M</kbd> (macOS).
- **iOS**: Press <kbd>R</kbd> in iOS Simulator.

## Congratulations! :tada:

You've successfully run and modified your React Native App. :partying_face:

### Now what?

- If you want to add this new React Native code to an existing application, check out the [Integration guide](https://reactnative.dev/docs/integration-with-existing-apps).
- If you're curious to learn more about React Native, check out the [docs](https://reactnative.dev/docs/getting-started).

# Troubleshooting

If you're having issues getting the above steps to work, see the [Troubleshooting](https://reactnative.dev/docs/troubleshooting) page.

# Learn More

To learn more about React Native, take a look at the following resources:

- [React Native Website](https://reactnative.dev) - learn more about React Native.
- [Getting Started](https://reactnative.dev/docs/environment-setup) - an **overview** of React Native and how setup your environment.
- [Learn the Basics](https://reactnative.dev/docs/getting-started) - a **guided tour** of the React Native **basics**.
- [Blog](https://reactnative.dev/blog) - read the latest official React Native **Blog** posts.
- [`@facebook/react-native`](https://github.com/facebook/react-native) - the Open Source; GitHub **repository** for React Native.

---

## AI-Powered Ingredient Refinement (Optional)

The app includes an optional AI refinement layer that uses the xAI Grok API to improve ingredient extraction accuracy from OCR results.

### Features

- Normalizes ingredient names (spacing, parentheses, OCR errors)
- Filters out non-ingredient text (manufacturer info, allergens warnings, etc.)
- Handles complex nested ingredient lists
- Caches results to minimize API calls
- Graceful fallback to rule-based parsing when AI is unavailable

### Setup

1. **Create the local environment file:**

   ```bash
   cp .env.example .env
   ```

2. **Create an xAI API key** in the [xAI console](https://console.x.ai/).

3. **Configure `.env`:**

   ```env
   AI_PROVIDER=grok
   AI_BASE_URL=https://api.x.ai/v1
   AI_API_KEY=your_ai_api_key_here
   AI_MODEL=gemini-3.5-flash-lite
   AI_ENABLED=true
   ```

   Choose a model available to your xAI API account. Existing `.env` files using `AI_API_KEY` remain supported, but `AI_API_KEY` is the documented variable. `AI_PROVIDER=mock` is available to test without making an API request.

4. **Install dependencies and restart Metro after changing `.env`:**

   ```bash
   bun install
   bun start --reset-cache
   ```

   The Babel plugin embeds `.env` values in the mobile app bundle, including the API key. Use direct API calls only for local development. For a released app, route requests through an authenticated backend and keep the key on the server.

### Configuration Options

| Variable               | Default                 | Description                               |
| ---------------------- | ----------------------- | ----------------------------------------- |
| `AI_PROVIDER`          | `gemini`                | Provider: `gemini`                        |
| `AI_BASE_URL`          | `https://api.x.ai/v1`   | xAI API base URL                          |
| `AI_API_KEY`           | empty                   | xAI API key; required for Grok requests   |
| `AI_ENABLED`           | `false`                 | Set to `true` to enable AI refinement     |
| `AI_MODEL`             | `gemini-3.5-flash-lite` | A model available to your xAI API account |
| `AI_TIMEOUT_MS`        | `120000`                | Request timeout in milliseconds           |
| `AI_MAX_RETRIES`       | `2`                     | Retry attempts                            |
| `AI_CACHE_TTL_DAYS`    | `7`                     | Cache time-to-live                        |
| `AI_MAX_CACHE_ENTRIES` | `500`                   | Max cached entries                        |

### How It Works

```
Camera → OCR → Rule-based Parser → AI Refinement (async) → Merge Readings → Results
```

1. **Rule-based parser** runs first (fast, offline, always works)
2. **AI refinement** runs in background (non-blocking)
3. **Merge readings** uses AI-refined ingredients when available
4. **Results** show best available data with uncertainty indicators

### Testing Without API Requests

Set `AI_PROVIDER=mock` and `AI_ENABLED=true` to test the integration flow without calling the Grok API.

### Cache Management

The AI cache persists across app restarts using AsyncStorage. To clear:

```typescript
import { clearAICache } from '@/utils/aiIngredientParser';
await clearAICache();
```

To view stats:

```typescript
import { getAICacheStats } from '@/utils/aiIngredientParser';
const stats = await getAICacheStats();
console.log(stats); // { memory: 10, persistent: 45 }
```
