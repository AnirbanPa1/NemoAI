import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {ignores:['**/.expo/**','**/dist/**','**/dist-web/**','**/android/**','**/ios/**']},
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files:['**/*.ts','**/*.tsx'],
    rules:{'@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_',varsIgnorePattern:'^_',caughtErrorsIgnorePattern:'^_'}]},
  },
  {
    files:['**/*.cjs'],
    languageOptions:{sourceType:'commonjs'},
    rules:{'@typescript-eslint/no-require-imports':'off'},
  },
);
