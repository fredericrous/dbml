// Modified by fredericrous/dbml, 2026: a ref's `nest`/`home` edits on an inline ref stay on its column and move with it.
import { DEFAULT_SCHEMA_NAME } from '@/constants';
import { Filepath } from '@/core/types/filepath';
import { SymbolKind } from '@/core/types/symbol';
import type Compiler from '../../index';
import { applyTextEdits, type TextEdit } from './applyTextEdits';
import { updateSettingEdit } from '@/core/utils/setting';
import { extractSettingName } from '@/core/utils/expression';
import type {
  ElementIdentifier, DepIdentifier, RefIdentifier, ArchElementIdentifier, ArchLinkIdentifier,
} from './types';
import {
  lookupElementSymbol,
  formatEndpoint, formatSetting, findRefDefinition, findDepDefinition,
} from './utils';
import {
  findArchElement, findArchLink, formatRoleQualifiedName, removeAttributeEdit,
} from './utils/arch';
import { getLocalHandle, getSymbolRole } from '@/core/global_modules/arch/utils';
import { LinkMetadata } from '@/core/types/symbol/metadata';
import {
  getArchNodeBody, handleOf, getArchLinkParts, roleOf,
} from '@/core/arch';
import {
  AttributeNode, FunctionApplicationNode, ListExpressionNode, type PrefixExpressionNode, type SyntaxNode,
} from '@/core/types/nodes';
import { SettingName } from '@/core/types/keywords';
import { isInlineRefSetting } from '@/core/utils/inlineRefSettings';

export function updateElementSettingEdit (
  this: Compiler,
  filepath: Filepath,
  target: ElementIdentifier,
  settingName: string,
  value: string | null | undefined,
): TextEdit[] {
  if (target.kind === 'dep') {
    return updateDepSettingEdit(this, filepath, target, settingName, value);
  }

  if (target.kind === 'ref') {
    return updateRefSettingEdit(this, filepath, target, settingName, value);
  }

  if (target.kind === SymbolKind.Element) {
    return updateArchElementSettingEdit(this, filepath, target, settingName, value);
  }

  if (target.kind === 'Link') {
    return updateArchLinkSettingEdit(this, filepath, target, settingName, value);
  }

  const declaration = findNamedElementDeclaration(this, filepath, target);
  if (!declaration) return [];

  const source = this.getSource(filepath) ?? '';
  const edit = updateSettingEdit(declaration, settingName, value, source);
  return edit
    ? [
        edit,
      ]
    : [];
}

export function updateElementSetting (
  this: Compiler,
  filepath: Filepath,
  target: ElementIdentifier,
  settingName: string,
  value: string | null | undefined,
): string {
  const source = this.getSource(filepath) ?? '';
  const edits = this.updateElementSettingEdit(filepath, target, settingName, value);
  if (edits.length === 0) return source;
  return applyTextEdits(source, edits);
}

export function findNamedElementDeclaration (compiler: Compiler, filepath: Filepath, target: ElementIdentifier): SyntaxNode | undefined {
  const schema = ('schema' in target ? target.schema : undefined) ?? DEFAULT_SCHEMA_NAME;

  switch (target.kind) {
    case SymbolKind.Column: {
      const tableSymbol = lookupElementSymbol(compiler, filepath, schema, target.table, SymbolKind.Table);
      return tableSymbol ? compiler.lookupMembers(tableSymbol, SymbolKind.Column, target.column)?.declaration : undefined;
    }
    case SymbolKind.Table:
      return lookupElementSymbol(compiler, filepath, schema, target.table)?.declaration;
    case SymbolKind.Enum:
    case SymbolKind.StickyNote:
    case SymbolKind.TableGroup:
      return lookupElementSymbol(compiler, filepath, schema, target.name, target.kind)?.declaration;
    case SymbolKind.Schema:
      return lookupElementSymbol(compiler, filepath, target.schema, '', SymbolKind.Schema)?.declaration;
    default:
      return undefined;
  }
}

function updateDepSettingEdit (compiler: Compiler, filepath: Filepath, target: DepIdentifier, settingName: string, value: string | null | undefined): TextEdit[] {
  const source = compiler.getSource(filepath) ?? '';
  const definition = findDepDefinition(compiler, filepath, target);
  if (!definition) return [];

  if (definition.kind === 'inline') {
    if (value === null) return [];

    const up = formatEndpoint(target.upstream);
    const down = formatEndpoint(target.downstream);
    const setting = formatSetting(settingName, value);

    const depBlock = setting
      ? `Dep [${setting}] {\n  ${up} -> ${down}\n}`
      : `Dep {\n  ${up} -> ${down}\n}`;
    return [
      { start: definition.fullStart, end: definition.fullEnd, newText: '' },
      { start: source.length, end: source.length, newText: '\n\n' + depBlock + '\n' },
    ];
  }

  const { declaration } = definition;
  const { body } = declaration;

  if (body instanceof FunctionApplicationNode) {
    const headerEdit = updateSettingEdit(declaration, settingName, value, source);
    if (headerEdit) return [
      headerEdit,
    ];
    const edgeEdit = updateSettingEdit(body, settingName, value, source);
    if (edgeEdit) return [
      edgeEdit,
    ];
    return [];
  }

  const edit = updateSettingEdit(declaration, settingName, value, source);
  return edit
    ? [
        edit,
      ]
    : [];
}

