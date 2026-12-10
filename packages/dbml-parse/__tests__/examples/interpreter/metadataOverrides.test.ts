// Modified by fredericrous/dbml, 2026: new file, tests for the `overrides` trace a Metadata block leaves on its target.
import { describe, expect, it } from 'vitest';
import Compiler from '@/compiler/index';
import { MemoryProjectLayout } from '@/compiler/projectLayout/layout';
import { DEFAULT_ENTRY } from '@/constants';
import { Filepath } from '@/core/types/filepath';
import type { Database, MetadataOverride } from '@/core/types/schemaJson';
import { getDatabase, setupCompiler } from './multifile/utils';

function compile (dbml: string) {
  const layout = new MemoryProjectLayout();
  layout.setSource(DEFAULT_ENTRY, dbml);
  const compiler = new Compiler(layout);
  const errors = compiler.parse.errors(DEFAULT_ENTRY);
  expect(errors.map((e) => e.diagnostic)).toEqual([]);
  return { db: compiler.parse.rawDb(DEFAULT_ENTRY)!, dbml };
}

// An architecture file: its nodes and groups are in the interpreted database
function compileArch (source: string): Database {
  const entry = Filepath.from('/main.arch.dbml');
  const layout = new MemoryProjectLayout();
  layout.setSource(entry, `---\ndiagram_type: arch\n---\n${source}`);
  const compiler = new Compiler(layout);
  const interpreted = compiler.interpretFile(entry);
  expect(interpreted.getErrors()).toEqual([]);
  return interpreted.getValue() as Database;
}

// The overrides without their positions, plus the text each token points at
function summary (overrides: readonly MetadataOverride[] | undefined, dbml: string) {
  return overrides?.map(({ key, from, token }) => ({ key, from, text: dbml.slice(token.start.offset, token.end.offset) }));
}

const keysAndSources = (overrides: readonly MetadataOverride[] | undefined) => overrides?.map(({ key, from }) => ({ key, from }));

const TABLES = `Table a { id int [pk] }
Table b { a_id int }
`;

describe('Metadata overrides on a ref', () => {
  it('records the inline nest a block replaces, and the block still wins', () => {
    const { db, dbml } = compile(`${TABLES}Ref r: b.a_id > a.id [nest: 'x']
Metadata ref r { nest: 'y' }
`);
    const ref = db.refs[0];
    expect(ref.nest).toBe('y');
    expect(summary(ref.overrides, dbml)).toEqual([{ key: 'nest', from: 'inline', text: "nest: 'y'" }]);
  });

  it('records nothing when only a block sets nest', () => {
    const { db } = compile(`${TABLES}Ref r: b.a_id > a.id
Metadata ref r { nest: 'y' }
`);
    expect(db.refs[0].nest).toBe('y');
    expect('overrides' in db.refs[0]).toBe(false);
  });

  it('records nothing when only the ref sets nest', () => {
    const { db } = compile(`${TABLES}Ref r: b.a_id > a.id [nest: 'x']
`);
    expect('overrides' in db.refs[0]).toBe(false);
  });

  it('records one metadata override for two blocks with no inline value', () => {
    const { db, dbml } = compile(`${TABLES}Ref r: b.a_id > a.id
Metadata ref r { nest: 'y' }
Metadata ref r { nest: 'z' }
`);
    expect(db.refs[0].nest).toBe('z');
    expect(summary(db.refs[0].overrides, dbml)).toEqual([{ key: 'nest', from: 'metadata', text: "nest: 'z'" }]);
  });

  it('records two overrides for an inline value and two blocks', () => {
    const { db } = compile(`${TABLES}Ref r: b.a_id > a.id [nest: 'x']
Metadata ref r { nest: 'y' }
Metadata ref r { nest: 'z' }
`);
    expect(keysAndSources(db.refs[0].overrides)).toEqual([
      { key: 'nest', from: 'inline' },
      { key: 'nest', from: 'metadata' },
    ]);
  });

  it('records home set inline and in a block', () => {
    const { db } = compile(`${TABLES}Ref r: b.a_id > a.id [nest: 'x', home]
Metadata ref r { home: false }
`);
    expect(db.refs[0].home).toBe(false);
    expect(keysAndSources(db.refs[0].overrides)).toEqual([{ key: 'home', from: 'inline' }]);
  });
});

