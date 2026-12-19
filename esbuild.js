const esbuild = require('esbuild');

const isProduction = process.argv.includes('--production');
const isWatch = process.argv.includes('--watch');

/** @type {import('esbuild').Plugin} */
const problemMatcherPlugin = (label) => ({
  name: `problem-matcher-${label}`,
  setup(build) {
    build.onStart(() => {
      console.log(`[${label}] build started`);
    });
    build.onEnd((result) => {
      for (const { text, location } of result.errors) {
        console.error(`[${label}] ERROR: ${text}`);
        if (location) {
          console.error(`  ${location.file}:${location.line}:${location.column}`);
        }
      }
      console.log(`[${label}] build finished`);
    });
  },
});

/** @type {import('esbuild').BuildOptions} */
const extensionConfig = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  format: 'cjs',
  minify: isProduction,
  sourcemap: !isProduction,
  sourcesContent: false,
  platform: 'node',
  target: 'node20',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  logLevel: 'silent',
  plugins: [problemMatcherPlugin('extension')],
};

/** @type {import('esbuild').BuildOptions} */
const webviewConfig = {
  entryPoints: ['src/webview/index.tsx'],
  bundle: true,
  format: 'iife',
  minify: isProduction,
  sourcemap: !isProduction,
  sourcesContent: false,
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  outfile: 'dist/webview.js',
  logLevel: 'silent',
  plugins: [problemMatcherPlugin('webview')],
};

async function main() {
  if (isWatch) {
    const extCtx = await esbuild.context(extensionConfig);
    const webCtx = await esbuild.context(webviewConfig);
    await Promise.all([extCtx.watch(), webCtx.watch()]);
    console.log('Watching extension and webview bundles...');
    return;
  }

  await Promise.all([esbuild.build(extensionConfig), esbuild.build(webviewConfig)]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
