import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      // Douyin's responses are loosely documented and vary by capability, so the providers read
      // them as untyped JSON. Typing them properly is tracked work, not a lint failure.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['examples/**/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', Request: 'readonly', Response: 'readonly', URL: 'readonly' },
    },
  },
);
