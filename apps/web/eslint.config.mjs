import eslintConfigApps from '@kit/eslint-config/apps.js';
import eslintConfigBase from '@kit/eslint-config/base.js';

export default [
  {
    ignores: ['.open-next/**', '.wrangler/**'],
  },
  ...eslintConfigBase,
  ...eslintConfigApps,
];