// No edit (an empty list) when the target matches no ref or several, or names an inline ref on a column with several inline refs
function updateRefSettingEdit (compiler: Compiler, filepath: Filepath, target: RefIdentifier, settingName: string, value: string | null | undefined): TextEdit[] {
  const source = compiler.getSource(filepath) ?? '';
  const result = findRefDefinition(compiler, filepath, target);

  if (!result) return [];

  if (result.kind === 'inline') {
    const list = result.column.args.find((a): a is ListExpressionNode => a instanceof ListExpressionNode);
    const refCount = (list?.elementList ?? []).filter((e) => settingNameOf(e) === SettingName.Ref).length;
    // The column's `nest`/`home` are its inline ref's: edit them in place, so the ref stays on its column.
    // A column with several inline refs has no single ref they belong to: no edit
    if (isInlineRefSetting(settingName.toLowerCase())) {
      if (refCount !== 1) return [];
      const edit = updateSettingEdit(result.column, settingName, value, source);
      return edit
        ? [
            edit,
          ]
        : [];
    }

    if (value === null) return [];
    if (!target.endpoints) return [];
    const left = formatEndpoint(target.endpoints[0]);
    const right = formatEndpoint(target.endpoints[1]);
    // Moving the ref out to a standalone `Ref:` takes its column's `nest`/`home` along
    const carried = (list?.elementList ?? [])
      .filter((e) => isInlineRefSetting(settingNameOf(e) ?? ''))
      .map((e) => source.slice(e.start, e.end));
    // Carrying them out of a column with several inline refs would drop the other refs: no edit
    if (carried.length && refCount > 1) return [];
    const setting = formatSetting(settingName, value);
    const settings = [
      ...(setting
        ? [
            setting,
          ]
        : []),
      ...carried,
    ];
    const refLine = settings.length
      ? `Ref: ${left} ${result.op} ${right} [${settings.join(', ')}]`
      : `Ref: ${left} ${result.op} ${right}`;
    const columnEdit = carried.length && list
      ? removeSettingsEdit(list, [
          SettingName.Ref,
          SettingName.Nest,
          SettingName.Home,
        ], source)
      : { start: result.fullStart, end: result.fullEnd, newText: '' };
    return [
      columnEdit,
      { start: source.length, end: source.length, newText: '\n\n' + refLine + '\n' },
    ];
  }

  const edit = updateSettingEdit(result.node, settingName, value, source);
  return edit
    ? [
        edit,
      ]
    : [];
}

function settingNameOf (element: SyntaxNode): string | undefined {
  return element instanceof AttributeNode ? extractSettingName(element)?.toLowerCase() : undefined;
}

// Removes every setting named in `names` from a [...] list, and the list itself (with its leading spaces) when none is left
function removeSettingsEdit (list: ListExpressionNode, names: string[], source: string): TextEdit {
  const elements = list.elementList;
  const kept = elements.filter((e) => !names.includes(settingNameOf(e) ?? ''));
  if (kept.length === 0) {
    let start = list.start;
    while (start > 0 && source[start - 1] === ' ') start--;
    return { start, end: list.end, newText: '' };
  }
  return {
    start: elements[0].start,
    end: elements[elements.length - 1].end,
    newText: kept.map((e) => source.slice(e.start, e.end)).join(', '),
  };
}

function updateArchElementSettingEdit (compiler: Compiler, filepath: Filepath, target: ArchElementIdentifier, settingName: string, value: string | null | undefined): TextEdit[] {
  const declaration = findArchElement(compiler, filepath, target.name, target.role);
  if (!declaration) return [];

  const edit = updateSettingEdit(declaration, settingName, value, compiler.getSource(filepath) ?? '');
  return edit
    ? [
        edit,
      ]
    : [];
}

function updateArchLinkSettingEdit (compiler: Compiler, filepath: Filepath, target: ArchLinkIdentifier, settingName: string, value: string | null | undefined): TextEdit[] {
  const source = compiler.getSource(filepath) ?? '';
  const definition = findArchLink(compiler, filepath, target.from, target.to, target.fromRole, target.toRole);
  if (!definition) return [];

  // An inline link has no list of its own, so it moves out to a `Link:` that can carry the setting, as an inline ref does
  if (definition.kind === 'inline') {
    const handle = handleOf(definition.element);
    const role = roleOf(definition.element);
    const target = new LinkMetadata(definition.attribute).endpoints(compiler)[1];
    const targetHandle = target && getLocalHandle(compiler, target, filepath);
    const targetRole = target && getSymbolRole(target);
    if (value === null || !definition.element.attributeList || handle === undefined || !role || targetHandle === undefined || !targetRole) return [];
    const setting = formatSetting(settingName, value);
    const line = `Link: ${formatRoleQualifiedName(handle, role)} ${definition.op} ${formatRoleQualifiedName(targetHandle, targetRole)}`;
    return [
      removeAttributeEdit(definition.element.attributeList, definition.attribute, source),
      { start: source.length, end: source.length, newText: `\n\n${setting ? `${line} [${setting}]` : line}\n` },
    ];
  }

  const { declaration } = definition;
  // The list after `a > b` is read before the header's, so the header is written only when it is the link's only list
  const useHeader = !getArchLinkParts(declaration)?.row?.settings && !!declaration.attributeList;
  const node = useHeader ? declaration : getArchNodeBody(declaration)[0];
  const edit = updateSettingEdit(node, settingName, value, compiler.getSource(filepath) ?? '');
  return edit
    ? [
        edit,
      ]
    : [];
}
