import type { Config } from 'tailwindcss';

/**
 * Design tokens are lifted 1:1 from design-reference.html so the Next.js
 * implementation renders identically to the static reference mock.
 */
const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        primary: '#10B981',
        'on-primary': '#002113',
        secondary: '#06B6D4',
        'on-secondary': '#001F26',
        optimal: '#10B981',
        'on-optimal': '#002113',
        warning: '#F59E0B',
        'on-warning': '#1F1300',
        congestion: '#F43F5E',
        'on-congestion': '#1E1E1E',
        'accent-cyan': '#06B6D4',
        'dark-surface': '#0B0F17',
        'dark-on-surface': '#F1F5F9',
        'dark-surface-container-low': '#0E131D',
        'dark-surface-container': '#111827',
        'dark-surface-container-high': '#182032',
        'dark-on-surface-variant': '#94A3B8',
        'dark-outline': '#334155',
        'dark-outline-variant': '#1E293B',
        'dark-primary': '#10B981',
        'dark-on-primary': '#002113',
        'dark-primary-container': '#003824',
        'dark-on-primary-container': '#6FFBBE',
        'dark-secondary': '#06B6D4',
        'dark-on-secondary': '#001F26',
        'dark-secondary-container': '#003640',
        'dark-on-secondary-container': '#ACEDFF',
        'dark-error': '#F43F5E',
        'dark-on-error': '#1E1E1E',
        'dark-error-container': '#4C0519',
        'dark-on-error-container': '#FECDD3',
      },
      borderRadius: {
        sm: '6px',
        DEFAULT: '8px',
        md: '12px',
        lg: '16px',
        full: '9999px',
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        section: '24px',
        'page-margin': '24px',
      },
      fontFamily: {
        display: ['var(--font-inter)', 'Inter', 'sans-serif'],
        headline: ['var(--font-inter)', 'Inter', 'sans-serif'],
        title: ['var(--font-inter)', 'Inter', 'sans-serif'],
        body: ['var(--font-inter)', 'Inter', 'sans-serif'],
        label: ['var(--font-inter)', 'Inter', 'sans-serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'monospace'],
      },
      fontSize: {
        'display-lg': ['36px', { lineHeight: '42px', letterSpacing: '-0.75px', fontWeight: '700' }],
        'display-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'headline-lg': ['22px', { lineHeight: '28px', letterSpacing: '-0.3px', fontWeight: '600' }],
        'headline-md': ['18px', { lineHeight: '24px', letterSpacing: '-0.2px', fontWeight: '600' }],
        'title-md': ['15px', { lineHeight: '20px', letterSpacing: '-0.1px', fontWeight: '600' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '400' }],
        'body-sm': ['12px', { lineHeight: '16px', letterSpacing: '0px', fontWeight: '400' }],
        'label-lg': ['13px', { lineHeight: '18px', letterSpacing: '0.1px', fontWeight: '500' }],
        'label-sm': ['11px', { lineHeight: '14px', letterSpacing: '0.4px', fontWeight: '600' }],
        'mono-xl': ['32px', { lineHeight: '38px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'mono-lg': ['22px', { lineHeight: '28px', letterSpacing: '-0.3px', fontWeight: '600' }],
        'mono-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '500' }],
        'mono-sm': ['12px', { lineHeight: '16px', letterSpacing: '0px', fontWeight: '400' }],
      },
      transitionDuration: {
        'state-change': '120ms',
        'surface-enter': '200ms',
      },
      transitionTimingFunction: {
        'state-change': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.95)', opacity: '0.75' },
          '70%': { transform: 'scale(1.45)', opacity: '0' },
          '100%': { transform: 'scale(1.45)', opacity: '0' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 2s cubic-bezier(0.2, 0, 0, 1) infinite',
        'fade-in': 'fade-in 200ms cubic-bezier(0.2, 0, 0, 1)',
        shimmer: 'shimmer 1.6s infinite',
      },
    },
  },
  plugins: [],
};

export default config;
