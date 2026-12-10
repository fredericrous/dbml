// Modified by fredericrous/dbml, 2026: a Metadata block records the values it replaces in `overrides`; `metadataBlocksFor` shared with the table interpreter.
import type Compiler from '@/compiler/index';
import {
  ElementKind, Filepath, FilepathId, SettingName, UNHANDLED,
} from '@/core/types';
import type {
  Column, CustomMetadata, CustomMetadataValue, CustomMetadataValueType, ArchGroup, ArchNode, Dep, MetadataOverride, Note, Ref, Table, TableGroup, TokenPosition,
} from '@/core/types/schemaJson';
import { ElementDeclarationNode, type SyntaxNode } from '@/core/types/nodes';
import { NodeSymbol, MetadataElementMetadata, NodeMetadata } from '@/core/types/symbol';
import { isElementNode, isExpressionAVariableNode } from '@/core/utils/validate';
import { getProgramSymbol } from '../utils';

/**
  * The targets named by `node` when it is (part of) the header name of a `Metadata <kind> <name>` block, [] otherwise.
  * 0 = not found or not a header name, 2+ = ambiguous.
  */
export function metadataHeaderTargets (compiler: Compiler, node: SyntaxNode): (NodeSymbol | NodeMetadata)[] {
  if (!isExpressionAVariableNode(node)) return [];

  const metadataNode = node.parentOfKind(ElementDeclarationNode);
  if (!metadataNode || !isElementNode(metadataNode, ElementKind.Metadata)) return [];

  // Only the header target name, not anything inside the body
  if (!metadataNode.name?.containsEq(node)) return [];

  const block = compiler.nodeMetadata(metadataNode).getFiltered(UNHANDLED);
  if (!(block instanceof MetadataElementMetadata)) return [];

  return block.targets(compiler);
}

export type MetadataTarget = Table | TableGroup | Note | Column | Ref | Dep | ArchNode | ArchGroup;

/**
  * Spec for one builtin metadata field (table's note, tablegroup's color, .etc) of an element kind.
  * Used for both the inline settings list and Metadata blocks:
  * - `parse`: Read the field's own value from a source node, `undefined` means the value is invalid
  * - `assign`: Write the parsed value to the element builtin props (e.g. write `table.note` instead of `table.metadata`)
  */
export type MetadataField<T, V> = {
  /** Type of the parsed value, reported when the field is read as a metadata entry */
  type: CustomMetadataValueType;
  /** Parse the source node into the field's value, `undefined` if the node is not a valid value for this field */
  parse (node?: SyntaxNode): V | undefined;
  message: string;

  /** Write the parsed value to the element builtin props (e.g. write to `table.note`) */
  assign (element: Partial<T>, value: V, token: TokenPosition): void;
};

// A per-kind registry: exactly the promotable settings for that kind, each carrying its own parse + assign. K is tightened per kind.
export type MetadataFieldRegistry<T extends MetadataTarget, R extends { [K in SettingName]?: CustomMetadataValue['value'] }> = { [K in keyof R]: MetadataField<T, R[K]> };

/** Get precedence score of files in import tree, lower score means lower precedence */
export function metadataFilePrecedence (compiler: Compiler, root: Filepath): Map<FilepathId, number> {
  const sequence: Filepath[] = [];
  const visited = new Set<FilepathId>();

  const visit = (filepath: Filepath) => {
    const id = filepath.intern();
    if (visited.has(id)) return;
    visited.add(id);
    for (const dep of compiler.fileDependencies(filepath)) visit(dep);
    sequence.push(filepath);
  };

  visit(root);

  const ranks = new Map<FilepathId, number>();
  sequence.forEach((filepath, index) => ranks.set(filepath.intern(), index));
  return ranks;
}

/**
  * Whether the element already holds `key` before any Metadata block applies (set inline by its own declaration).
  * A builtin field is set when a property its `assign` writes already holds a value (`null` is unset, as arch nodes' `note`): the field writes to an empty probe.
  * An object it writes is compared key by key, since an `assign` may merge into an existing map (arch `toSettings` in `registries.ts`).
  * A custom key is set when the element's `metadata` holds it, case-insensitively.
  */
