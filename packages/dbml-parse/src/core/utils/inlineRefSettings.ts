// Modified by fredericrous/dbml, 2026: new file, the column settings (`nest`, `home`) that belong to the column's one inline ref.
import { CompileError, CompileErrorCode } from '@/core/types/errors';
import { SettingName } from '@/core/types/keywords';
import { AttributeNode, ListExpressionNode } from '@/core/types/nodes';
import { REF_METADATA_FIELDS } from '@/core/global_modules/metadata/registries';
import { aggregateSettingList, type Settings } from './validate';

/** Column settings that are fields of the column's inline ref, not of the column */
export const INLINE_REF_SETTINGS = [
  SettingName.Nest,
  SettingName.Home,
] as const;

export type InlineRefSetting = typeof INLINE_REF_SETTINGS[number];

export function isInlineRefSetting (name: string): name is InlineRefSetting {
  return (INLINE_REF_SETTINGS as readonly string[]).includes(name);
}

/** The column's inline refs: its `ref:` settings */
export function inlineRefsOf (settingMap: Settings): AttributeNode[] {
  return settingMap[SettingName.Ref] ?? [];
}

/**
  * Validate one of a column's inline-ref settings (`nest` or `home`):
  * its value, that it appears once, and that the column holds exactly one inline ref to attribute it to.
  * Each error sits on the setting itself (its name and value).
  */
export function validateInlineRefSetting (name: InlineRefSetting, attrs: AttributeNode[], settingMap: Settings): CompileError[] {
  const errors: CompileError[] = [];
  const field = REF_METADATA_FIELDS[name];

  if (attrs.length > 1) {
    errors.push(...attrs.map((attr) => new CompileError(CompileErrorCode.DUPLICATE_COLUMN_SETTING, `'${name}' can only appear once`, attr)));
  }

  attrs.forEach((attr) => {
    if (field.parse(attr.value) === undefined) {
      errors.push(new CompileError(CompileErrorCode.INVALID_COLUMN_SETTING_VALUE, field.message, attr));
    }
  });

  const refCount = inlineRefsOf(settingMap).length;
  if (refCount === 0) {
    errors.push(...attrs.map((attr) => new CompileError(
      CompileErrorCode.INVALID_COLUMN_SETTING_VALUE,
      `'${name}' needs an inline ref on this column: add 'ref: > table.col', or set it on a standalone Ref`,
      attr,
    )));
  } else if (refCount > 1) {
    errors.push(...attrs.map((attr) => new CompileError(
      CompileErrorCode.INVALID_COLUMN_SETTING_VALUE,
      `'${name}' needs exactly one inline ref on this column, found ${refCount}: keep one, or set it on a standalone Ref`,
      attr,
    )));
  }

  return errors;
}

export interface InlineRefFields {
  nest?: string;
  home?: boolean;
}

/**
  * The `nest` and `home` values a column gives its inline ref `refAttr`, read from the column's setting list.
  * Empty unless that list holds exactly this one inline ref; invalid values are skipped (reported at validate phase).
  */
export function inlineRefFields (refAttr: AttributeNode): InlineRefFields {
  const list = refAttr.parentOfKind(ListExpressionNode);
  if (!list) return {};

  const settingMap = aggregateSettingList(list).getValue();
  const refs = inlineRefsOf(settingMap);
  if (refs.length !== 1 || refs[0] !== refAttr) return {};

  const fields: InlineRefFields = {};
  const nestAttr = settingMap[SettingName.Nest]?.[0];
  const nest = nestAttr && REF_METADATA_FIELDS[SettingName.Nest].parse(nestAttr.value);
  if (nest !== undefined) fields.nest = nest;
  const homeAttr = settingMap[SettingName.Home]?.[0];
  const home = homeAttr && REF_METADATA_FIELDS[SettingName.Home].parse(homeAttr.value);
  if (home !== undefined) fields.home = home;
  return fields;
}
