// Modified by fredericrous/dbml, 2026: `nest`/`home` on named, anonymous and inline refs.
import { describe, expect, it } from 'vitest';
import Compiler from '@/compiler/index';
import { MemoryProjectLayout } from '@/compiler/projectLayout/layout';
import { DEFAULT_ENTRY } from '@/constants';
import { MetadataKind, SymbolKind } from '@/core/types/symbol';
import type { ElementIdentifier } from '@/compiler/queries/transform/types';

function update (dbml: string, target: ElementIdentifier, settingName: string, value: string | null | undefined) {
  const layout = new MemoryProjectLayout();
  layout.setSource(DEFAULT_ENTRY, dbml);
  const compiler = new Compiler(layout);
  return compiler.updateElementSetting(DEFAULT_ENTRY, target, settingName, value);
}

describe('updateElementSetting - table', () => {
  it('adds a setting to a table with no settings', () => {
    const dbml = `Table users {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'headercolor', '#FF0000');
    expect(result).toContain('[headercolor: #FF0000]');
  });

  it('updates an existing setting on a table', () => {
    const dbml = `Table users [headercolor: #000000] {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'headercolor', '#FF0000');
    expect(result).toContain('headercolor: #FF0000');
    expect(result).not.toContain('#000000');
  });

  it('removes a setting when value is null', () => {
    const dbml = `Table users [headercolor: #FF0000] {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'headercolor', null);
    expect(result).not.toContain('headercolor');
    expect(result).not.toContain('#FF0000');
  });

  it('returns original source when setting to remove does not exist', () => {
    const dbml = `Table users {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'headercolor', null);
    expect(result).toBe(dbml);
  });

  it('returns original source when target element is not found', () => {
    const dbml = `Table users {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'nonexistent' }, 'headercolor', '#FF0000');
    expect(result).toBe(dbml);
  });

  it('works with a schema-qualified identifier', () => {
    const dbml = `Table myschema.users {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, schema: 'myschema', table: 'users' }, 'headercolor', '#FF0000');
    expect(result).toContain('[headercolor: #FF0000]');
  });
});

