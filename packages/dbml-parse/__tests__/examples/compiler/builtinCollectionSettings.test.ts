// Modified by fredericrous/dbml, 2026: new file, tests for the collection settings `collection`, `join`, `nest` and `home`.
import { describe, expect, it } from 'vitest';
import Compiler from '@/compiler/index';
import { MemoryProjectLayout } from '@/compiler/projectLayout/layout';
import { DEFAULT_ENTRY } from '@/constants';

function compile (dbml: string) {
  const layout = new MemoryProjectLayout();
  layout.setSource(DEFAULT_ENTRY, dbml);
  const compiler = new Compiler(layout);
  const errors = compiler.parse.errors(DEFAULT_ENTRY);
  return {
    errors,
    messages: errors.map((e) => e.diagnostic),
    // The source text each error underlines
    ranges: errors.map((e) => dbml.slice(e.start, e.end)),
    db: errors.length ? undefined : compiler.parse.rawDb(DEFAULT_ENTRY),
  };
}

const TARGETS = `Table b { id int [pk] }
Table c { id int [pk] }
`;

describe('collection on a table', () => {
  it('reads a quoted label into table.collection, not metadata', () => {
    const { errors, db } = compile("Table t [collection: 'People'] { id int }");
    expect(errors).toHaveLength(0);
    const t = db!.tables[0];
    expect(t.collection).toBe('People');
    expect(t.metadata?.collection).toBeUndefined();
  });

  it('reads the unquoted keyword none as false', () => {
    const { errors, db } = compile('Table t [collection: none] { id int }');
    expect(errors).toHaveLength(0);
    expect(db!.tables[0].collection).toBe(false);
  });

  it("keeps the quoted 'none' as a label", () => {
    const { errors, db } = compile("Table t [collection: 'none'] { id int }");
    expect(errors).toHaveLength(0);
    expect(db!.tables[0].collection).toBe('none');
  });

  it('refuses a number, on the whole setting', () => {
    const { messages, ranges } = compile('Table t [collection: 3] { id int }');
    expect(messages).toEqual(["'collection' must be a string literal or the unquoted keyword none"]);
    expect(ranges).toEqual(['collection: 3']);
  });

  it('refuses a bare collection with no value', () => {
    const { messages } = compile('Table t [collection] { id int }');
    expect(messages).toEqual(["'collection' must be a string literal or the unquoted keyword none"]);
  });

  it('reads collection: none from a Metadata block', () => {
    const { errors, db } = compile('Table t { id int }\nMetadata table t {\n  collection: none\n}');
    expect(errors).toHaveLength(0);
    expect(db!.tables[0].collection).toBe(false);
  });

  it('lets a Metadata block override the inline label', () => {
    const { errors, db } = compile("Table t [collection: 'A'] { id int }\nMetadata table t {\n  collection: 'B'\n}");
    expect(errors).toHaveLength(0);
    expect(db!.tables[0].collection).toBe('B');
  });
});

describe('join on a table', () => {
  it.each([
    [
      'Table t [join] { id int }',
      true,
    ],
    [
      'Table t [join: true] { id int }',
      true,
    ],
    [
      'Table t [join: false] { id int }',
      false,
    ],
    [
      'Table t { id int }\nMetadata table t {\n  join: true\n}',
      true,
    ],
  ])('%s reads table.join', (dbml, expected) => {
    const { errors, db } = compile(dbml);
    expect(errors).toHaveLength(0);
    expect(db!.tables[0].join).toBe(expected);
    expect(db!.tables[0].metadata?.join).toBeUndefined();
  });

  it('refuses a string, on the whole setting', () => {
    const { messages, ranges } = compile("Table t [join: 'x'] { id int }");
    expect(messages).toEqual(["'join' must be true or false"]);
    expect(ranges).toEqual(["join: 'x'"]);
  });
});

describe('nest and home on a standalone ref', () => {
  it('reads them onto the ref', () => {
    const { errors, db } = compile(`${TARGETS}Table a { x int }\nRef r: a.x > b.id [nest: 'items', home]`);
    expect(errors).toHaveLength(0);
    const ref = db!.refs[0];
    expect(ref.nest).toBe('items');
    expect(ref.home).toBe(true);
    expect(ref.metadata?.nest).toBeUndefined();
  });

  it('reads them on an anonymous ref', () => {
    const { errors, db } = compile(`${TARGETS}Table a { x int }\nRef: a.x > b.id [nest: 'items']`);
    expect(errors).toHaveLength(0);
    expect(db!.refs[0].nest).toBe('items');
  });

  it('lets a Metadata block set them and override the inline value', () => {
    const { errors, db } = compile(`${TARGETS}Table a { x int }\nRef r: a.x > b.id [home]\nMetadata ref r {\n  nest: 'items'\n  home: false\n}`);
    expect(errors).toHaveLength(0);
    expect(db!.refs[0].nest).toBe('items');
    expect(db!.refs[0].home).toBe(false);
  });

  it('refuses a string home', () => {
    const { messages } = compile(`${TARGETS}Table a { x int }\nRef: a.x > b.id [home: 'x']`);
    expect(messages).toEqual(["'home' must be true or false"]);
  });

  it('refuses a non-string nest', () => {
    const { messages } = compile(`${TARGETS}Table a { x int }\nRef: a.x > b.id [nest: 3]`);
    expect(messages).toEqual(["'nest' must be a string literal"]);
  });
});

