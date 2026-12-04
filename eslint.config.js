import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'sentinel-report/', 'demo-report/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
];
