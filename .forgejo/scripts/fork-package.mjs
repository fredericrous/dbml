#!/usr/bin/env node
// Copies the built @dbml/parse and @dbml/core into .forgejo/out/ and
// rewrites the copies' package.json for the fork's own names, so the
// committed packages/*/package.json stay identical to upstream's.
// See FORK.md. Usage: fork-package.mjs <version>   (e.g. 13.1.1-ss.1)
// Exit: 0 done, 2 usage or bad version, 1 any other failure.
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCOPE = '@fredericrous';
export const REGISTRY = 'https://git.daddyshome.fr/api/packages/fredericrous/npm/';
export const REPOSITORY = 'https://github.com/fredericrous/dbml';
export const VERSION_RE = /^\d+\.\d+\.\d+-ss\.\d+$/;

// [upstream dir, fork name, upstream name]
export const PACKAGES = [
  ['dbml-parse', `${SCOPE}/dbml-parse`, '@dbml/parse'],
  ['dbml-core', `${SCOPE}/dbml-core`, '@dbml/core'],
];

export class UsageError extends Error {}

// Pure: the fork manifest for one upstream manifest.
export function rewriteManifest (manifest, forkName, version) {
  const out = structuredClone(manifest);
  const upstreamName = manifest.name;
  out.name = forkName;
  out.version = version;
  out.description = `Fork of ${upstreamName} (modified, see FORK.md): ${manifest.description ?? ''}`.trim();
  out.repository = { type: 'git', url: `git+${REPOSITORY}.git` };
  out.homepage = `${REPOSITORY}/blob/master/FORK.md`;
  out.publishConfig = { registry: REGISTRY };
  // npm packs LICENSE on its own; FORK.md must be listed.
  if (Array.isArray(out.files) && !out.files.includes('FORK.md')) out.files = [...out.files, 'FORK.md'];
  delete out.gitHead;
  // The tarball is packed from a finished build: no lifecycle script runs.
  if (out.scripts) {
    for (const s of ['prepare', 'prepublish', 'prepublishOnly', 'prepack', 'postpack']) delete out.scripts[s];
  }
  if (upstreamName === '@dbml/core') {
    if (!out.dependencies || !out.dependencies['@dbml/parse']) {
      throw new Error('@dbml/core has no @dbml/parse dependency to alias');
    }
    out.dependencies['@dbml/parse'] = `npm:${SCOPE}/dbml-parse@${version}`;
  }
  return out;
}

export function stage (root, version, outDir = join(root, '.forgejo', 'out')) {
  if (!VERSION_RE.test(version ?? '')) {
    throw new UsageError(`bad version '${version ?? ''}': expected <upstream semver>-ss.<n>, e.g. 13.1.1-ss.1`);
  }
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const staged = [];
  for (const [dir, forkName, upstreamName] of PACKAGES) {
    const src = join(root, 'packages', dir);
    const manifest = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'));
    if (manifest.name !== upstreamName) throw new Error(`${src}/package.json is ${manifest.name}, expected ${upstreamName}`);
    const upstreamVersion = version.replace(/-ss\.\d+$/, '');
    if (manifest.version !== upstreamVersion) {
      throw new Error(`${upstreamName} is ${manifest.version} in packages/${dir}, the version names ${upstreamVersion}`);
    }
    const dest = join(outDir, dir);
    mkdirSync(dest, { recursive: true });
    for (const f of manifest.files ?? []) {
      if (/[*?!]/.test(f)) throw new Error(`packages/${dir}: unsupported files entry '${f}' (globs are not copied)`);
    }
    for (const f of [...(manifest.files ?? []), 'README.md', 'LICENSE']) {
      const p = join(src, f);
      if (existsSync(p)) cpSync(p, join(dest, f), { recursive: true });
      else if ((manifest.files ?? []).includes(f)) throw new Error(`packages/${dir}/${f} is missing: build first`);
    }
    // LICENSE lives at the repository root upstream.
    if (!existsSync(join(dest, 'LICENSE'))) cpSync(join(root, 'LICENSE'), join(dest, 'LICENSE'));
    cpSync(join(root, 'FORK.md'), join(dest, 'FORK.md'));
    const forked = rewriteManifest(manifest, forkName, version);
    writeFileSync(join(dest, 'package.json'), `${JSON.stringify(forked, null, 2)}\n`);
    console.error(`staged ${forkName}@${version} from packages/${dir}`);
    staged.push(dest);
  }
  return staged;
}

// realpath: a symlinked path (macOS /var -> /private/var) must still count as main.
const isMain = process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  try {
    if (args.length !== 1) throw new UsageError('usage: fork-package.mjs <version>   (e.g. 13.1.1-ss.1)');
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    for (const p of stage(root, args[0])) console.log(p);
  } catch (e) {
    console.error(`fork-package: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(e instanceof UsageError ? 2 : 1);
  }
}
