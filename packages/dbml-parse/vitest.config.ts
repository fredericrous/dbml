// Added by fredericrous/dbml, 2026 (fork-only; upstream has no such file, so
// upstream merges leave it alone). vitest reads this file before
// vite.config.ts; `vite build` still reads vite.config.ts only.
//
// The parse fuzz tests run past vitest's 5 s default test timeout on a loaded
// runner, which made the required `fork test (parse, core)` check fail at
// random. They run as their own project with a longer timeout; every other
// test keeps the default. See FORK.md, "Checks".
import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

const FUZZ = '__tests__/fuzz/**';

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
          exclude: [...configDefaults.exclude, FUZZ],
        },
      },
      {
        extends: true,
        test: {
          name: 'fuzz',
          include: [`${FUZZ}/*.test.ts`],
          testTimeout: FUZZ_TIMEOUT_MS,
        },
      },
    ],
  },
}));
