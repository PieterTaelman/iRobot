import { definePreset } from '@openng/optimus-ui-themes';
import Aura from '@openng/optimus-ui-themes/aura';

const schemeTokens = {
  primary: {
    color: 'var(--irb-accent)',
    contrastColor: 'var(--irb-accent-contrast)',
    hoverColor: 'var(--irb-accent-hover)',
    activeColor: 'var(--irb-accent-hover)',
  },
  formField: {
    background: 'var(--irb-panel)',
    disabledBackground: 'var(--irb-subtle)',
    borderColor: 'var(--irb-strong)',
    hoverBorderColor: 'var(--irb-text-muted)',
    focusBorderColor: 'var(--irb-accent)',
    color: 'var(--irb-text)',
    disabledColor: 'var(--irb-text-muted)',
    placeholderColor: 'var(--irb-text-muted)',
    shadow: 'none',
    paddingX: '0.875rem',
    paddingY: '0.75rem',
  },
  text: {
    color: 'var(--irb-text)',
    hoverColor: 'var(--irb-text)',
    mutedColor: 'var(--irb-text-muted)',
    hoverMutedColor: 'var(--irb-text)',
  },
  content: {
    background: 'transparent',
    hoverBackground: 'var(--irb-hover)',
    borderColor: 'var(--irb-divider)',
    color: 'var(--irb-text)',
    hoverColor: 'var(--irb-text)',
  },
};

export const IrbPreset = definePreset(Aura, {
  primitive: {
    borderRadius: { none: '0', xs: '4px', sm: '8px', md: '12px', lg: '16px', xl: '20px' },
  },
  semantic: {
    primary: {
      50: '#fff6f1',
      100: '#ffeadf',
      200: '#ffd2bd',
      300: '#ffb28e',
      400: '#f88b55',
      500: '#f16622',
      600: '#d95314',
      700: '#b5410e',
      800: '#8f330d',
      900: '#6e270a',
      950: '#4a1805',
    },
    focusRing: { width: '2px', style: 'solid', color: 'var(--irb-accent)', offset: '2px' },
    colorScheme: {
      light: {
        surface: {
          0: 'var(--irb-panel)',
          50: 'var(--irb-panel-alt)',
          100: 'var(--irb-subtle)',
          200: 'var(--irb-border)',
          300: 'var(--irb-strong)',
          400: '#94a0ae',
          500: 'var(--irb-text-muted)',
          600: '#46515f',
          700: '#333d4a',
          800: '#242c38',
          900: '#1a212b',
          950: '#0f141a',
        },
        ...schemeTokens,
      },
      dark: {
        surface: {
          0: '#ffffff',
          50: '#f7f8fa',
          100: 'var(--irb-text)',
          200: '#c3cad4',
          300: '#aeb7c2',
          400: 'var(--irb-text-muted)',
          500: '#6b7685',
          600: 'var(--irb-strong)',
          700: 'var(--irb-border)',
          800: 'var(--irb-hover)',
          900: 'var(--irb-panel)',
          950: 'var(--irb-bg)',
        },
        ...schemeTokens,
      },
    },
  },
  components: {
    button: {
      root: {
        paddingX: '1.125rem',
        paddingY: '0.75rem',
        gap: '0.5rem',
        label: { fontWeight: '600' },
      },
    },
  },
});