describe('updateElementSetting - name-only setting', () => {
  it('adds a name-only setting when value is undefined', () => {
    const dbml = `Table users {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'pk', undefined);
    expect(result).toMatch(/\[pk\]/);
  });
});

describe('updateElementSetting - table with multiple settings', () => {
  it('removes one setting and keeps the other', () => {
    const dbml = `Table users [headercolor: #FF0000, note: 'test'] {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'headercolor', null);
    expect(result).not.toContain('headercolor');
    expect(result).toContain('note');
  });

  it('updates one setting among multiple', () => {
    const dbml = `Table users [headercolor: #FF0000, note: 'test'] {
  id int
}`;
    const result = update(dbml, { kind: SymbolKind.Table, table: 'users' }, 'headercolor', '#00FF00');
    expect(result).toContain('headercolor: #00FF00');
    expect(result).toContain('note');
  });
});

describe('updateElementSetting - tablegroup', () => {
  it('adds a setting to a tablegroup', () => {
    const dbml = `Table users {
  id int
}
TableGroup mygroup {
  users
}`;
    const result = update(dbml, { kind: SymbolKind.TableGroup, name: 'mygroup' }, 'color', '#FF0000');
    expect(result).toContain('color: #FF0000');
  });
});

describe('updateElementSetting - enum', () => {
  it('adds a setting to an enum', () => {
    const dbml = `Enum status {
  active
  inactive
}`;
    const result = update(dbml, { kind: SymbolKind.Enum, name: 'status' }, 'note', "'Status enum'");
    expect(result).toContain('note');
  });
});

const PRELUDE = `
Table a {
  id int
}
Table b {
  id int
}
`;

describe('updateElementSetting - dep', () => {
  const dep = (up: string, down: string): ElementIdentifier => ({
    kind: MetadataKind.Dep,
    upstream: { tableName: up },
    downstream: { tableName: down },
  });

  it('adds color to a dep block header', () => {
    const dbml = `${PRELUDE}Dep {
  a -> b
}`;
    const result = update(dbml, dep('a', 'b'), 'color', '#FF0000');
    expect(result).toContain('color');
    expect(result).toContain('#FF0000');
  });

  it('updates existing color on a dep block header', () => {
    const dbml = `${PRELUDE}Dep [color: #000000] {
  a -> b
}`;
    const result = update(dbml, dep('a', 'b'), 'color', '#FF0000');
    expect(result).toContain('#FF0000');
    expect(result).not.toContain('#000000');
  });

  it('removes color from a dep block', () => {
    const dbml = `${PRELUDE}Dep [color: #FF0000] {
  a -> b
}`;
    const result = update(dbml, dep('a', 'b'), 'color', null);
    expect(result).not.toContain('#FF0000');
    expect(result).not.toContain('color');
  });

  it('updates color in dep body form', () => {
    const dbml = `${PRELUDE}Dep {
  a -> b
  color: #000000
}`;
    const result = update(dbml, dep('a', 'b'), 'color', '#FF0000');
    expect(result).toContain('#FF0000');
    expect(result).not.toContain('#000000');
  });

  it('adds color to a short-form dep', () => {
    const dbml = `${PRELUDE}Dep: a -> b`;
    const result = update(dbml, dep('a', 'b'), 'color', '#FF0000');
    expect(result).toContain('color');
    expect(result).toContain('#FF0000');
  });

  it('updates color on short-form dep header', () => {
    const dbml = `${PRELUDE}Dep [color: #000000]: a -> b`;
    const result = update(dbml, dep('a', 'b'), 'color', '#FF0000');
    expect(result).toContain('#FF0000');
    expect(result).not.toContain('#000000');
  });

  it('updates color on short-form dep edge node', () => {
    const dbml = `${PRELUDE}Dep: a -> b [color: #000000]`;
    const result = update(dbml, dep('a', 'b'), 'color', '#FF0000');
    expect(result).toContain('#FF0000');
    expect(result).not.toContain('#000000');
  });

  it('removes color from short-form dep edge node', () => {
    const dbml = `${PRELUDE}Dep: a -> b [color: #FF0000]`;
    const result = update(dbml, dep('a', 'b'), 'color', null);
    expect(result).not.toContain('#FF0000');
  });

  it('returns original when dep not found', () => {
    const dbml = `${PRELUDE}Dep {
  a -> b
}`;
    const result = update(dbml, dep('a', 'nonexistent'), 'color', '#FF0000');
    expect(result).toBe(dbml);
  });
});

describe('updateElementSetting - ref', () => {
  const ref = (left: string[], right: string[]): ElementIdentifier => ({
    kind: MetadataKind.Ref,
    endpoints: [
      { tableName: left[0], fieldNames: left.slice(1) },
      { tableName: right[0], fieldNames: right.slice(1) },
    ],
  });

  it('adds color to a short-form ref', () => {
    const dbml = `${PRELUDE}Ref: a.id > b.id`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'color', '#FF0000');
    expect(result).toContain('color');
    expect(result).toContain('#FF0000');
  });

  it('updates existing color on a ref', () => {
    const dbml = `${PRELUDE}Ref: a.id > b.id [color: #000000]`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'color', '#FF0000');
    expect(result).toContain('#FF0000');
    expect(result).not.toContain('#000000');
  });

  it('removes color from a ref', () => {
    const dbml = `${PRELUDE}Ref: a.id > b.id [color: #FF0000]`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'color', null);
    expect(result).not.toContain('#FF0000');
  });

  it('updates color on a ref edge in block form', () => {
    const dbml = `${PRELUDE}Ref {
  a.id > b.id [color: #000000]
}`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'color', '#FF0000');
    expect(result).toContain('#FF0000');
    expect(result).not.toContain('#000000');
  });

  it('returns original when ref not found', () => {
    const dbml = `${PRELUDE}Ref: a.id > b.id`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'nonexistent']), 'color', '#FF0000');
    expect(result).toBe(dbml);
  });

  it('extracts inline ref to standalone when adding a setting', () => {
    const dbml = `Table a {
  id int [ref: > b.id]
}
Table b {
  id int
}`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'color', '#FF0000');
    expect(result).not.toContain('[ref: > b.id]');
    expect(result).toContain('Ref: a.id > b.id [color: #FF0000]');
  });

  it('extracts inline ref with name-only setting', () => {
    const dbml = `Table a {
  id int [ref: > b.id]
}
Table b {
  id int
}`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'pk', undefined);
    expect(result).not.toContain('[ref: > b.id]');
    expect(result).toContain('Ref: a.id > b.id [pk]');
  });

  it('does nothing when removing a setting from an inline ref', () => {
    const dbml = `Table a {
  id int [ref: > b.id]
}
Table b {
  id int
}`;
    const result = update(dbml, ref(['a', 'id'], ['b', 'id']), 'color', null);
    expect(result).toBe(dbml);
  });
});

