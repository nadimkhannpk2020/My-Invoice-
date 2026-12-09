export type UiAccentId = 'navy' | 'emerald' | 'slate';

export interface UiAccentOption {
  id: UiAccentId;
  name: string;
  primary: string;
  primaryContainer: string;
  secondary: string;
  secondaryContainer: string;
  darkPrimary: string;
  swatch: string;
}

export const UI_ACCENT_OPTIONS: UiAccentOption[] = [
  {
    id: 'navy',
    name: 'Royal Navy',
    primary: '#001539',
    primaryContainer: '#102A56',
    secondary: '#006A69',
    secondaryContainer: '#E0F4F3',
    darkPrimary: '#B0C6FC',
    swatch: '#001539',
  },
  {
    id: 'emerald',
    name: 'Emerald Teal',
    primary: '#065F46',
    primaryContainer: '#047857',
    secondary: '#0F766E',
    secondaryContainer: '#CCFBF1',
    darkPrimary: '#6EE7B7',
    swatch: '#047857',
  },
  {
    id: 'slate',
    name: 'Classic Slate',
    primary: '#1E293B',
    primaryContainer: '#334155',
    secondary: '#475569',
    secondaryContainer: '#E2E8F0',
    darkPrimary: '#CBD5E1',
    swatch: '#1E293B',
  },
];

export interface UiStylePreset {
  id: string;
  name: string;
  tagline: string;
  category: 'Modern' | 'Classic ERP' | 'Minimal' | 'Dark';
  prefersDark?: boolean;
  previewBg: string;
  previewCard: string;
  previewBorder: string;
  previewRadius: string;
  previewAccentBar: string;
}

export const UI_STYLE_PRESETS: UiStylePreset[] = [
  {
    id: 'modern-rounded',
    name: 'Modern Rounded',
    tagline: 'Soft elevated cards & balanced spacing',
    category: 'Modern',
    previewBg: '#F6F8FC',
    previewCard: '#FFFFFF',
    previewBorder: '#C4C6D0',
    previewRadius: '14px',
    previewAccentBar: '#001539',
  },
  {
    id: 'classic-erp',
    name: 'Classic ERP Grid',
    tagline: 'Crisp sharp corners & dense ledger lines',
    category: 'Classic ERP',
    previewBg: '#F1F5F9',
    previewCard: '#FFFFFF',
    previewBorder: '#94A3B8',
    previewRadius: '4px',
    previewAccentBar: '#1E293B',
  },
  {
    id: 'minimal-white',
    name: 'Minimal Clean White',
    tagline: 'Pure white canvas with hairline borders',
    category: 'Minimal',
    previewBg: '#FFFFFF',
    previewCard: '#FAFAFA',
    previewBorder: '#E5E7EB',
    previewRadius: '10px',
    previewAccentBar: '#334155',
  },
  {
    id: 'soft-glass',
    name: 'Soft Glass Elevated',
    tagline: 'Airy translucent depth & generous radius',
    category: 'Modern',
    previewBg: '#EEF2FF',
    previewCard: '#FFFFFF',
    previewBorder: '#CBD5E1',
    previewRadius: '18px',
    previewAccentBar: '#1D4ED8',
  },
  {
    id: 'warm-ledger',
    name: 'Warm Paper Ledger',
    tagline: 'Tactile cream ledger sheet feel',
    category: 'Classic ERP',
    previewBg: '#FBF8F1',
    previewCard: '#FFFDF8',
    previewBorder: '#DDD5C5',
    previewRadius: '8px',
    previewAccentBar: '#78350F',
  },
  {
    id: 'high-contrast',
    name: 'High-Contrast Bold',
    tagline: 'Thick defined borders for bright shops',
    category: 'Classic ERP',
    previewBg: '#F8FAFC',
    previewCard: '#FFFFFF',
    previewBorder: '#1E293B',
    previewRadius: '8px',
    previewAccentBar: '#0F172A',
  },
  {
    id: 'compact-pro',
    name: 'Compact Pro Billing',
    tagline: 'Tighter paddings for rapid desk entry',
    category: 'Classic ERP',
    previewBg: '#F3F4F6',
    previewCard: '#FFFFFF',
    previewBorder: '#CBD5E1',
    previewRadius: '6px',
    previewAccentBar: '#0F766E',
  },
  {
    id: 'material-crisp',
    name: 'Material Crisp',
    tagline: 'Android-native tactile surfaces & chips',
    category: 'Modern',
    previewBg: '#F4F7FB',
    previewCard: '#FFFFFF',
    previewBorder: '#D0D7E5',
    previewRadius: '16px',
    previewAccentBar: '#006A69',
  },
  {
    id: 'bordered-business',
    name: 'Bordered Executive',
    tagline: 'Structured dual-tone frames & bold tabs',
    category: 'Classic ERP',
    previewBg: '#F1F4FA',
    previewCard: '#FFFFFF',
    previewBorder: '#64748B',
    previewRadius: '6px',
    previewAccentBar: '#001539',
  },
  {
    id: 'neumorphic-soft',
    name: 'Soft Cloud Studio',
    tagline: 'Gentle pillow shadows & zero harsh lines',
    category: 'Modern',
    previewBg: '#EEF2F7',
    previewCard: '#F7F9FC',
    previewBorder: '#E2E8F0',
    previewRadius: '16px',
    previewAccentBar: '#3B5998',
  },
  {
    id: 'mint-clinic',
    name: 'Clinical Mint Fresh',
    tagline: 'Clean pharmacy-grade cool mint tint',
    category: 'Minimal',
    previewBg: '#F2FAF8',
    previewCard: '#FFFFFF',
    previewBorder: '#BCE3DC',
    previewRadius: '12px',
    previewAccentBar: '#047857',
  },
  {
    id: 'tally-classic',
    name: 'Tally Prime Classic',
    tagline: 'Traditional Indian accounting screen feel',
    category: 'Classic ERP',
    previewBg: '#EFF6F0',
    previewCard: '#FFFFFF',
    previewBorder: '#86B89A',
    previewRadius: '3px',
    previewAccentBar: '#065F46',
  },
  {
    id: 'dark-executive',
    name: 'Dark Executive',
    tagline: 'Deep obsidian night mode for low eye strain',
    category: 'Dark',
    prefersDark: true,
    previewBg: '#111318',
    previewCard: '#1A1D24',
    previewBorder: '#333947',
    previewRadius: '12px',
    previewAccentBar: '#93C5FD',
  },
  {
    id: 'midnight-indigo',
    name: 'Midnight Slate Pro',
    tagline: 'Rich charcoal-navy dark workspace',
    category: 'Dark',
    prefersDark: true,
    previewBg: '#0B1120',
    previewCard: '#131C31',
    previewBorder: '#283552',
    previewRadius: '14px',
    previewAccentBar: '#6EE7B7',
  },
];

export function getUiStyleById(id?: string): UiStylePreset {
  return UI_STYLE_PRESETS.find((p) => p.id === id) || UI_STYLE_PRESETS[0];
}

export function getUiAccentById(id?: string): UiAccentOption {
  return UI_ACCENT_OPTIONS.find((a) => a.id === id) || UI_ACCENT_OPTIONS[0];
}
