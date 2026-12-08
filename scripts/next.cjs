const { dirname } = require('node:path');

if (process.platform === 'win32') {
  // Application Control can block the native SWC addon. Webpack supports the portable compiler.
  process.env.NEXT_TEST_WASM = '1';
  process.env.NEXT_TEST_WASM_DIR = dirname(require.resolve('@next/swc-wasm-nodejs'));
  process.argv.splice(3, 0, '--webpack');
}

require('next/dist/bin/next');
