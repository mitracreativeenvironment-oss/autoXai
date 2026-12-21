const { execFileSync } = require('node:child_process');
const { mkdirSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const esbuild = require('esbuild');

const testFiles = [
  'tests/privacy.test.ts',
  'tests/quickActions.test.ts',
  'tests/errors.test.ts',
  'tests/githubUrl.test.ts',
  'tests/sensitiveFiles.test.ts',
  'tests/backup.test.ts',
  'tests/routing.test.ts',
  'tests/orchestrator.test.ts',
  'tests/modelSelector.test.ts',
  'tests/autoDetect.test.ts',
  'tests/video.test.ts',
  'tests/skillsPrompt.test.ts',
  'tests/mediaRequest.test.ts',
  'tests/mediaOutput.test.ts',
  'tests/openaiCompatible.test.ts',
  'tests/mediaOutputService.test.ts',
  'tests/mediaGenerationService.test.ts',
  'tests/comfyUiImageProvider.test.ts',
  'tests/comfyUiVideoProvider.test.ts',
  'tests/comfyUiAudioProvider.test.ts',
    'tests/mediaSupport.test.ts',
      'tests/comfyModelScanner.test.ts',
      'tests/comfyUiInstaller.test.ts',
        'tests/audioTabRender.test.tsx',
  ];

const outDir = join(__dirname, '..', 'dist-test');

async function main() {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const mockPath = join(__dirname, 'vscode-mock.js');

  await esbuild.build({
    entryPoints: testFiles,
    bundle: true,
    platform: 'node',
    format: 'cjs',
        target: 'node20',
            jsx: 'automatic',
            outdir: outDir,
    alias: {
      vscode: mockPath,
    },
    logLevel: 'silent',
  });

  const builtFiles = testFiles.map((file) =>
      join(outDir, file.replace(/^tests\//, '').replace(/\.tsx?$/, '.js')),
    );

  try {
    execFileSync(process.execPath, ['--test', ...builtFiles], {
      stdio: 'inherit',
    });
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
