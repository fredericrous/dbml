import type Compiler from '@/compiler';
import Lexer, { mayHaveFrontMatter } from '@/core/lexer/lexer';
import type { Filepath } from '@/core/types/filepath';
import { SyntaxTokenKind } from '@/core/types/tokens';

export type FileKind = 'dbml' | 'arch';

export const ARCH_DIAGRAM_TYPES = new Set(['arch', 'architecture']);

export const isArchDiagramType = (type: string | null | undefined): boolean => !!type && ARCH_DIAGRAM_TYPES.has(type.toLowerCase());

export function readFrontMatter (block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of block.split('\n')) {
    const text = line.trim();
    if (!text || text === '---') continue;
    const colon = text.indexOf(':');
    if (colon <= 0) continue;
    const key = text.slice(0, colon).trim();
    const value = text.slice(colon + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key) out[key] = value;
  }
  return out;
}

// Lex the file and extract front matter key-value pairs from the first non-trivia token
export function frontMatter (this: Compiler, filepath: Filepath): Record<string, string> {
  const source = this.getSource(filepath) ?? '';
  if (!mayHaveFrontMatter(source)) return {};
  const tokens = new Lexer(source, filepath).lex().getValue();
  const first = tokens[0];
  if (first?.kind === SyntaxTokenKind.FRONT_MATTER) {
    return readFrontMatter(first.value);
  }
  return {};
}

// Determine whether a file is a DBML or architecture file from its front matter
export function fileKind (this: Compiler, filepath: Filepath): FileKind {
  return isArchDiagramType(this.frontMatter(filepath).diagram_type) ? 'arch' : 'dbml';
}

// Whether `filepath` is an architecture file. The module dispatchers ask this on every call, so a file
// without a front matter fence answers 'no' without running the fileKind query.
export function isArchFile (compiler: Compiler, filepath: Filepath): boolean {
  return mayHaveFrontMatter(compiler.getSource(filepath)) && compiler.fileKind(filepath) === 'arch';
}
