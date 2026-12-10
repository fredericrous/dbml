# The fredericrous/dbml fork

This repository is a fork of [holistics/dbml](https://github.com/holistics/dbml)
(Apache-2.0, see `LICENSE`). It carries the language changes schema-studio
needs and publishes its own packages. Upstream's `@dbml/*` packages on npmjs
are not this code.

## What the fork changes

- `.forgejo/` (added): the publish workflow and its packaging script.
- `.github/workflows/fork-ci.yml` (added): the check every fork pull request
  reports (see Checks).
- `FORK.md` (added): this file.
- `packages/dbml-parse/vitest.config.ts` (added): runs the parse fuzz tests
  as their own vitest project with a 60 s test timeout (see Checks).
- `packages/dbml-parse` (modified): the built-in settings `collection`,
  `join`, `nest` and `home`, the ref edit helpers and the renameTable
  `Metadata` header fix; see its `CHANGELOG.md` and
  `git log upstream/master..master -- packages/dbml-parse`.
- `packages/dbml-parse` Metadata traces (modified): `overrides` on every
  Metadata target and `unappliedMetadata` on a table (blocks aimed at an
  injected column), in `src/core/global_modules/metadata/utils.ts` and
  `src/core/global_modules/table/interpret.ts`; carry both on every upstream
  merge of those files.
- `packages/dbml-parse` compiler speed (modified): cached query keys and
  member sets, and a front matter fast path. Upstream files touched:
  `src/compiler/index.ts`, `src/compiler/queries/files/fileKind.ts`,
  `src/core/lexer/lexer.ts`, `src/core/global_modules/index.ts`,
  `src/core/local_modules/index.ts`, `src/core/types/filepath.ts`,
  `src/core/types/nodes.ts`, `src/core/types/symbol/symbols.ts` and
  `src/core/types/symbol/metadata.ts`; added
  `src/compiler/queries/symbol/nestedSchemaMembers.ts`. **Merge-conflict
  prone:** `compiler/index.ts` (the query engine) and the `intern()` of
  `nodes.ts`, `symbols.ts` and `metadata.ts` are upstream's busiest files;
  on a conflict keep upstream's change and re-apply the fork's cache. The
  changes return the same results and are meant to go upstream.
- The published `package.json` of each package (modified at publish time
  only): name, version, description, repository, homepage, registry, core's
  `@dbml/parse` dependency, `FORK.md` added to `files`, and the lifecycle
  scripts and `gitHead` removed (the tarball is packed from a finished
  build). The committed `packages/*/package.json`
  stay as upstream has them, so upstream merges do not conflict there.

## Packages

| Package | Upstream | Registry |
|---|---|---|
| `@fredericrous/dbml-parse` | `@dbml/parse` | `https://git.daddyshome.fr/api/packages/fredericrous/npm/` |
| `@fredericrous/dbml-core` | `@dbml/core` | same |

A version is `<upstream version>-ss.<n>`, for example `13.1.1-ss.1`: the
upstream release the fork is based on, and the fork's own release count on
that base. Both packages always share the version.

Core depends on the parser through an npm alias,
`"@dbml/parse": "npm:@fredericrous/dbml-parse@<version>"`, so its
`import … from '@dbml/parse'` loads the fork's parser. A consumer pins both
the same way, exactly, and with the same version (two versions would mean
two parsers):

```json
"@dbml/core": "npm:@fredericrous/dbml-core@13.1.1-ss.1",
"@dbml/parse": "npm:@fredericrous/dbml-parse@13.1.1-ss.1"
```

Imports stay `@dbml/core` and `@dbml/parse`. The consumer needs the
`@fredericrous` scope mapped to the registry above, with the homelab client
certificate outside the cluster.

The registry advertises tarball URLs it cannot serve (Forgejo 15 encodes the
`@` and the `/` of the scope, then decodes only the `/`), so a fresh
`npm install` or `pnpm install` 404s, for every `@fredericrous/*` package.
Resolve without fetching, strip the tarball URLs from the lockfile so pnpm
derives the path form, then install:

```sh
pnpm install --lockfile-only
sed -i -E 's#, tarball: https://git\.daddyshome\.fr[^}]*##' pnpm-lock.yaml
! grep -q 'tarball: https://git.daddyshome.fr' pnpm-lock.yaml
pnpm install --frozen-lockfile
pnpm why @dbml/parse    # one version, @fredericrous/dbml-parse@<version>
```

## Releasing

A tag `fork-v<version>` on GitHub publishes both packages. The Forgejo pull
mirror `fredericrous/dbml` on git.daddyshome.fr picks the tag up and runs
`.forgejo/workflows/publish.yml`: it checks the tag against
`packages/*/package.json`, installs, builds, tests, stages renamed copies in
`.forgejo/out/` (ignored by git), packs and publishes. Its last lines are one
`OK published <name>@<version>` per package.

Rules:

- **Tags are immutable, versions are never reused.** Consumers pin exactly. A
  bad release is deleted (below) and its fix is `-ss.<n+1>`.
- **`-ss.0` is reserved for probes.** A `fork-v<x>-ss.0` tag runs every step,
  checks the token, and publishes with `--dry-run`: `OK dry-run …` lines,
  nothing in the registry. Delete the probe tag on GitHub afterwards.
- **A re-run is safe.** A version already in the registry with the same
  integrity is skipped; a different integrity fails the run.

The commands, from a clone with `origin` = the GitHub fork. They need the
homelab client certificate and a Forgejo token in `$TOK`, never printed
(`TOK=$(awk '/machine git.daddyshome.fr/{print $6}' ~/.netrc)`):

```sh
V=13.1.1-ss.1                       # <upstream version>-ss.<n>
FJ=https://git.daddyshome.fr/api/v1/repos/fredericrous/dbml
C=(curl --fail-with-body --silent --show-error \
   --cert ~/.config/mtls/daddyshome-client.crt --key ~/.config/mtls/daddyshome-client.key \
   -H "Authorization: token $TOK")

git tag -a "fork-v$V" -m "fork-v$V" origin/master
git push origin "fork-v$V"
"${C[@]}" -X POST "$FJ/mirror-sync"

# wait (up to 5 min) for the mirror to hold the tag
ok=
for i in $(seq 30); do "${C[@]}" -o /dev/null "$FJ/tags/fork-v$V" 2>/dev/null && { ok=1; break; }; sleep 10; done
[ -n "$ok" ] || { echo "FAILED: tag not mirrored after 5 min; run the mirror-sync line again" >&2; false; }

# wait (up to 40 min) for the run, then read its conclusion
ok=
for i in $(seq 240); do
  run=$("${C[@]}" "$FJ/actions/tasks?limit=20" | python3 -c "
import sys, json
for t in json.load(sys.stdin)['workflow_runs']:
    if t['head_branch'] == 'fork-v$V':
        print(t['status'], t['url']); break")
  case "$run" in
    success*) echo "OK $run"; ok=1; break ;;
    failure*|cancelled*|skipped*) echo "FAILED $run" >&2; ok=0; break ;;
  esac
  sleep 10
done
[ "$ok" = 1 ] || { [ -z "$ok" ] && echo "FAILED: no finished run after 40 min; re-run this wait" >&2; false; }
```

Then check a package: `npm view @fredericrous/dbml-core@$V dist.integrity
--registry https://git.daddyshome.fr/api/packages/fredericrous/npm/`.

**Deleting a bad release.** `DELETE` each version through the packages API,
`"${C[@]}" -X DELETE "https://git.daddyshome.fr/api/v1/packages/fredericrous/npm/@fredericrous%2Fdbml-core/$V"`
(and `dbml-parse`), then publish the fix as `-ss.<n+1>`.

**The token.** The mirror's repository secret `PKG_WRITE_TOKEN` is a
`write:package` token of the human owner (an org token gets read only, see
the homelab's Forgejo notes). The workflow checks that it authenticates;
only the first real publish proves its write scope, and a failed run is
safe to re-run. Anyone who can push a tag or a
workflow change to the GitHub fork can publish with it, since the mirror
runs what GitHub holds. To revoke it, delete the token in Forgejo
(Settings → Applications) and the secret in the mirror's Actions settings.

## Checks

Every pull request to `master`, and every push to it, runs
`.github/workflows/fork-ci.yml` on a GitHub-hosted `ubuntu-latest` runner:
install, build and test `dbml-parse` and `dbml-core`, the same build and
test steps the publish run takes. Its check is `fork test (parse, core)`.

The repository ruleset `fork check on master` requires that check, reported
by GitHub Actions, on the default branch: a pull request cannot merge, and a
push to `master` is refused, until the commit passed it. It covers branches
only, so pushing a `fork-v*` release tag is unchanged, and it has no bypass.
A push refused with "Repository rule violations found" means: push a branch
and open a pull request (`gh pr create --base master`). Any GitHub Actions
job named `fork test (parse, core)` satisfies the rule, one more reason to
disable new upstream workflows after a merge (below). Read it back, or
remove it:

```sh
id=$(gh api repos/fredericrous/dbml/rulesets \
  --jq '.[] | select(.name == "fork check on master") | .id')
# ${id:?} stops each call when no ruleset of that name exists
gh api "repos/fredericrous/dbml/rulesets/${id:?no such ruleset}" --jq '.rules'  # the list omits rules
gh api -X DELETE "repos/fredericrous/dbml/rulesets/${id:?no such ruleset}"     # remove it
```

The parse fuzz tests run past vitest's 5 s default test timeout on a loaded
runner, so `packages/dbml-parse/vitest.config.ts` (fork-only; vitest reads it
before `vite.config.ts`) runs `__tests__/fuzz/` as a `fuzz` project with a
60 s timeout, and every other test as a `parse` project with the default.
`yarn test` runs both. Should an upstream merge add a file of that name, keep
the two projects in it.

Upstream's own workflows (`test.yml`, `lint.yml`, `bearer.yml`,
`benchmark.yml`, `build-docs.yml`, `deploy-docs.yml`) run on `blacksmith-*`
runners that only holistics has, so they would queue forever here. They are
disabled on the fork through the Actions API, not edited: the files stay as
upstream has them and merges do not conflict. A merge can bring a new
upstream workflow, which starts active: its jobs sit queued on the merge pull
request (cancel them; they are not the fork's check). Disable it after each
merge:

```sh
R=repos/fredericrous/dbml/actions/workflows
gh api "$R" --jq '.workflows[] | select(.state == "active") | .path'
# each active path other than .github/workflows/fork-ci.yml and
# detect-changes.yml (called by test.yml only):
gh api -X PUT "$R/<file name>/disable"
```

## Merging upstream

On the first Monday of each month, and also when an upstream fix the fork
needs lands:

```sh
git fetch upstream
git rev-list --count master..upstream/master     # record it below
git switch -c merge/upstream-$(date +%F) origin/master
git merge upstream/master
(cd packages/dbml-parse && yarn test) && (cd packages/dbml-core && yarn test)
```

Open the PR on the fork, merge it once its `fork test (parse, core)` check
passed, disable any new upstream workflow (see Checks), then release `fork-v<new upstream
version>-ss.1` (or `-ss.<n+1>` when upstream's version did not move).
Upstream ships about a major a week, so a count of majors behind would call
for a merge every week: the monthly merge is the rule, and the early trigger
is time, more than 45 days since the last merge.

| Date | Upstream commits merged | Upstream version |
|---|---|---|
| 2026-12-09 | 0 (fork point, `eeb97505`) | 13.1.1 |
