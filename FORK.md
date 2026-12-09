# The fredericrous/dbml fork

This repository is a fork of [holistics/dbml](https://github.com/holistics/dbml)
(Apache-2.0, see `LICENSE`). It carries the language changes schema-studio
needs and publishes its own packages. Upstream's `@dbml/*` packages on npmjs
are not this code.

## What the fork changes

- `.forgejo/` (added): the publish workflow and its packaging script.
- `FORK.md` (added): this file.
- `packages/dbml-parse` (modified once the built-in settings land): see its
  `CHANGELOG.md` and `git log upstream/master..master -- packages/dbml-parse`.
- The published `package.json` of each package (modified at publish time
  only): name, version, description, repository, homepage, registry, and
  core's `@dbml/parse` dependency. The committed `packages/*/package.json`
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
certificate outside the cluster. After `npm install`, rewrite the lockfile's
encoded tarball URLs to the path form, and check none are left:

```sh
sed -i 's#/npm/%40fredericrous%2F\([a-z-]*\)/-/#/npm/@fredericrous/\1/-/#g' package-lock.json
! grep -q '%40fredericrous%2F' package-lock.json
npm ls @dbml/parse    # one copy, @fredericrous/dbml-parse@<version>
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
for i in $(seq 30); do "${C[@]}" -o /dev/null "$FJ/tags/fork-v$V" 2>/dev/null && break; sleep 10; done \
  || { echo "tag not mirrored yet: run the mirror-sync line again"; false; }

# wait (up to 40 min) for the run, then read its conclusion
for i in $(seq 240); do
  run=$("${C[@]}" "$FJ/actions/tasks?limit=20" | python3 -c "
import sys, json
for t in json.load(sys.stdin)['workflow_runs']:
    if t['head_branch'] == 'fork-v$V' or t.get('display_title','').endswith('fork-v$V'):
        print(t['status'], t['url']); break")
  case "$run" in success*) echo "OK $run"; break ;; failure*|cancelled*|skipped*) echo "FAILED $run"; false; break ;; esac
  sleep 10
done
```

Then check a package: `npm view @fredericrous/dbml-core@$V dist.integrity
--registry https://git.daddyshome.fr/api/packages/fredericrous/npm/`.

**Deleting a bad release.** `DELETE` each version through the packages API,
`"${C[@]}" -X DELETE "https://git.daddyshome.fr/api/v1/packages/fredericrous/npm/@fredericrous%2Fdbml-core/$V"`
(and `dbml-parse`), then publish the fix as `-ss.<n+1>`.

**The token.** The mirror's repository secret `PKG_WRITE_TOKEN` is a
`write:package` token of the human owner. Anyone who can push a tag or a
workflow change to the GitHub fork can publish with it, since the mirror
runs what GitHub holds. To revoke it, delete the token in Forgejo
(Settings → Applications) and the secret in the mirror's Actions settings.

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

Open the PR on the fork, merge it, then release `fork-v<new upstream
version>-ss.1` (or `-ss.<n+1>` when upstream's version did not move).
Upstream ships about a major a week, so the monthly merge is the rule; merge
early when the fork is more than 45 days behind.

| Date | Upstream commits merged | Upstream version |
|---|---|---|
| 2026-12-09 | 0 (fork point, `eeb97505`) | 13.1.1 |
