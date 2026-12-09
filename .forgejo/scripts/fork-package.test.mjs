// node --test .forgejo/scripts
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGISTRY, rewriteManifest, stage } from './fork-package.mjs';

const script = fileURLToPath(new URL('./fork-package.mjs', import.meta.url));
// A child node inherits NODE_TEST_CONTEXT and would run as a test file.
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

const roots = [];
after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

function fakeRoot (coreDeps = { '@dbml/parse': '^13.1.1' }) {
  const root = mkdtempSync(join(tmpdir(), 'fork-package-'));
  roots.push(root);
  writeFileSync(join(root, 'LICENSE'), 'Apache-2.0\n');
  writeFileSync(join(root, 'FORK.md'), '# fork\n');
  const pkgs = {
    'dbml-parse': { name: '@dbml/parse', version: '13.1.1', files: ['dist'], scripts: { build: 'x', prepare: 'npm run build' } },
    'dbml-core': { name: '@dbml/core', version: '13.1.1', files: ['lib', 'types'], dependencies: coreDeps, scripts: { prepublish: 'npm run build' }, gitHead: 'abc' },
  };
  for (const [dir, m] of Object.entries(pkgs)) {
    const d = join(root, 'packages', dir);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'package.json'), JSON.stringify(m));
    for (const f of m.files) { mkdirSync(join(d, f)); writeFileSync(join(d, f, 'index.js'), '1'); }
  }
  return root;
}

test('rewrites every field and aliases the parser in core', () => {
  const root = fakeRoot();
  const before = readFileSync(join(root, 'packages/dbml-core/package.json'), 'utf8');
  const [parse, core] = stage(root, '13.1.1-ss.4');
  const p = JSON.parse(readFileSync(join(parse, 'package.json'), 'utf8'));
  const c = JSON.parse(readFileSync(join(core, 'package.json'), 'utf8'));
  assert.equal(p.name, '@fredericrous/dbml-parse');
  assert.equal(c.name, '@fredericrous/dbml-core');
  assert.equal(p.version, '13.1.1-ss.4');
  assert.equal(c.dependencies['@dbml/parse'], 'npm:@fredericrous/dbml-parse@13.1.1-ss.4');
  assert.equal(c.publishConfig.registry, REGISTRY);
  assert.match(c.description, /^Fork of @dbml\/core \(modified/);
  assert.equal(p.scripts.prepare, undefined);
  assert.equal(c.scripts.prepublish, undefined);
  assert.equal(c.gitHead, undefined);
  assert.ok(c.files.includes('FORK.md'));
  assert.equal(readFileSync(join(core, 'FORK.md'), 'utf8'), '# fork\n');
  assert.ok(readFileSync(join(core, 'LICENSE'), 'utf8'));
  assert.ok(readFileSync(join(core, 'lib/index.js'), 'utf8'));
  // the source tree is untouched
  assert.equal(readFileSync(join(root, 'packages/dbml-core/package.json'), 'utf8'), before);
});

test('core without a parser dependency fails', () => {
  assert.throws(() => rewriteManifest({ name: '@dbml/core', dependencies: {} }, 'x', '1.0.0-ss.1'), /no @dbml\/parse/);
});

test('a version whose upstream part differs from the packages fails', () => {
  assert.throws(() => stage(fakeRoot(), '13.2.0-ss.1'), /is 13\.1\.1 in packages\/dbml-parse, the version names 13\.2\.0/);
});

test('a missing root FORK.md fails naming it', () => {
  const root = fakeRoot();
  rmSync(join(root, 'FORK.md'));
  assert.throws(() => stage(root, '13.1.1-ss.1'), /FORK\.md/);
});

test('a glob in files is refused', () => {
  const root = fakeRoot();
  const p = join(root, 'packages/dbml-parse/package.json');
  writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, 'utf8')), files: ['dist', '!**/*.map'] }));
  assert.throws(() => stage(root, '13.1.1-ss.1'), /unsupported files entry/);
});

test('the staging dir is emptied first', () => {
  const root = fakeRoot();
  const out = join(root, '.forgejo', 'out');
  mkdirSync(join(out, 'stale'), { recursive: true });
  stage(root, '13.1.1-ss.1');
  assert.equal(existsSync(join(out, 'stale')), false);
});

test('CLI exit codes: 2 on usage or bad version, 0 on success', () => {
  for (const args of [[], ['13.1.1'], ['fork-v13.1.1-ss.1'], ['1', '2']]) {
    const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
    assert.equal(r.status, 2, `args ${JSON.stringify(args)}`);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /fork-package:/);
  }
  const root = fakeRoot();
  mkdirSync(join(root, '.forgejo', 'scripts'), { recursive: true });
  cpSync(script, join(root, '.forgejo', 'scripts', 'fork-package.mjs'));
  const out = execFileSync(process.execPath, [join(root, '.forgejo', 'scripts', 'fork-package.mjs'), '13.1.1-ss.1'], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] });
  assert.equal(out.trim().split('\n').length, 2);
});
