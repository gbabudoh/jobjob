/**
 * JOBJOB light theme.
 *
 * Off-white canvas with soft gradient washes. The brand navy is reserved for
 * the logo plate, avatars and emphasis, so it reads as an accent rather than
 * the background.
 */
export const colors = {
  bg: '#F5F7FB',
  bgSoft: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFD',
  raised: '#EEF2F9',

  navy: '#0F172A',
  navySoft: '#1E293B',

  line: '#E3E8F2',
  lineSoft: '#EDF1F7',

  text: '#16213A',
  textStrong: '#0F172A',
  muted: '#8295B4',
  dim: '#4A5B7C',

  accent: '#2563EB',
  accentDark: '#1D4ED8',
  gold: '#F0B429',
  goldOnDark: '#FACC15',
  success: '#059669',
  warn: '#D97706',
  danger: '#DC2626',
};

/** Background gradients — pass straight to <LinearGradient colors={...} />. */
export const gradients = {
  /** Full-bleed hero, used on the auth and boot screens. */
  hero: ['#FFFFFF', '#F3F7FD', '#E9F0FA'],
  /** Quieter wash behind scrolling content, so data stays legible. */
  page: ['#FBFCFE', '#F4F7FC', '#EFF4FB'],
  /** Brand plate behind the wordmark. */
  plate: ['#1E293B', '#0F172A'],
};

export const spacing = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28 };

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

/** Soft elevation tuned for a light background. */
export const shadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
};

export const shadowLg = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.12,
  shadowRadius: 24,
  shadowOffset: { width: 0, height: 10 },
  elevation: 6,
};

/** Layout rails. `maxWidth` keeps content readable on a wide browser window. */
export const layout = {
  maxWidth: 720,
  /** Drop straight into a FlatList/ScrollView contentContainerStyle. */
  centered: { width: '100%', maxWidth: 720, alignSelf: 'center' },
};
