export const MIN_DISTINCT = 3;
export const MIN_SAMPLES = 8;
export const MAX_SAMPLES = 20;
export const MAX_READINGS = 60;

// Navigation constants
export type FallbackScreen = 'Scanner' | 'List' | 'History';
export type TabName = 'Home' | 'SavedList' | 'RecentHistory';

// Maps fallback screen (from AnalysisResultView) to tab navigator name
export const FALLBACK_SCREEN_TO_TAB: Record<FallbackScreen, TabName> = {
  Scanner: 'Home',
  List: 'SavedList',
  History: 'RecentHistory',
} as const;

// Maps tab name to root screen name for tabPress navigation
export const TAB_ROOT_SCREEN: Record<TabName, FallbackScreen> = {
  Home: 'Scanner',
  SavedList: 'List',
  RecentHistory: 'History',
} as const;
