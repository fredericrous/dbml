// Modified by fredericrous/dbml, 2026: refs found by name, schema-aware endpoints, no edit when two refs match.
import { DEFAULT_SCHEMA_NAME } from '@/constants';
import { SettingName } from '@/core/types/keywords';
import { AttributeNode, ElementDeclarationNode, FunctionApplicationNode } from '@/core/types/nodes';
import { Filepath } from '@/core/types/filepath';
import { getProgramSymbol } from '@/core/global_modules/utils';
import { removeSettingEdit } from '@/core/utils/setting';
import { getBody } from '@/core/utils/expression';
import { RefMetadata } from '@/core/types/symbol/metadata';
import type { TableSymbol, ColumnSymbol } from '@/core/types/symbol';
import type Compiler from '../../../index';
import type { EndpointRef, RefIdentifier } from '../types';

export interface InlineRef {
  kind: 'inline';
  op: string;
  fullStart: number;
  fullEnd: number;
  /** The column whose setting list holds the inline ref */
  column: FunctionApplicationNode;
}

export interface StandaloneRef {
  kind: 'standalone';
  node: FunctionApplicationNode;
}

/**
  * The definition of the ref `target` names: by name for a named target, else by endpoints.
  * Endpoints match in either order; an endpoint with a schema only matches a table in that schema.
  * Undefined when no ref, or more than one, matches.
  */
export function findRefDefinition (compiler: Compiler, filepath: Filepath, target: RefIdentifier): InlineRef | StandaloneRef | undefined {
  const programSymbol = getProgramSymbol(compiler, filepath);
  if (!programSymbol) return undefined;

  const source = compiler.getSource(filepath) ?? '';

  const matches = compiler
    .symbolMetadata(programSymbol)
    .filter((m) => m.isVisibleFrom(compiler, programSymbol))
    .filter((m): m is RefMetadata => m instanceof RefMetadata)
    .filter((meta) => (target.name !== undefined
      ? refNameMatches(compiler, meta, target.name, target.schema)
      : refMetadataMatches(compiler, filepath, meta, target.endpoints)));

  if (matches.length !== 1) return undefined;
  const [
    meta,
  ] = matches;

  if (meta.declaration instanceof AttributeNode) {
    const op = meta.op(compiler);
    if (!op) return undefined;
    const columnField = meta.declaration.parentOfKind(FunctionApplicationNode);
    if (!columnField) return undefined;
    const fullEdit = removeSettingEdit(columnField, SettingName.Ref, source);
    if (!fullEdit) return undefined;
    return { kind: 'inline', op, fullStart: fullEdit.start, fullEnd: fullEdit.end, column: columnField };
  }

  if (meta.declaration instanceof ElementDeclarationNode) {
    const edgeNode = getBody(meta.declaration)[0];
    if (edgeNode instanceof FunctionApplicationNode) return { kind: 'standalone', node: edgeNode };
  }

  return undefined;
}

function refNameMatches (compiler: Compiler, meta: RefMetadata, name: string, schema?: string): boolean {
  const qualified = meta.qualifiedName(compiler);
  if (!qualified) return false;
  const refName = qualified.at(-1);
  const refSchema = qualified.slice(0, -1).join('.') || DEFAULT_SCHEMA_NAME;
  return refName === name && refSchema === (schema ?? DEFAULT_SCHEMA_NAME);
}

function endpointMatches (compiler: Compiler, filepath: Filepath, table: TableSymbol | undefined, columns: ColumnSymbol[], ep: EndpointRef): boolean {
  if (!table?.name || table.name !== ep.tableName) return false;
  if (ep.schemaName) {
    const tableSchema = table.interpretedName(compiler, filepath).schema ?? DEFAULT_SCHEMA_NAME;
    if (tableSchema !== ep.schemaName) return false;
  }
  const fields = ep.fieldNames ?? [];
  if (fields.length === 0) return true;
  if (columns.length !== fields.length) return false;
  return columns.every((col, i) => col.name === fields[i]);
}

function refMetadataMatches (compiler: Compiler, filepath: Filepath, meta: RefMetadata, endpoints: [EndpointRef, EndpointRef] | undefined): boolean {
  if (!endpoints) return false;
  const leftTable = meta.leftTable(compiler);
  const leftColumns = meta.leftColumns(compiler);
  const rightTable = meta.rightTable(compiler);
  const rightColumns = meta.rightColumns(compiler);

  const [
    ep0,
    ep1,
  ] = endpoints;

  return (endpointMatches(compiler, filepath, leftTable, leftColumns, ep0) && endpointMatches(compiler, filepath, rightTable, rightColumns, ep1))
    || (endpointMatches(compiler, filepath, leftTable, leftColumns, ep1) && endpointMatches(compiler, filepath, rightTable, rightColumns, ep0));
}