function isSetInline<T extends MetadataTarget> (
  targetElement: Partial<T>,
  lowerCaseKey: string,
  entry: CustomMetadataValue,
  fieldsRegistry: MetadataFieldRegistry<T, any>,
): boolean {
  const field = fieldsRegistry[lowerCaseKey];
  if (!field) {
    return Object.keys(targetElement.metadata ?? {}).some((key) => key.toLowerCase() === lowerCaseKey);
  }
  const probe: Record<string, unknown> = {};
  field.assign(probe as Partial<T>, entry.value, entry.token);
  const current = targetElement as Record<string, unknown>;
  return Object.entries(probe).some(([prop, written]) => {
    const before = current[prop];
    if (before === undefined || before === null) return false;
    if (isPlainObject(written) && isPlainObject(before)) {
      return Object.keys(written).some((innerKey) => before[innerKey] !== undefined && before[innerKey] !== null);
    }
    return true;
  });
}

function isPlainObject (value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
  * Every custom-metadata block applying to the target in the current program, in precedence order (fork: shared by
  * `attachCustomMetadata` and the table interpreter's trace of blocks aimed at a column a TablePartial injected).
  */
export function metadataBlocksFor (
  compiler: Compiler,
  targetSymbol: NodeSymbol | NodeMetadata,
  filepath: Filepath,
): CustomMetadata[] {
  const programSymbol = getProgramSymbol(compiler, filepath);
  if (!programSymbol) return [];

  if (!targetSymbol.isVisibleFrom(compiler, programSymbol)) return [];

  // symbolMetadata also returns the blocks aimed at the target's members
  const metas = compiler
    .symbolMetadata(targetSymbol)
    .filter((m): m is MetadataElementMetadata => m instanceof MetadataElementMetadata)
    .filter((m) => m.targets(compiler).some((node) => node.intern() === targetSymbol.intern()))
    .filter((m) => m.isVisibleFrom(compiler, programSymbol));

  if (!metas.length) return [];

  const precedence = metadataFilePrecedence(compiler, filepath);
  const orderedMetas = [...metas].sort((a, b) => {
    const rankA = precedence.get(a.declaration.filepath.intern()) ?? -1;
    const rankB = precedence.get(b.declaration.filepath.intern()) ?? -1;
    if (rankA !== rankB) return rankA - rankB;
    return a.declaration.start - b.declaration.start;
  });

  return orderedMetas
    .map((m) => compiler.interpretMetadata(m, filepath).getFiltered(UNHANDLED))
    .filter((v): v is CustomMetadata => !!v);
}

/**
  * Merge every custom-metadata block applying to the target in the current program (in precedence order) to its `metadata` and other builtin (note/headercolor/...) fields
  * NOTE: Only run during interpret phase
  */
export function attachCustomMetadata<T extends MetadataTarget> (
  compiler: Compiler,
  targetElement: Partial<T>,
  targetSymbol: NodeSymbol | NodeMetadata,
  fieldsRegistry: MetadataFieldRegistry<T, any>,
  filepath: Filepath,
) {
  const blocks = metadataBlocksFor(compiler, targetSymbol, filepath);
  if (!blocks.length) return;

  // Blocks are already parsed against their target kind's fields, so a later block's (valid) entry simply overrides an earlier one
  // Every value a block replaces, inline or from an earlier block, is recorded in `overrides`: the winner stays as before
  const overrides: MetadataOverride[] = [];
  const lowerKeyMap: Record<string, { originalKey: string; entry: CustomMetadataValue }> = {};
  for (const block of blocks) {
    for (const [originalKey, entry] of Object.entries(block)) {
      const lowerCaseKey = originalKey.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(lowerKeyMap, lowerCaseKey)) overrides.push({ key: originalKey, token: entry.token, from: 'metadata' });
      else if (isSetInline(targetElement, lowerCaseKey, entry, fieldsRegistry)) overrides.push({ key: originalKey, token: entry.token, from: 'inline' });
      lowerKeyMap[lowerCaseKey] = { originalKey, entry };
    }
  }
  if (overrides.length) targetElement.overrides = overrides;

  // Start value is inline metadata (interpreted at element interpreter), then metadata in custom block override keys with same lowercase value
  const mergedMetadata: Record<string, { originalKey: string; entry: CustomMetadataValue }> = targetElement.metadata
    ? Object.fromEntries(Object.entries(targetElement.metadata).map(([originalKey, entry]) => [originalKey.toLowerCase(), { originalKey, entry }]))
    : {};

  Object.entries(lowerKeyMap).forEach(([lowerCaseKey, { originalKey, entry }]) => {
    const field = fieldsRegistry[lowerCaseKey];
    if (field) field.assign(targetElement, entry.value, entry.token);
    else mergedMetadata[lowerCaseKey] = { originalKey, entry };
  });

  targetElement.metadata = Object.fromEntries(Object.values(mergedMetadata).map((v) => [v.originalKey, v.entry]));
}
