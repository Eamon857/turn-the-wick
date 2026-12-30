import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
  { files: ['**/*.mjs'], extends: [js.configs.recommended] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ts.configs.recommended],
    rules: { '@typescript-eslint/consistent-type-imports': 'error' },
  },
  {
    files: ['packages/{protocol,rule-engine}/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['node:*', 'net', 'http', 'https', 'ws', 'react*', 'three', 'three/**',
            '@react-three/**', 'colyseus*', '@colyseus/**', '@codex-table/client', '@codex-table/server'],
          message: '共享协议和规则内核必须可在无渲染、无网络环境中加载。',
        }],
      }],
    },
  },
  {
    files: ['apps/client/src/**/*.{ts,tsx}'],
    rules: {
      // 中文牌签和桌规使用全角空格排版，代码中的不可见字符仍须报错。
      'no-irregular-whitespace': ['error', { skipJSXText: true }],
      'no-restricted-imports': ['error', {
        paths: ['@codex-table/protocol', '@codex-table/rule-engine', '@codex-table/server'],
        patterns: ['**/packages/protocol/**', '**/packages/rule-engine/**', '**/apps/server/**'],
      }],
    },
  },
);