describe('updateElementSetting - inline dep', () => {
  // An inline `[dep: -> b.id]` on a.id is the edge a.id -> b.id, so its identity carries both fields
  const dep = (upTable: string, upField: string, downTable: string, downField: string): ElementIdentifier => ({
    kind: MetadataKind.Dep,
    upstream: { tableName: upTable, fieldNames: [upField] },
    downstream: { tableName: downTable, fieldNames: [downField] },
  });

  const INLINE = `Table a {
  id int [dep: -> b.id]
}
Table b {
  id int
}`;

  it('extracts inline dep to standalone when adding a setting', () => {
    const result = update(INLINE, dep('a', 'id', 'b', 'id'), 'color', '#FF0000');
    expect(result).not.toContain('[dep: -> b.id]');
    expect(result).toContain('color: #FF0000');
    expect(result).toContain('a.id -> b.id');
  });

  it('does nothing when removing a setting from an inline dep', () => {
    const result = update(INLINE, dep('a', 'id', 'b', 'id'), 'color', null);
    expect(result).toBe(INLINE);
  });

  it('does nothing when the target is table-level and the inline dep is not', () => {
    const result = update(INLINE, {
      kind: MetadataKind.Dep,
      upstream: { tableName: 'a' },
      downstream: { tableName: 'b' },
    } as ElementIdentifier, 'color', '#FF0000');
    expect(result).toBe(INLINE);
  });
});

