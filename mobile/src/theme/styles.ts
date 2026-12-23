/**
 * Base StyleSheet styles that all views can extend
 * Provides consistent layout patterns across the app
 */
import { StyleSheet } from 'react-native';
import { spacing } from './spacing';

export const baseStyles = StyleSheet.create({
  // ============================================
  // Screen Containers
  // ============================================
  // Base screen container with horizontal padding
  screenContainer: {
    flex: 1,
    paddingHorizontal: spacing.screenPaddingHorizontal,
  },

  // Screen container with dark background (most common)
  screenContainerDark: {
    flex: 1,
    backgroundColor: '#101714',
    paddingHorizontal: spacing.screenPaddingHorizontal,
  },

  // Screen container with secondary background
  screenContainerSecondary: {
    flex: 1,
    backgroundColor: '#1a241e',
    paddingHorizontal: spacing.screenPaddingHorizontal,
  },

  // Screen container with ScannerView background
  screenContainerScanner: {
    flex: 1,
    backgroundColor: '#28332d',
    paddingHorizontal: spacing.screenPaddingHorizontal,
  },

  // ============================================
  // ScrollView / FlatList Content Containers
  // ============================================
  // Default content container with bottom padding for safe area
  contentContainer: {
    paddingBottom: spacing.screenPaddingVertical,
    minHeight: '100%',
  },

  // Content container with top padding (for headers)
  contentContainerWithTop: {
    paddingTop: spacing.componentGap,
    paddingBottom: spacing.screenPaddingVertical,
    minHeight: '100%',
  },

  // Content container for list views (FlatList)
  listContentContainer: {
    paddingTop: spacing.tinyGap,
    paddingBottom: 100, // Space for tab bar / sticky bar
  },

  // ============================================
  // Card Styles
  // ============================================
  // Standard card
  card: {
    backgroundColor: '#1a241e',
    borderRadius: spacing.borderRadius.lg,
    padding: spacing.cardPadding,
    borderWidth: 1,
    borderColor: '#2a3830',
  },

  // Card with horizontal padding only
  cardHorizontal: {
    backgroundColor: '#1a241e',
    borderRadius: spacing.borderRadius.lg,
    paddingHorizontal: spacing.cardPaddingHorizontal,
    paddingVertical: spacing.cardPaddingVertical,
    borderWidth: 1,
    borderColor: '#2a3830',
  },

  // Elevated card (for modals, important content)
  cardElevated: {
    backgroundColor: '#1a241e',
    borderRadius: spacing.borderRadius.xl,
    padding: spacing.cardPadding,
    borderWidth: 1,
    borderColor: '#2a3830',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },

  // ============================================
  // Section Styles
  // ============================================
  section: {
    marginBottom: spacing.sectionGap,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.componentGap,
  },

  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.tinyGap,
  },

  sectionTitleText: {
    color: '#f4f6ef',
    fontSize: 16,
    fontWeight: '800',
  },

  // ============================================
  // Button Styles
  // ============================================
  primaryButton: {
    height: spacing.buttonHeight,
    borderRadius: spacing.borderRadius.round,
    backgroundColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },

  primaryButtonText: {
    color: '#101714',
    fontSize: 15,
    fontWeight: '800',
  },

  secondaryButton: {
    height: spacing.buttonHeight,
    borderRadius: spacing.borderRadius.round,
    borderWidth: 1.5,
    borderColor: '#d8f36a',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },

  secondaryButtonText: {
    color: '#d8f36a',
    fontSize: 15,
    fontWeight: '800',
  },

  buttonPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },

  // ============================================
  // Input / Form Styles
  // ============================================
  inputContainer: {
    gap: spacing.tinyGap,
  },

  inputLabel: {
    color: '#f4f6ef',
    fontSize: 13,
    fontWeight: '700',
  },

  input: {
    backgroundColor: '#1a241e',
    borderRadius: spacing.borderRadius.md,
    borderWidth: 1,
    borderColor: '#2a3830',
    paddingHorizontal: spacing.cardPaddingHorizontal,
    paddingVertical: 14,
    color: '#f4f6ef',
    fontSize: 15,
  },

  inputError: {
    borderColor: '#ef4444',
  },

  inputErrorText: {
    color: '#ef4444',
    fontSize: 11,
    fontWeight: '600',
  },

  // ============================================
  // Chip / Badge Styles
  // ============================================
  chip: {
    borderRadius: spacing.borderRadius.round,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },

  chipText: {
    fontSize: 13,
    fontWeight: '700',
  },

  // ============================================
  // Divider / Separator
  // ============================================
  divider: {
    height: 1,
    backgroundColor: 'rgba(216, 243, 106, 0.08)',
    marginVertical: spacing.componentGap,
  },

  dividerInset: {
    height: 1,
    backgroundColor: 'rgba(216, 243, 106, 0.08)',
    marginLeft: 42,
    marginVertical: spacing.componentGap,
  },

  // ============================================
  // Loading / Empty States
  // ============================================
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.componentGap,
  },

  loadingText: {
    color: '#d8f36a',
    fontSize: 14,
    fontWeight: '700',
  },

  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: spacing.componentGap,
    backgroundColor: '#1a241e',
  },

  emptyTitle: {
    color: '#f4f6ef',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },

  emptySubtitle: {
    color: '#77847a',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 20,
  },

  // ============================================
  // Typography Helpers
  // ============================================
  title: {
    color: '#f4f6ef',
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 39,
    letterSpacing: -0.8,
  },

  subtitle: {
    color: '#9ba79e',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },

  bodyText: {
    color: '#f4f6ef',
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 22,
  },

  captionText: {
    color: '#9ba79e',
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 18,
  },

  smallText: {
    color: '#77847a',
    fontSize: 11,
    fontWeight: '500',
  },

  // ============================================
  // Flex Layout Helpers
  // ============================================
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  rowSpaceBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  column: {
    flexDirection: 'column',
  },

  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  flex1: {
    flex: 1,
  },

  gap: {
    gap: spacing.componentGap,
  },

  gapSmall: {
    gap: spacing.smallGap,
  },

  gapTiny: {
    gap: spacing.tinyGap,
  },
});

// Helper function to create screen container with custom background
export const createScreenContainer = (backgroundColor: string) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor,
      paddingHorizontal: spacing.screenPaddingHorizontal,
    },
  }).container;

// Helper to merge base styles with custom styles
export const mergeStyles = <T extends Record<string, unknown>>(
  base: T,
  custom: Partial<T>,
): T => ({ ...base, ...custom });

// Re-export spacing for direct access
export { spacing } from './spacing';
export type { Spacing, BorderRadius } from './spacing';
