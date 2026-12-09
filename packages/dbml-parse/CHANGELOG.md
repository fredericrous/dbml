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

### Edit helpers

- `updateElementSetting` on a ref edits `nest`/`home` of an inline ref in its
  column's setting list. When another setting moves an inline ref out to a
  standalone `Ref:`, its `nest`/`home` move with it.
- A ref target can be named: `{ kind: 'ref', name, schema? }`. An endpoint
  with a `schemaName` only matches a table in that schema, and a target that
  matches two refs gives no edit.
- `updateElementMetadata` accepts a named ref (`Metadata Ref <name>`); an
  anonymous or inline ref gives no edit.

### Fixes

- `renameTable` and `renameTableEdit` rename `Metadata column <table>.<col>`
  headers (plain or schema-qualified) with their table.
