import { describe, expect, test } from 'vitest';
import Compiler from '@/compiler';
import { Filepath } from '@/core/types/filepath';
import { MemoryProjectLayout } from '@/compiler/projectLayout/layout';
import { UNHANDLED } from '@/core/types/module';
import type { ProgramNode, SyntaxNode } from '@/core/types/nodes';
import type { NodeSymbol, ProgramSymbol } from '@/core/types/symbol';

// The fork caches more inside one Compiler (interned keys, nested schema members, the front matter fast path).
// These tests pin that every cache still follows a source or entrypoint change, and that keys keep upstream's format.

const fileA = Filepath.from('/project/a.dbml');
const fileB = Filepath.from('/project/b.dbml');
const fileC = Filepath.from('/project/c.dbml');

function setup (files: [Filepath, string][]) {
  const layout = new MemoryProjectLayout();
  for (const [path, source] of files) layout.setSource(path, source);
  return { layout, compiler: new Compiler(layout) };
}

const ast = (compiler: Compiler, file: Filepath): ProgramNode => compiler.parseFile(file).getValue().ast;
const symbolOf = (compiler: Compiler, node: SyntaxNode): NodeSymbol => compiler.nodeSymbol(node).getFiltered(UNHANDLED)!;
const programOf = (compiler: Compiler, file: Filepath) => symbolOf(compiler, ast(compiler, file)) as ProgramSymbol;
const tableNames = (compiler: Compiler, file: Filepath) => compiler.parse.rawDb(file)!.tables.map((table) => table.name);

describe('[example] compiler caches follow changes', () => {
  test('a source edit between two compiles of one Compiler changes the result', () => {
    const { layout, compiler } = setup([[fileA, 'Table users { id int }']]);
    expect(tableNames(compiler, fileA)).toEqual(['users']);

    layout.setSource(fileA, 'Table users { id int }\nTable posts { id int }');
    expect(tableNames(compiler, fileA)).toEqual(['users', 'posts']);
  });

  test('an entrypoint added between two compiles changes the result', () => {
    const { layout, compiler } = setup([[fileA, 'use { table posts } from \'./b.dbml\'\nTable users { id int }']]);
    expect(compiler.parse.errors(fileA).length).toBeGreaterThan(0);

    layout.setSource(fileB, 'Table posts { id int }');
    expect(compiler.parse.errors(fileA)).toEqual([]);
  });

  test('an entrypoint removed between two compiles changes the result', () => {
    const { layout, compiler } = setup([
      [fileA, 'use { table posts } from \'./b.dbml\'\nTable users { id int }'],
      [fileB, 'Table posts { id int }'],
    ]);
    expect(compiler.parse.errors(fileA)).toEqual([]);

    layout.deleteSource(fileB);
    expect(compiler.parse.errors(fileA).length).toBeGreaterThan(0);
  });

  test('a local query called right after an edit, with no global query between, sees the edit', () => {
    const { layout, compiler } = setup([[fileA, 'Table users { id int }']]);
    expect(compiler.parse.errors(fileA)).toEqual([]);
    expect(ast(compiler, fileA).declarations).toHaveLength(1);

    layout.setSource(fileA, 'Table users { id int }\nTable posts { id int }');
    expect(ast(compiler, fileA).declarations).toHaveLength(2);
  });
});

describe('[example] global query cache', () => {
  test('a falsy result is cached, and computed again after a source edit', () => {
    const { layout, compiler } = setup([[fileA, 'Table users { id int }']]);
    let calls = 0;
    // globalQuery is private: wrap a probe the way the Compiler wraps its own queries
    const probe = (compiler as unknown as { globalQuery: (fn: () => undefined) => () => undefined }).globalQuery(() => {
      calls += 1;
      return undefined;
    });

    expect(probe()).toBeUndefined();
    expect(probe()).toBeUndefined();
    expect(calls).toBe(1);

    layout.setSource(fileA, 'Table users { id int }\nTable posts { id int }');
    expect(probe()).toBeUndefined();
    expect(calls).toBe(2);
  });
});