describe('Metadata overrides on other targets', () => {
  it('records a table note set inline and in a block', () => {
    const { db } = compile(`Table t [note: 'inline'] { id int }
Metadata table t { note: 'block' }
`);
    expect(db.tables[0].note?.value).toBe('block');
    expect(keysAndSources(db.tables[0].overrides)).toEqual([{ key: 'note', from: 'inline' }]);
  });

  it('records a headercolor whose property name differs from its key', () => {
    const { db } = compile(`Table t [headercolor: #111111] { id int }
Metadata table t { headercolor: #222222 }
`);
    expect(keysAndSources(db.tables[0].overrides)).toEqual([{ key: 'headercolor', from: 'inline' }]);
  });

  it('records a custom key set inline and in a block, case-insensitively', () => {
    const { db } = compile(`Table t [ss_owner: 'a'] { id int }
Metadata table t { SS_OWNER: 'b' }
`);
    expect(keysAndSources(db.tables[0].overrides)).toEqual([{ key: 'SS_OWNER', from: 'inline' }]);
  });

  it('records nothing for a table whose block sets keys it did not have', () => {
    const { db } = compile(`Table t [collection: 'People'] { id int }
Metadata table t {
  note: 'block'
  join: true
  ss_owner: 'a'
}
`);
    expect('overrides' in db.tables[0]).toBe(false);
  });

  it('records a column note set inline and in a block', () => {
    const { db } = compile(`Table t { id int [note: 'inline'] }
Metadata column t.id { note: 'block' }
`);
    const column = db.tables[0].fields[0];
    expect(column.note?.value).toBe('block');
    expect(keysAndSources(column.overrides)).toEqual([{ key: 'note', from: 'inline' }]);
  });

  it('records a dep note set inline and in a block', () => {
    const { db } = compile(`Table a { id int }
Table b { id int }
Dep d: a -> b [note: 'inline']
Metadata dep d {
  note: 'block'
}
`);
    expect(keysAndSources(db.deps[0].overrides)).toEqual([{ key: 'note', from: 'inline' }]);
  });

  it('records a table group color set inline and in a block', () => {
    const { db } = compile(`Table a { id int }
TableGroup g [color: #111111] { a }
Metadata tablegroup g {
  color: #222222
}
`);
    expect(keysAndSources(db.tableGroups[0].overrides)).toEqual([{ key: 'color', from: 'inline' }]);
  });

  it('records a sticky note color set inline and in a block', () => {
    const { db } = compile(`Note memo [color: #111111] {
  'hello'
}
Metadata note memo {
  color: #222222
}
`);
    expect(keysAndSources(db.notes[0].overrides)).toEqual([{ key: 'color', from: 'inline' }]);
  });
});

describe('Metadata overrides on architecture elements', () => {
  it('records nothing for a block that sets settings the node did not have, though the node starts with settings and a null note', () => {
    const db = compileArch(`Server api [color: #111111]
Metadata api {
  style: dashed
  note: 'block'
}
`);
    const node = db.nodes!.find((n) => n.name === 'api')!;
    expect(node.settings.style).toBe('dashed');
    expect('overrides' in node).toBe(false);
  });

  it('records a node color set inline and in a block', () => {
    const db = compileArch(`Server api [color: #111111]
Metadata api {
  color: #222222
}
`);
    const node = db.nodes!.find((n) => n.name === 'api')!;
    expect(keysAndSources(node.overrides)).toEqual([{ key: 'color', from: 'inline' }]);
  });

  it('records a group setting set inline and in a block', () => {
    const db = compileArch(`Server api
Group g [stacked] { api }
Metadata g {
  stacked: false
}
`);
    const group = db.groups!.find((g) => g.name === 'g')!;
    expect(keysAndSources(group.overrides)).toEqual([{ key: 'stacked', from: 'inline' }]);
  });
});

describe('Metadata blocks on a column a TablePartial injected', () => {
  const PARTIAL = `TablePartial base [note: 'p'] {
  created_at timestamp [note: 'from base']
}
`;

  it('records each key in unappliedMetadata and applies it nowhere, as upstream', () => {
    const before = compile(`${PARTIAL}Table orders {
  id int
  ~base
}
`).db;
    const { db, dbml } = compile(`${PARTIAL}Table orders {
  id int
  ~base
}
Metadata column orders.created_at {
  note: 'x'
  ss_pii: true
}
`);
    const table = db.tables[0];
    const traced = table.unappliedMetadata?.map(({ column, key, token }) => ({
      column,
      key,
      text: dbml.slice(token.start.offset, token.end.offset),
    }));
    expect(traced).toEqual([
      { column: 'created_at', key: 'note', text: "note: 'x'" },
      { column: 'created_at', key: 'ss_pii', text: 'ss_pii: true' },
    ]);
    expect(table.fields).toEqual(before.tables[0].fields);
    expect(table.note).toEqual(before.tables[0].note);
    expect(db.tablePartials).toEqual(before.tablePartials);
  });

  it('records one entry per block when two blocks set the same key', () => {
    const { db } = compile(`${PARTIAL}Table orders {
  id int
  ~base
}
Metadata column orders.created_at {
  note: 'x'
}
Metadata column orders.created_at {
  note: 'y'
}
`);
    expect(db.tables[0].unappliedMetadata?.map(({ column, key }) => ({ column, key }))).toEqual([
      { column: 'created_at', key: 'note' },
      { column: 'created_at', key: 'note' },
    ]);
  });

  it('applies a block to the table\'s own column of the same name, and records nothing', () => {
    const { db } = compile(`${PARTIAL}Table orders {
  id int
  created_at timestamp
  ~base
}
Metadata column orders.created_at {
  note: 'x'
}
`);
    const table = db.tables[0];
    expect('unappliedMetadata' in table).toBe(false);
    expect(table.fields.find((f) => f.name === 'created_at')?.note?.value).toBe('x');
  });

  it('records a block written in the file that imports the table, with that file\'s position', () => {
    const main = `use {
  table orders
  tablepartial base
} from './tables.dbml'
Metadata column orders.created_at {
  note: 'x'
}
`;
    const { compiler } = setupCompiler({
      '/tables.dbml': `${PARTIAL}Table orders {
  id int
  ~base
}
`,
      '/main.dbml': main,
    });
    const orders = getDatabase(compiler, '/main.dbml').tables.find((t) => t.name === 'orders')!;
    const traced = orders.unappliedMetadata?.map(({ column, key, token }) => ({
      column,
      key,
      text: main.slice(token.start.offset, token.end.offset),
    }));
    expect(traced).toEqual([{ column: 'created_at', key: 'note', text: "note: 'x'" }]);
  });

  it('records nothing when no block targets an injected column', () => {
    const { db } = compile(`${PARTIAL}Table orders {
  id int
  ~base
}
Metadata table orders {
  note: 'x'
}
`);
    expect('unappliedMetadata' in db.tables[0]).toBe(false);
  });
});
