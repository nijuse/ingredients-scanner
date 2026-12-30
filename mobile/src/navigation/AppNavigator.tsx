import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { MaterialIcons as Icon } from '@react-native-vector-icons/material-icons/static';
import { Pressable, Text, View, Image, Alert } from 'react-native';
import type { RouteProp, NavigationProp, ParamListBase } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import ScannerView from '@/views/ScannerView';
import AnalysisResultView from '@/views/AnalysisResultView';
import SavedListView from '@/views/SavedListView';
import RecentHistoryView from '@/views/RecentHistoryView';
import { useAppStore } from '@/store';
import { StyleSheet } from 'react-native';
import { TAB_ROOT_SCREEN, type FallbackScreen, type TabName } from '@/constants';
import { FrameOutputProvider } from '@/components/FrameOutputProvider';

// Using require for image to avoid TypeScript module resolution issues
const logoImage = require('@/assets/icon/ingredientsScanner_icon.png');

// ============================================
// Tab Configuration (Centralized)
// ============================================
// TabName is imported from @/constants

type MaterialIconName = 'home' | 'bookmark' | 'history' | 'arrow-back' | 'checklist';

// Tab Navigator Param List (top-level)
export type TabParamList = {
  Home: { popToTop?: boolean; screen?: 'Scanner' } | undefined;
  SavedList: { popToTop?: boolean; screen?: 'List' } | undefined;
  RecentHistory: { popToTop?: boolean; screen?: 'History' } | undefined;
};

// Stack Navigator Param Lists
type HomeStackParamList = {
  Scanner: undefined;
  Result: { cameFromList?: boolean; analysisId?: string } | undefined;
};

type SavedListStackParamList = {
  List: undefined;
  Result: { cameFromList?: boolean; analysisId?: string } | undefined;
};

type RecentHistoryStackParamList = {
  History: undefined;
  Result: { cameFromList?: boolean; analysisId?: string } | undefined;
};

// Minimal navigation interface for stack screens that need to navigate to tabs
interface StackNavigationWithTabNavigate {
  navigate: (name: 'Home') => void;
  goBack: () => void;
  canGoBack: () => boolean;
}

const HomeStack = createNativeStackNavigator<HomeStackParamList>();
const SavedListStack = createNativeStackNavigator<SavedListStackParamList>();
const RecentHistoryStack = createNativeStackNavigator<RecentHistoryStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// ============================================
// Shared Styles & Constants
// ============================================
const defaultStackOptions = {
  headerStyle: {
    backgroundColor: '#101714',
    borderBottomWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  },
  headerBackground: () => <View style={navStyles.headerBackground} />,
  headerTitleStyle: {
    color: '#f4f6ef',
    fontSize: 20,
    fontWeight: '800' as const,
    fontFamily: undefined,
  },
  headerTintColor: '#f4f6ef',
  headerBackVisible: false,
  headerTitleAlign: 'center' as const,
};

const navStyles = StyleSheet.create({
  gestureHandlerRoot: {
    flex: 1,
  },
  headerBackground: {
    backgroundColor: '#101714',
    flex: 1,
  },
  headerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    backgroundColor: 'transparent',
  },
  homeIconContainer: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  homeIconText: {
    color: '#101714',
    fontSize: 20,
    fontWeight: '900',
    fontStyle: 'italic',
  },
  selectionButtonText: {
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '700',
  },
  scannerHeaderTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scannerLogo: {
    width: 28,
    height: 28,
    resizeMode: 'contain',
  },
  scannerTitleText: {
    color: '#f4f6ef',
    fontSize: 20,
    fontWeight: '800',
  },
});

// ============================================
// Reusable Components
// ============================================

/** Back button for Result screen - handles save confirmation logic */
function ResultBackButton({
  route,
  navigation,
  fallbackScreen,
}: {
  route: RouteProp<HomeStackParamList, 'Result'>;
  navigation: NavigationProp<ParamListBase>;
  fallbackScreen: 'Scanner' | 'List' | 'History';
}) {
  const { cameFromList, analysisId } = route.params ?? {};

  const handleBackPress = async () => {
    if (cameFromList) {
      if (navigation.canGoBack()) {
        navigation.goBack();
      } else {
        console.warn(`[Result] cannot goBack, falling back to navigate ${fallbackScreen}`);
        navigation.navigate(fallbackScreen);
      }
      return;
    }

    const { checkIfAlreadySavedById, executeSaveFromNavigator, resetScan } =
      useAppStore.getState();
    const isAlreadySaved = await checkIfAlreadySavedById(analysisId ?? '');

    if (isAlreadySaved) {
      resetScan();
      navigation.goBack();
    } else {
      Alert.alert(
        '분석 결과 저장',
        '분석 결과를 저장하시겠습니까?',
        [
          {
            text: '취소',
            style: 'cancel',
            onPress: () => {
              resetScan();
              navigation.goBack();
            },
          },
          {
            text: '저장',
            onPress: async () => {
              await executeSaveFromNavigator();
              resetScan();
              if (navigation.canGoBack()) {
                navigation.goBack();
              }
            },
          },
        ],
        { cancelable: false },
      );
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="뒤로 가기"
      onPress={handleBackPress}
      style={({ pressed: _pressed }) => ({
        padding: 8,
        backgroundColor: 'transparent',
      })}
      android_ripple={{ color: 'transparent' }}
    >
      <Icon name="arrow-back" size={24} color="#f4f6ef" />
    </Pressable>
  );
}

/** Home icon button for SavedList/RecentHistory root screens */
function HomeIconButton({
  navigation,
  accessibilityLabel = '홈으로',
}: {
  navigation: NavigationProp<ParamListBase>;
  accessibilityLabel?: string;
}) {
  const typedNavigation = navigation as StackNavigationWithTabNavigate;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => typedNavigation.navigate('Home')}
      style={({ pressed: _pressed }) => navStyles.headerButton}
      android_ripple={{ color: 'transparent' }}
    >
      <View style={navStyles.homeIconContainer}>
        <Text style={navStyles.homeIconText}>i</Text>
      </View>
    </Pressable>
  );
}