describe('updateElementSetting - ref nest and home', () => {
  const TABLES = `Table a {
  id int [pk]
  x int
}

Table b {
  id int [pk]
}`;
  const endpoints: [{ tableName: string; fieldNames: string[] }, { tableName: string; fieldNames: string[] }] = [
    { tableName: 'a', fieldNames: ['x'] },
    { tableName: 'b', fieldNames: ['id'] },
  ];
  const refTarget = { kind: MetadataKind.Ref, endpoints } as ElementIdentifier;

  function reparse (dbml: string) {
    const layout = new MemoryProjectLayout();
    layout.setSource(DEFAULT_ENTRY, dbml);
    const compiler = new Compiler(layout);
    return { errors: compiler.parse.errors(DEFAULT_ENTRY).map((e) => e.diagnostic), db: compiler.parse.rawDb(DEFAULT_ENTRY)! };
  }

  it('sets nest on a named ref, in place', () => {
    const dbml = `${TABLES}\n\nRef r: a.x > b.id`;
    const result = update(dbml, refTarget, 'nest', "'items'");
    expect(result).toBe(`${TABLES}\n\nRef r: a.x > b.id [nest: 'items']`);
    expect(reparse(result).db.refs[0].nest).toBe('items');
  });

  it('finds a named ref by its name', () => {
    const dbml = `${TABLES}\n\nRef r: a.x > b.id`;
    const result = update(dbml, { kind: MetadataKind.Ref, name: 'r' } as ElementIdentifier, 'home', undefined);
    expect(result).toBe(`${TABLES}\n\nRef r: a.x > b.id [home]`);
  });

  it('sets home on an anonymous ref, in place', () => {
    const dbml = `${TABLES}\n\nRef: a.x > b.id [delete: cascade]`;
    const result = update(dbml, refTarget, 'home', undefined);
    expect(result).toBe(`${TABLES}\n\nRef: a.x > b.id [delete: cascade, home]`);
    expect(reparse(result).db.refs[0].home).toBe(true);
  });

  it('sets nest on an inline ref in its column, then removes it back to the original', () => {
    const dbml = 'Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id]\n}';
    const set = update(dbml, refTarget, 'nest', "'items'");
    expect(set).toBe("Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id, nest: 'items']\n}");
    const parsed = reparse(set);
    expect(parsed.errors).toEqual([]);
    expect(parsed.db.refs[0].nest).toBe('items');
    expect(update(set, refTarget, 'nest', null)).toBe(dbml);
  });

  it('removing an absent nest is a no-op', () => {
    const dbml = 'Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id]\n}';
    expect(update(dbml, refTarget, 'nest', null)).toBe(dbml);
  });

  it('moving an inline ref out for another setting takes nest and home along', () => {
    const dbml = "Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [not null, ref: > b.id, nest: 'items', home]\n}";
    const result = update(dbml, refTarget, 'delete', 'cascade');
    expect(result).toBe("Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [not null]\n}\n\nRef: a.x > b.id [delete: cascade, nest: 'items', home]\n");
    const parsed = reparse(result);
    expect(parsed.errors).toEqual([]);
    expect(parsed.db.refs[0]).toMatchObject({ onDelete: 'cascade', nest: 'items', home: true });
  });

  it('moving out an inline ref whose column keeps nothing else drops the list', () => {
    const dbml = "Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id, nest: 'items']\n}";
    const result = update(dbml, refTarget, 'delete', 'cascade');
    expect(result).toBe("Table b {\n  id int [pk]\n}\n\nTable a {\n  x int\n}\n\nRef: a.x > b.id [delete: cascade, nest: 'items']\n");
    expect(reparse(result).errors).toEqual([]);
  });

  it('sets nest, then moves the ref out with delete, and re-parses clean', () => {
    const dbml = 'Table b {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id]\n}';
    const withNest = update(dbml, refTarget, 'nest', "'items'");
    const moved = update(withNest, refTarget, 'delete', 'cascade');
    expect(moved).toBe("Table b {\n  id int [pk]\n}\n\nTable a {\n  x int\n}\n\nRef: a.x > b.id [delete: cascade, nest: 'items']\n");
    const parsed = reparse(moved);
    expect(parsed.errors).toEqual([]);
    expect(parsed.db.refs[0]).toMatchObject({ onDelete: 'cascade', nest: 'items' });
  });

  it('gives no edit for nest on a column with several inline refs', () => {
    const dbml = 'Table b {\n  id int [pk]\n}\n\nTable c {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id, ref: > c.id]\n}';
    expect(update(dbml, refTarget, 'nest', "'items'")).toBe(dbml);
  });

  it('does not drop the other inline ref when moving one out of a column that carries nest', () => {
    const dbml = "Table b {\n  id int [pk]\n}\n\nTable c {\n  id int [pk]\n}\n\nTable a {\n  x int [ref: > b.id, ref: > c.id, nest: 'items']\n}";
    expect(update(dbml, refTarget, 'delete', 'cascade')).toBe(dbml);
  });

  it("removing a standalone ref's last setting leaves no brackets", () => {
    const dbml = `${TABLES}\n\nRef r: a.x > b.id [nest: 'items']`;
    expect(update(dbml, refTarget, 'nest', null)).toBe(`${TABLES}\n\nRef r: a.x > b.id`);
  });

  // A ref name cannot be schema-qualified in DBML, so a named ref lives in the default schema
  it('finds a named ref in the default schema, and none under another schema', () => {
    const dbml = `${TABLES}\n\nRef r: a.x > b.id`;
    expect(update(dbml, { kind: MetadataKind.Ref, name: 'r', schema: 'public' } as ElementIdentifier, 'home', undefined))
      .toBe(`${TABLES}\n\nRef r: a.x > b.id [home]`);
    expect(update(dbml, { kind: MetadataKind.Ref, name: 'r', schema: 's' } as ElementIdentifier, 'home', undefined)).toBe(dbml);
    expect(update(dbml, { kind: MetadataKind.Ref, name: 'other' } as ElementIdentifier, 'home', undefined)).toBe(dbml);
  });

  it('gives no edit when two refs in different schemas match an endpoint target with no schema', () => {
    const dbml = 'Table b { id int [pk] }\nTable a { x int [ref: > b.id] }\nTable s.b { id int [pk] }\nTable s.a { x int [ref: > s.b.id] }';
    expect(update(dbml, refTarget, 'nest', "'items'")).toBe(dbml);
  });

  it('edits only the ref in the schema an endpoint names', () => {
    const dbml = 'Table b { id int [pk] }\nTable a { x int [ref: > b.id] }\nTable s.b { id int [pk] }\nTable s.a { x int [ref: > s.b.id] }';
    const target = {
      kind: MetadataKind.Ref,
      endpoints: [
        { schemaName: 's', tableName: 'a', fieldNames: ['x'] },
        { schemaName: 's', tableName: 'b', fieldNames: ['id'] },
      ],
    } as ElementIdentifier;
    expect(update(dbml, target, 'nest', "'items'")).toBe("Table b { id int [pk] }\nTable a { x int [ref: > b.id] }\nTable s.b { id int [pk] }\nTable s.a { x int [ref: > s.b.id, nest: 'items'] }");
  });
});
