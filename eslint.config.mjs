// ESLint is used ONLY for blank-line padding between statements.
// All real linting stays in oxlint (.oxlintrc.json).
import stylistic from '@stylistic/eslint-plugin';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/padding-line-between-statements': [
        'error',
        // why: a blank line after a run of declarations
        { blankLine: 'always', prev: ['const', 'let', 'var'], next: '*' },
        {
          blankLine: 'any',
          prev: ['const', 'let', 'var'],
          next: ['const', 'let', 'var'],
        },
        // why: multi-line declarations (e.g. awaited calls) get their own block
        {
          blankLine: 'always',
          prev: '*',
          next: ['multiline-const', 'multiline-let'],
        },
        {
          blankLine: 'always',
          prev: ['multiline-const', 'multiline-let'],
          next: '*',
        },
        // why: control-flow and multi-line blocks stand on their own
        {
          blankLine: 'always',
          prev: '*',
          next: ['for', 'while', 'do', 'if', 'switch', 'try', 'throw'],
        },
        {
          blankLine: 'always',
          prev: ['for', 'while', 'do', 'if', 'switch', 'try'],
          next: '*',
        },
        // why: return is separated from what precedes it
        { blankLine: 'always', prev: '*', next: 'return' },
      ],
    },
  },
];
