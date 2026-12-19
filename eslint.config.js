const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'dist/', 'out/'] },
  js.configs.recommended,
  {
    // Electron main process + preload + tooling: Node / CommonJS
    files: ['src/main.js', 'src/preload.js', 'eslint.config.js', 'test/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    // Renderer and shared modules: plain browser scripts. Pure modules also export via
    // `module.exports` when loaded by Node tests, so allow the CommonJS globals too.
    files: ['src/**/*.js'],
    ignores: ['src/main.js', 'src/preload.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, module: 'writable', require: 'readonly' },
    },
  },
  {
    // UI tests pass functions to page.evaluate(), which run in the browser
    files: ['test/ui/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    rules: {
      'no-unused-vars': ['warn', { args: 'after-used', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
];
