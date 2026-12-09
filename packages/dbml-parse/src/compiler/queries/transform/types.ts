// Modified by fredericrous/dbml, 2026: a ref identified by name.
import { MetadataKind, SymbolKind } from '@/core/types/symbol';

// Identifies any DBML element, `kind` is required to discriminate variants
// Individual interfaces allow `kind` to be optional for standalone use (e.g. renameTable)
export type ElementIdentifier = (
  SchemaIdentifier
  | TableIdentifier
  | ColumnIdentifier
  | EnumIdentifier
  | RefIdentifier
  | DepIdentifier
  | NoteIdentifier
  | TableGroupIdentifier
  | ArchElementIdentifier
  | ArchLinkIdentifier
) & { kind: string };

export interface SchemaIdentifier {
  kind?: typeof SymbolKind.Schema;
  schema: string;
}

export interface TableIdentifier {
  kind?: typeof SymbolKind.Table;
  schema?: string;
  table: string;
}

export interface ColumnIdentifier {
  kind?: typeof SymbolKind.Column;
  schema?: string;
  table: string;
  column: string;
}

export interface EnumIdentifier {
  kind?: typeof SymbolKind.Enum;
  schema?: string;
  name: string;
}

// A table endpoint, optionally narrowed to specific fields
// Shared by RefIdentifier and DepIdentifier
export interface EndpointRef {
  schemaName?: string | null;
  tableName: string;
  fieldNames?: string[];
}

// A ref, by its endpoints, or by name for a named standalone ref (`Ref name: ...`)
export type RefIdentifier = EndpointRefIdentifier | NamedRefIdentifier;

export interface EndpointRefIdentifier {
  kind?: typeof MetadataKind.Ref;
  endpoints: [EndpointRef, EndpointRef];
  name?: undefined;
}

export interface NamedRefIdentifier {
  kind?: typeof MetadataKind.Ref;
  /** The ref's name; with it, the name alone picks the ref */
  name: string;
  /** The ref's schema, the default schema when absent */
  schema?: string;
  endpoints?: [EndpointRef, EndpointRef];
}

export interface DepIdentifier {
  kind?: typeof MetadataKind.Dep;
  upstream: EndpointRef;
  downstream: EndpointRef;
}

export interface NoteIdentifier {
  kind?: typeof SymbolKind.StickyNote;
  name: string;
}

export interface TableGroupIdentifier {
  kind?: typeof SymbolKind.TableGroup;
  schema?: string;
  name: string;
}

// An architecture node, group or sticky note, by its handle (a note's handle is its name)
// `role` tells apart elements that share a handle (`Server api`, `Group api`); without it NAME_PRECEDENCE picks
export interface ArchElementIdentifier {
  kind?: typeof SymbolKind.Element;
  name: string;
  role?: string;
}

// An architecture link, matched in either direction
export interface ArchLinkIdentifier {
  kind?: 'Link';
  from: string;
  to: string;
  fromRole?: string;
  toRole?: string;
}