describe('[example] inNestedSchema', () => {
  test('finds tables in the program and in its schemas, and not those of another file', () => {
    const { compiler } = setup([
      [fileA, 'Table users { id int }\nTable auth.accounts { id int }'],
      [fileC, 'Table other { id int }'],
    ]);
    compiler.parse.errors(fileA);
    const program = programOf(compiler, fileA);
    const [users, accounts] = ast(compiler, fileA).declarations.map((node) => symbolOf(compiler, node));
    const other = symbolOf(compiler, ast(compiler, fileC).declarations[0]);

    expect(program.inNestedSchema(compiler, users)).toBe(true);
    expect(program.inNestedSchema(compiler, accounts)).toBe(true);
    expect(program.inNestedSchema(compiler, other)).toBe(false);
  });

  test('a table brought in by use is visible from the importing program, by its original symbol', () => {
    const { compiler } = setup([
      [fileA, 'Table users { id int }'],
      [fileB, 'use { table users } from \'./a.dbml\'\nTable posts { user_id int }'],
    ]);
    expect(compiler.parse.errors(fileB)).toEqual([]);
    const users = symbolOf(compiler, ast(compiler, fileA).declarations[0]);

    expect(programOf(compiler, fileB).inNestedSchema(compiler, users)).toBe(true);
    expect(programOf(compiler, fileA).inNestedSchema(compiler, users)).toBe(true);
  });

  test('a table brought in under an alias is visible by its original symbol', () => {
    const { compiler } = setup([
      [fileA, 'Table users { id int }'],
      [fileB, 'use { table users as u } from \'./a.dbml\'\nTable posts { user_id int [ref: > u.id] }'],
    ]);
    expect(compiler.parse.errors(fileB)).toEqual([]);
    const users = symbolOf(compiler, ast(compiler, fileA).declarations[0]);

    expect(programOf(compiler, fileB).inNestedSchema(compiler, users)).toBe(true);
  });

  test('a table added to a schema by an edit is found on the next compile', () => {
    const { layout, compiler } = setup([[fileA, 'Table auth.accounts { id int }']]);
    compiler.parse.errors(fileA);
    expect(programOf(compiler, fileA).inNestedSchema(compiler, symbolOf(compiler, ast(compiler, fileA).declarations[0]))).toBe(true);

    layout.setSource(fileA, 'Table auth.accounts { id int }\nTable auth.sessions { id int }');
    compiler.parse.errors(fileA);
    const sessions = symbolOf(compiler, ast(compiler, fileA).declarations[1]);
    expect(programOf(compiler, fileA).inNestedSchema(compiler, sessions)).toBe(true);
  });
});

describe('[example] interned keys', () => {
  test('keep the upstream format and follow an id change', () => {
    const { compiler } = setup([[fileA, 'Table users { id int }\nTable posts { user_id int [ref: > users.id] }']]);
    compiler.parse.errors(fileA);
    const node = ast(compiler, fileA).declarations[0];
    const symbol = symbolOf(compiler, node);
    const fp = fileA.intern();

    expect(fp).toBe('filepath@/project/a.dbml');
    expect(node.intern()).toBe(`node@${fp}:${node.id}`);
    expect(symbol.intern()).toBe(`symbol@${fp}:${symbol.id}`);

    const metadata = compiler.symbolMetadata(symbol)[0];
    expect(metadata.intern()).toBe(`metadata@${fp}:${metadata.id}`);

    node.id = 99_999 as typeof node.id;
    symbol.id = 99_998 as typeof symbol.id;
    metadata.id = 99_997 as typeof metadata.id;
    expect(node.intern()).toBe(`node@${fp}:99999`);
    expect(symbol.intern()).toBe(`symbol@${fp}:99998`);
    expect(metadata.intern()).toBe(`metadata@${fp}:99997`);
  });

  test('two Filepaths of one path stay equal field by field after one is interned', () => {
    const one = Filepath.from('/project/a b.dbml');
    const two = Filepath.from('/project/a b.dbml');
    expect(one.intern()).toBe('filepath@/project/a%20b.dbml');
    expect(one.absolute).toBe('/project/a b.dbml');
    expect(one).toEqual(two);
  });
});

describe('[example] front matter fast path', () => {
  const kindOf = (source: string) => setup([[fileA, source]]).compiler.fileKind(fileA);

  test('an arch file is arch with an LF or a CRLF fence', () => {
    expect(kindOf('---\ndiagram_type: arch\n---\nServer api')).toBe('arch');
    expect(kindOf('---\r\ndiagram_type: arch\r\n---\r\nServer api')).toBe('arch');
  });

  test('one Compiler follows a fence added and removed by edits', () => {
    const { layout, compiler } = setup([[fileA, 'Table a { id int }']]);
    expect(compiler.fileKind(fileA)).toBe('dbml');
    expect(compiler.parse.errors(fileA)).toEqual([]);

    layout.setSource(fileA, '---\ndiagram_type: arch\n---\nServer api');
    expect(compiler.fileKind(fileA)).toBe('arch');
    expect(compiler.parse.errors(fileA)).toEqual([]);

    layout.setSource(fileA, 'Table a { id int }');
    expect(compiler.fileKind(fileA)).toBe('dbml');
    expect(compiler.parse.rawDb(fileA)!.tables.map((table) => table.name)).toEqual(['a']);
  });

  test('a --- that does not open the file, or is not a fence, is not front matter', () => {
    expect(kindOf('\n---\ndiagram_type: arch\n---\n')).toBe('dbml');
    expect(kindOf('---x\ndiagram_type: arch\n---\n')).toBe('dbml');
    expect(setup([[fileA, '\n---\ndiagram_type: arch\n---\n']]).compiler.frontMatter(fileA)).toEqual({});
  });
});