/** Selection mode button (placeholder) */
function SelectionModeButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="선택 모드"
      onPress={() => {}}
      style={({ pressed: _pressed }) => navStyles.headerButton}
      android_ripple={{ color: 'transparent' }}
    >
      <Text style={navStyles.selectionButtonText}>선택</Text>
    </Pressable>
  );
}

// ============================================
// Result Screen Factory
// ============================================
function createResultScreen(fallbackScreen: 'Scanner' | 'List' | 'History') {
  return function ResultScreen({
    route,
  }: {
    route: RouteProp<HomeStackParamList, 'Result'>;
  }) {
    const { cameFromList } = route.params ?? {};
    const { setCameFromList } = useAppStore();

    React.useEffect(() => {
      if (cameFromList) {
        setCameFromList(true);
      }
      return () => setCameFromList(false);
    }, [cameFromList, setCameFromList]);

    return <AnalysisResultView originFallbackScreen={fallbackScreen} />;
  };
}

// ============================================
// Stack-Specific Screen Builders
// ============================================

function buildHomeStackScreens() {
  const rootOpts = {
    name: 'Scanner' as const,
    component: ScannerView,
    options: (_: { route: RouteProp<HomeStackParamList, 'Scanner'>; navigation: NativeStackNavigationProp<HomeStackParamList, 'Scanner'> }) => ({
      headerTitle: () => (
        <View style={navStyles.scannerHeaderTitle}>
          <Image source={logoImage} style={navStyles.scannerLogo} />
          <Text style={navStyles.scannerTitleText}>IngredientsScanner</Text>
        </View>
      ),
      headerTitleAlign: 'center' as const,
    }),
  };

  const HomeResultScreen = createResultScreen('Scanner');
  const resultOpts = {
    name: 'Result' as const,
    component: HomeResultScreen,
    options: ({ route, navigation }: { route: RouteProp<HomeStackParamList, 'Result'>; navigation: NativeStackNavigationProp<HomeStackParamList, 'Result'> }) => ({
      title: '분석 결과',
      headerLeft: () => <ResultBackButton route={route} navigation={navigation} fallbackScreen="Scanner" />,
    }),
  };

  return { rootOpts, resultOpts };
}

function buildSavedListStackScreens() {
  const rootOpts = {
    name: 'List' as const,
    component: SavedListView,
    options: ({ navigation }: { route: RouteProp<SavedListStackParamList, 'List'>; navigation: NativeStackNavigationProp<SavedListStackParamList, 'List'> }) => ({
      title: '저장된 목록',
      headerLeft: () => <HomeIconButton navigation={navigation} accessibilityLabel="홈으로" />,
      headerRight: () => <SelectionModeButton />,
      headerTitleAlign: 'center' as const,
    }),
  };

  const SavedListResultScreen = createResultScreen('List');
  const resultOpts = {
    name: 'Result' as const,
    component: SavedListResultScreen,
    options: ({ route, navigation }: { route: RouteProp<SavedListStackParamList, 'Result'>; navigation: NativeStackNavigationProp<SavedListStackParamList, 'Result'> }) => ({
      title: '분석 결과',
      headerLeft: () => <ResultBackButton route={route} navigation={navigation} fallbackScreen="List" />,
    }),
  };

  return { rootOpts, resultOpts };
}

function buildRecentHistoryStackScreens() {
  const rootOpts = {
    name: 'History' as const,
    component: RecentHistoryView,
    options: ({ navigation }: { route: RouteProp<RecentHistoryStackParamList, 'History'>; navigation: NativeStackNavigationProp<RecentHistoryStackParamList, 'History'> }) => ({
      title: '최근 분석',
      headerLeft: () => <HomeIconButton navigation={navigation} accessibilityLabel="홈으로" />,
      headerRight: () => <SelectionModeButton />,
      headerTitleAlign: 'center' as const,
    }),
  };

  const RecentHistoryResultScreen = createResultScreen('History');
  const resultOpts = {
    name: 'Result' as const,
    component: RecentHistoryResultScreen,
    options: ({ route, navigation }: { route: RouteProp<RecentHistoryStackParamList, 'Result'>; navigation: NativeStackNavigationProp<RecentHistoryStackParamList, 'Result'> }) => ({
      title: '분석 결과',
      headerLeft: () => <ResultBackButton route={route} navigation={navigation} fallbackScreen="History" />,
    }),
  };

  return { rootOpts, resultOpts };
}

