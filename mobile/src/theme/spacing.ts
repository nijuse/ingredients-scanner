/**
 * Spacing and layout constants for consistent UI across the app
 */
export const spacing = {
  // Screen-level padding
  screenPadding: 24,
  screenPaddingHorizontal: 24,
  screenPaddingVertical: 16,

  // Card/component padding
  cardPadding: 16,
  cardPaddingHorizontal: 16,
  cardPaddingVertical: 12,

  // Gap values
  componentGap: 12,
  sectionGap: 24,
  itemGap: 8,
  smallGap: 6,
  tinyGap: 4,

  // Standard sizes
  buttonHeight: 56,
  buttonHeightSmall: 48,
  borderRadius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 28,
    round: 999,
  },
} as const;

export type Spacing = typeof spacing;
export type BorderRadius = typeof spacing.borderRadius;