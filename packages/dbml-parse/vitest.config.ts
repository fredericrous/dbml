// Modified by fredericrous/dbml, 2026: new file (fork-only; upstream has no
// such file, so upstream merges leave it alone). vitest reads this file before
// vite.config.ts; `vite build` still reads vite.config.ts only.
//
// The parse fuzz tests run past vitest's 5 s default test timeout on a loaded
// runner, which made the required `fork test (parse, core)` check fail at
// random. They run as their own project with a longer timeout; every other
// test keeps the default. See FORK.md, "Checks".
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

const FUZZ_DIR = '__tests__/fuzz';

// Slowest fuzz test measured on a loaded host (load ~22): 5.0 s. About 3x that
// is 15 s; 60 s is the floor, so a slower runner does not go red at random.
const FUZZ_TIMEOUT_MS = 60_000;

export default mergeConfig(viteConfig, defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'parse',
          exclude: [...configDefaults.exclude, `${FUZZ_DIR}/**`],
        },
      },
      {
        extends: true,
        test: {
          name: 'fuzz',
          // the default file patterns, so each test file is in exactly one project
          include: configDefaults.include.map((glob) => `${FUZZ_DIR}/${glob}`),
          testTimeout: FUZZ_TIMEOUT_MS,
        },
      },
    ],
  },
}));