// ============================================
// Stack Screen Components
// ============================================
function HomeStackScreen() {
  const { rootOpts, resultOpts } = buildHomeStackScreens();
  return (
    <HomeStack.Navigator screenOptions={defaultStackOptions}>
      <HomeStack.Screen {...rootOpts} />
      <HomeStack.Screen {...resultOpts} />
    </HomeStack.Navigator>
  );
}

function SavedListStackScreen() {
  const { rootOpts, resultOpts } = buildSavedListStackScreens();
  return (
    <SavedListStack.Navigator screenOptions={defaultStackOptions}>
      <SavedListStack.Screen {...rootOpts} />
      <SavedListStack.Screen {...resultOpts} />
    </SavedListStack.Navigator>
  );
}

function RecentHistoryStackScreen() {
  const { rootOpts, resultOpts } = buildRecentHistoryStackScreens();
  return (
    <RecentHistoryStack.Navigator screenOptions={defaultStackOptions}>
      <RecentHistoryStack.Screen {...rootOpts} />
      <RecentHistoryStack.Screen {...resultOpts} />
    </RecentHistoryStack.Navigator>
  );
}
RecentHistoryStackScreen.displayName = 'RecentHistoryStackScreen';

// ============================================
// Tab Bar Components
// ============================================
function TabBarIcon({ focused, name }: { focused: boolean; name: MaterialIconName }) {
  return <Icon name={name} size={26} color={focused ? '#d8f36a' : '#77847a'} />;
}

import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

function TabBarButton({
  children,
  style,
  ...props
}: { children: React.ReactNode; style?: StyleProp<ViewStyle> } & Omit<PressableProps, 'children' | 'style'>) {
  return (
    <Pressable
      {...props}
      style={({ pressed: _pressed }): StyleProp<ViewStyle> => [
        { backgroundColor: 'transparent', flex: 1 },
        style,
      ]}
      accessibilityRole="button"
    >
      {children}
    </Pressable>
  );
}

const TAB_ICONS: Record<TabName, MaterialIconName> = {
  Home: 'home',
  SavedList: 'bookmark',
  RecentHistory: 'history',
} as const;

// Tab config for generating Tab.Screen components
// Using imported constants for rootScreenName to avoid magic strings
const TAB_SCREENS: readonly {
  name: TabName;
  component: typeof HomeStackScreen | typeof SavedListStackScreen | typeof RecentHistoryStackScreen;
  rootScreenName: FallbackScreen;
}[] = [
  { name: 'Home', component: HomeStackScreen, rootScreenName: TAB_ROOT_SCREEN.Home },
  { name: 'SavedList', component: SavedListStackScreen, rootScreenName: TAB_ROOT_SCREEN.SavedList },
  { name: 'RecentHistory', component: RecentHistoryStackScreen, rootScreenName: TAB_ROOT_SCREEN.RecentHistory },
] as const;

// ============================================
// Main Navigator
// ============================================
export default function AppNavigator() {
  return (
    <GestureHandlerRootView style={navStyles.gestureHandlerRoot}>
      <FrameOutputProvider>
        <NavigationContainer>
        {/* eslint-disable react/no-unstable-nested-components -- Dynamic Tab.Screen generation is expected for React Navigation */}
        <Tab.Navigator
          screenOptions={({ route }) => ({
            tabBarIcon: ({ focused }) => {
              const name = TAB_ICONS[route.name as TabName];
              return <TabBarIcon focused={focused} name={name} />;
            },
            tabBarButton: TabBarButton,
            tabBarActiveTintColor: '#d8f36a',
            tabBarInactiveTintColor: '#77847a',
            tabBarStyle: {
              height: 60,
              backgroundColor: '#101714',
              borderTopWidth: 0,
              elevation: 0,
              shadowOpacity: 0,
              paddingBottom: 0,
            },
            tabBarLabelStyle: {
              fontSize: 10,
              fontWeight: '700',
              marginBottom: 2,
            },
            headerShown: false,
          })}
        >
          {TAB_SCREENS.map((tab) => (
            <Tab.Screen
              key={tab.name}
              name={tab.name}
              component={tab.component}
              listeners={({ navigation, route }) => ({
                tabPress: (e) => {
                  console.log('[TabPress] Tab pressed', { routeName: route.name });
                  e.preventDefault();
                  navigation.navigate(tab.name, { screen: tab.rootScreenName } as never);
                },
              })}
            />
          ))}
        </Tab.Navigator>
      </NavigationContainer>
      </FrameOutputProvider>
    </GestureHandlerRootView>
  );
}