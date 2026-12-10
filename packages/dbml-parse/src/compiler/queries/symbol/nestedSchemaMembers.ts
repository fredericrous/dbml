import { type NodeSymbol, SchemaSymbol } from '@/core/types/symbol';
import type Compiler from '../../index';

// The original symbols of `symbol`'s members and of its nested schemas' members, recursively.
// `inNestedSchema` asks this once per program or schema instead of scanning the members on every lookup.
// Cycle rule: reads only symbolMembers, never the resolution index (NodeMetadata.isVisibleFrom relies on it).
export function nestedSchemaMembers (this: Compiler, symbol: NodeSymbol): ReadonlySet<NodeSymbol> {
  const result = new Set<NodeSymbol>();
  for (const member of symbol.members(this)) {
    result.add(member.originalSymbol);
    if (member instanceof SchemaSymbol) {
      for (const nested of this.nestedSchemaMembers(member)) result.add(nested);
    }
  }
  return result;
}
