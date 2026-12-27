/**
 * JOBJOB theme, taken from the app icon: navy, white and signal yellow.
 *
 *  - Navy frames the app: header, sign-in, avatars.
 *  - Yellow marks the one main action on a screen. Nothing else is yellow.
 *  - Blue means "tappable text" or "selected".
 *  - Content sits on white cards over a cool grey-blue canvas.
 *
 * Screens take every colour from here; do not hardcode hex values elsewhere.
 */
export const colors = {
  bg: '#E9EEF6',
  surface: '#FFFFFF',
  raised: '#F1F5FA',

  navy: '#0F172A',
  navySoft: '#1E293B',
  onNavy: '#FFFFFF',
  onNavyMuted: '#A9B7CF',

  line: '#D5DEEA',
  lineSoft: '#E6ECF4',

  text: '#1B2740',
  textStrong: '#0F172A',
  dim: '#3F4E6B',
  muted: '#5A6984',

  brand: '#FACC15',
  brandPressed: '#EAB308',
  accent: '#1D4ED8',
  accentSoft: '#E5EDFF',
  success: '#047857',
  successSoft: '#DDF5EA',
  warn: '#A34A07',
  warnSoft: '#FEF0CF',
  danger: '#B91C1C',
  dangerSoft: '#FDE8E8',

  scrim: 'rgba(15, 23, 42, 0.55)',
};

export const spacing = { xs: 6, sm: 10, md: 16, lg: 22, xl: 32 };

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

/** Smallest comfortable touch target. */
export const TOUCH = 44;

export const shadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.05,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
};

/** Layout rails. `maxWidth` keeps content readable on a wide browser window. */
const centered = { width: '100%', maxWidth: 720, alignSelf: 'center' };

export const layout = {
  maxWidth: 720,
  centered,
  /** contentContainerStyle for every scrolling screen. */
  content: { ...centered, padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
};
