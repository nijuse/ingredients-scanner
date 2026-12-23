export const APP_ROUTES = {
  home: 'Home',
  result: 'Result',
  savedList: 'SavedList',
  recentHistory: 'RecentHistory',
} as const;

export type AppRoute = (typeof APP_ROUTES)[keyof typeof APP_ROUTES];