import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import prettier from 'eslint-config-prettier'
import pluginPrettier from 'eslint-plugin-prettier'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'coverage',
    'node_modules',
    '**/node_modules',
    'src/pages/DSA/Practice/Practice.old.jsx',
    // Manual browser-console script, not part of the automated suite.
    'tests/practice-page-tests.js',
  ]),
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    extends: [js.configs.recommended, prettier],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: globals.browser,
    },
    plugins: {
      prettier: pluginPrettier,
    },
    rules: {
      'no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^[A-Z_]',
          argsIgnorePattern: '^_',
          caughtErrors: 'none',
        },
      ],
      'prettier/prettier': 'error',
    },
  },
  {
    files: ['src/**/*.{js,jsx}', 'tests/**/*.{js,jsx}'],
    plugins: { react },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/jsx-uses-vars': 'error',
      'react/jsx-no-undef': 'error',
    },
  },
  {
    files: ['src/**/*.{js,jsx}'],
    ignores: ['src/**/*.test.{js,jsx}'],
    extends: [reactHooks.configs['recommended-latest'], reactRefresh.configs.vite],
  },
  {
    // Context and router modules intentionally export non-component values.
    files: ['src/context/*.jsx', 'src/routes.jsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['tests/**/*.{js,jsx}', 'src/**/*.test.{js,jsx}', 'vitest.config.js'],
    languageOptions: {
      globals: { ...globals.node, ...globals.vitest },
    },
  },
  {
    files: [
      'server/**/*.{js,mjs}',
      'scripts/**/*.{js,mjs}',
      'functions/**/*.{js,mjs}',
      // Node-side helpers that live under src.
      'src/setupProxy.js',
      'src/pages/AI/utils/test-responses.js',
      'src/pages/AI/verify-responses.mjs',
      'verify-thumbnails.js',
      'vite.config.js',
      'vitest.config.js',
      'postcss.config.js',
      'tailwind.config.js',
    ],
    languageOptions: {
      globals: globals.node,
    },
  },
])