describe('nest and home on a column with an inline ref', () => {
  it('attributes them to the one inline ref', () => {
    const { errors, db } = compile(`${TARGETS}Table a { x int [ref: > b.id, nest: 'items', home] }`);
    expect(errors).toHaveLength(0);
    const ref = db!.refs[0];
    expect(ref.nest).toBe('items');
    expect(ref.home).toBe(true);
    const column = db!.tables.find((t) => t.name === 'a')!.fields[0];
    expect(column.metadata?.nest).toBeUndefined();
    expect(column.metadata?.home).toBeUndefined();
    expect(column.inline_refs[0].nest).toBe('items');
    expect(column.inline_refs[0].home).toBe(true);
  });

  it('refuses them on a column with no inline ref', () => {
    const { messages, ranges } = compile(`${TARGETS}Table a { x int [nest: 'items'] }`);
    expect(messages).toEqual(["'nest' needs an inline ref on this column: add 'ref: > table.col', or set it on a standalone Ref"]);
    expect(ranges).toEqual(["nest: 'items'"]);
  });

  it.each([
    [
      2,
      'ref: > b.id, ref: > c.id',
    ],
    [
      3,
      'ref: > b.id, ref: > c.id, ref: > d.id',
    ],
  ])('refuses them on a column with %i inline refs, counting them', (n, refs) => {
    const { messages, ranges } = compile(`${TARGETS}Table d { id int [pk] }\nTable a { x int [${refs}, home] }`);
    expect(messages).toEqual([`'home' needs exactly one inline ref on this column, found ${n}: keep one, or set it on a standalone Ref`]);
    expect(ranges).toEqual(['home']);
  });

  it('keeps nest in a Metadata column block as plain custom metadata', () => {
    const { errors, db } = compile(`${TARGETS}Table a { x int [ref: > b.id] }\nMetadata column a.x {\n  nest: 'x'\n}`);
    expect(errors).toHaveLength(0);
    const column = db!.tables.find((t) => t.name === 'a')!.fields[0];
    expect(column.metadata?.nest?.value).toBe('x');
    expect(db!.refs[0].nest).toBeUndefined();
  });
});

describe('nest and home on a TablePartial column', () => {
  const PARTIAL = `${TARGETS}TablePartial owned {
  owner_id int [ref: > b.id, nest: 'items', home]
}
Table a {
  id int [pk]
  ~owned
}
Table e {
  id int [pk]
  ~owned
}`;

  // rawDb keeps a partial as its definition plus each table's injection; the consumer expands it
  it('carries them on the partial inline ref, injected into two tables', () => {
    const { errors, db } = compile(PARTIAL);
    expect(errors).toHaveLength(0);
    const partial = db!.tablePartials[0];
    expect(partial.fields[0].inline_refs[0].nest).toBe('items');
    expect(partial.fields[0].inline_refs[0].home).toBe(true);
    expect(partial.fields[0].metadata?.nest).toBeUndefined();
    expect(partial.fields[0].metadata?.home).toBeUndefined();
    for (const name of [
      'a',
      'e',
    ]) {
      expect(db!.tables.find((t) => t.name === name)!.partials.map((p) => p.name)).toEqual(['owned']);
    }
  });

  it('refuses them on a partial column with no inline ref', () => {
    const { messages } = compile("TablePartial p {\n  x int [nest: 'items']\n}");
    expect(messages).toEqual(["'nest' needs an inline ref on this column: add 'ref: > table.col', or set it on a standalone Ref"]);
  });

  it('refuses them on a partial column with several inline refs', () => {
    const { messages } = compile(`${TARGETS}TablePartial p {\n  x int [ref: > b.id, ref: > c.id, home]\n}`);
    expect(messages).toEqual(["'home' needs exactly one inline ref on this column, found 2: keep one, or set it on a standalone Ref"]);
  });
});

describe('collection settings on a TablePartial header', () => {
  it.each([
    [
      "TablePartial p [collection: 'x'] { id int }",
      'collection',
    ],
    [
      'TablePartial p [join] { id int }',
      'join',
    ],
  ])('%s is refused', (dbml, name) => {
    const { messages } = compile(dbml);
    expect(messages).toEqual([`'${name}' is not allowed on a TablePartial: set it on the table that injects the partial`]);
  });
});

describe('the t26 grammar sample', () => {
  it('parses with no error and types every field', () => {
    const { errors, db } = compile(`Table categories [collection: 'Categories'] {
  id int [pk]
  parent_id int [null, ref: > categories.id, nest: 'children', home]
}

Table posts { id int [pk] }
Table tags { id int [pk] }
Table authors { id int [pk] }
Table comments {
  id int [pk]
  post_id int
  author_id int
}

Table post_tags [join] {
  post_id int [ref: > posts.id]
  tag_id int [ref: > tags.id]
}

Table audit_log [collection: none] { id int [pk] }

Ref post_comments: comments.post_id > posts.id [nest: 'comments', home]

Ref author_comments: comments.author_id > authors.id

Metadata ref author_comments {
  nest: 'comments'
  home: false
}`);
    expect(errors.map((e) => e.diagnostic)).toEqual([]);
    const table = (name: string) => db!.tables.find((t) => t.name === name)!;
    const ref = (name: string) => db!.refs.find((r) => r.name === name)!;
    expect(table('categories').collection).toBe('Categories');
    expect(table('post_tags').join).toBe(true);
    expect(table('audit_log').collection).toBe(false);
    expect(ref('post_comments')).toMatchObject({ nest: 'comments', home: true });
    expect(ref('author_comments')).toMatchObject({ nest: 'comments', home: false });
    const selfRef = db!.refs.find((r) => r.endpoints.every((e) => e.tableName === 'categories'))!;
    expect(selfRef).toMatchObject({ nest: 'children', home: true });
  });
});
