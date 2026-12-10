// Modified by fredericrous/dbml, 2026: new file, tests for the `overrides` trace a Metadata block leaves on its target.
import { describe, expect, it } from 'vitest';
import Compiler from '@/compiler/index';
import { MemoryProjectLayout } from '@/compiler/projectLayout/layout';
import { DEFAULT_ENTRY } from '@/constants';

function compile (dbml: string) {
  const layout = new MemoryProjectLayout();
  layout.setSource(DEFAULT_ENTRY, dbml);
  const compiler = new Compiler(layout);
  const errors = compiler.parse.errors(DEFAULT_ENTRY);
  expect(errors.map((e) => e.diagnostic)).toEqual([]);
  return { db: compiler.parse.rawDb(DEFAULT_ENTRY)!, dbml };
}

// The overrides without their positions, plus the text each token points at
function summary (overrides: { key: string; from: string; token: { start: { offset: number }; end: { offset: number } } }[] | undefined, dbml: string) {
  return overrides?.map(({ key, from, token }) => ({ key, from, text: dbml.slice(token.start.offset, token.end.offset) }));
}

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
    expect(db.refs[0].overrides?.map(({ key, from }) => ({ key, from }))).toEqual([
      { key: 'nest', from: 'inline' },
      { key: 'nest', from: 'metadata' },
    ]);
  });

  it('records home set inline and in a block', () => {
    const { db } = compile(`${TABLES}Ref r: b.a_id > a.id [nest: 'x', home]
Metadata ref r { home: false }
`);
    expect(db.refs[0].home).toBe(false);
    expect(db.refs[0].overrides?.map(({ key, from }) => ({ key, from }))).toEqual([{ key: 'home', from: 'inline' }]);
  });
});

describe('Metadata overrides on other targets', () => {
  it('records a table note set inline and in a block', () => {
    const { db } = compile(`Table t [note: 'inline'] { id int }
Metadata table t { note: 'block' }
`);
    expect(db.tables[0].note?.value).toBe('block');
    expect(db.tables[0].overrides?.map(({ key, from }) => ({ key, from }))).toEqual([{ key: 'note', from: 'inline' }]);
  });

  it('records a headercolor whose property name differs from its key', () => {
    const { db } = compile(`Table t [headercolor: #111111] { id int }
Metadata table t { headercolor: #222222 }
`);
    expect(db.tables[0].overrides?.map(({ key, from }) => ({ key, from }))).toEqual([{ key: 'headercolor', from: 'inline' }]);
  });

  it('records a custom key set inline and in a block, case-insensitively', () => {
    const { db } = compile(`Table t [ss_owner: 'a'] { id int }
Metadata table t { SS_OWNER: 'b' }
`);
    expect(db.tables[0].overrides?.map(({ key, from }) => ({ key, from }))).toEqual([{ key: 'SS_OWNER', from: 'inline' }]);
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
    expect(column.overrides?.map(({ key, from }) => ({ key, from }))).toEqual([{ key: 'note', from: 'inline' }]);
  });
});
