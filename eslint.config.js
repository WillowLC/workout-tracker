// Lint: bug-catching rules only (decision D9). No style rules: TypeScript
// already checks types and unused code. Runs in `npm test`.
//  - React hooks: missing effect dependencies, hooks called conditionally.
//  - Promises: a save or load that isn't awaited or handled fails silently.
//  - Accessibility: controls a screen reader can't reach or name.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'test-results', 'docs', 'public', 'scripts', '*.config.*'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y, '@typescript-eslint': tseslint.plugin },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      ...jsxA11y.flatConfigs.recommended.rules,
      // Jim focuses the first field of a sheet the person just opened (or a field they just
      // revealed), which is what dialog guidance asks for. Not page-load autofocus.
      'jsx-a11y/no-autofocus': 'off',
      // Scrollable regions and the recap carousel take focus so the keyboard can scroll them.
      'jsx-a11y/no-noninteractive-tabindex': ['error', { tags: [], roles: ['tabpanel', 'region'] }],
      // A few plain correctness rules from eslint:recommended that tsc doesn't cover.
      'no-self-compare': 'error',
      'no-unsafe-finally': 'error',
      'no-cond-assign': 'error',
      'no-dupe-else-if': 'error',
      'no-unreachable-loop': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
);
