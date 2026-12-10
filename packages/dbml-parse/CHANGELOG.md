# @dbml/parse: fredericrous/dbml fork changes

Changes this fork carries on top of upstream holistics/dbml. Upstream's own
release notes are in the repository's root `CHANGELOG.md`.

## Unreleased

### Collection settings

- `collection` and `join` are built-in table settings, inline or in a
  `Metadata table` block: `[collection: 'People']` sets `table.collection`,
  the unquoted `[collection: none]` sets it to `false` (the quoted `'none'`
  stays a label), and `[join]` or `join: true` sets `table.join`.
- `nest` and `home` are built-in ref settings, on a standalone ref or in a
  `Metadata ref` block: `[nest: 'items', home]` sets `ref.nest` and
  `ref.home`.
- On a column, `nest` and `home` belong to the column's inline ref: they are
  set on that ref (and on the column's `inline_refs`, also in a
  `TablePartial`) and never land in the column's `metadata`. A column with no
  inline ref, or several, is a compile error.
- `collection` and `join` are refused on a `TablePartial` header.

**Breaking for files that used these four names as custom metadata.** They
were free-form keys before and compiled with any scalar value; now a value of
another shape (`[join: 'x']`, `[nest]` on a column with no `ref:`) is an
error.

### Metadata overrides

- A `Metadata` block that sets a key its target already had now leaves a
  trace: the element's `overrides` array gets `{ key, token, from }`, with
  `key` as the block wrote it, `token` the block entry's position and `from`
  what it replaced, `'inline'` (the element's own setting or metadata) or
  `'metadata'` (an earlier block's). The block's value still wins, as before.
  An element with no such clash has no `overrides` property, so its
  `rawDb` output is unchanged. Holds for every Metadata target (table,
  column, ref, dep, table group, note, arch node and group).
- A `Metadata column` block aimed at a column a `~partial` injected applies
  nowhere, as upstream (the table holds no field of its own for it). Each key
  such a block sets is now recorded on the table's `unappliedMetadata` array
  as `{ column, key, token }`, so a consumer can say the block has no effect.
  A table with no such block has no `unappliedMetadata` property.

### Edit helpers

- `updateElementSetting` on a ref edits `nest`/`home` of an inline ref in its
  column's setting list. When another setting moves an inline ref out to a
  standalone `Ref:`, its `nest`/`home` move with it.
- A ref target can be named: `{ kind: 'ref', name, schema? }` (a ref name
  is never schema-qualified, so a named ref is in the default schema). An
  endpoint with a `schemaName` only matches a table in that schema.
- No edit (the source unchanged, an empty edit list) now also means the
  target was ambiguous: it matches two refs (before: the first one won), or
  names an inline ref's `nest`/`home` on a column with several inline refs.
- Type change: `RefIdentifier` is now a union of `EndpointRefIdentifier` and
  `NamedRefIdentifier`, where `endpoints` is optional; a caller that reads
  `target.endpoints` from a `RefIdentifier` narrows it first
  (`target.name === undefined`).
- `updateElementMetadata` accepts a named ref (`Metadata Ref <name>`); an
  anonymous or inline ref gives no edit.

### Speed

Same results, less work per compile. On a 1 MB model of 11,904 small tables
the compile takes about 1.95x less CPU and 2.5x less wall time (14.0 s to
7.2 s CPU, 15.5 s to 6.1 s wall, on a loaded host; schema-studio's
`docs/programmes/schema-studio/t43-assets/` has the bench and the numbers):

- A `Filepath` builds its path, key and interned id once.
- Nodes, symbols and metadata keep their interned key (private fields, so
  field-by-field comparisons do not see them).
- `inNestedSchema` reads a set built once per program or schema by the new
  `nestedSchemaMembers` query, instead of scanning every member per lookup
  (quadratic in the number of tables).
- A file that does not open with a `---` fence skips the `fileKind` query on
  every module dispatch, and `frontMatter` no longer lexes it a second time.
- Global queries cache falsy results too.

### Fixes

- `renameTable` and `renameTableEdit` rename `Metadata column <table>.<col>`
  headers (plain or schema-qualified) with their table.
- A file first compiled while missing (an unresolved `use`) is parsed again
  once it is added; the importer no longer reports its tables missing.

### Tests

- The property test "should not produce valid elements for garbage input"
  asserts through parse plus validate: `_:#` and `_{}` are well-formed
  element declarations (`_` starts an identifier) that only the validator
  rejects, so the parse-only assertion failed at random. Both run as fixed
  examples, and `_:#` has its own regression tests.
