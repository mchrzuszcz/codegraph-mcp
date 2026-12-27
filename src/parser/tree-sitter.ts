import Parser from 'tree-sitter';
import { getPluginForFile } from './registry.js';

// Cache Parser instances per language name to avoid setLanguage overhead (Pitfall 6)
const parsers = new Map<string, Parser>();

function getParser(lang: Parser.Language): Parser {
  // Use the language address as cache key
  const key = String(lang);
  let parser = parsers.get(key);
  if (!parser) {
    parser = new Parser();
    parser.setLanguage(lang);
    parsers.set(key, parser);
  }
  return parser;
}

export function parseFile(code: string, lang: 'typescript' | 'tsx' | 'javascript'): Parser.Tree {
  // Map old lang strings to extensions for plugin lookup
  const extForLang: Record<string, string> = {
    typescript: '.ts',
    tsx: '.tsx',
    javascript: '.js',
  };
  const ext = extForLang[lang];
  if (!ext) {
    throw new Error(`Unsupported language: ${lang}`);
  }
  const plugin = getPluginForFile(`file${ext}`);
  if (!plugin) {
    throw new Error(`Unsupported language: ${lang}`);
  }
  const language = plugin.getLanguage(ext);
  const parser = getParser(language);
  return parser.parse(code);
}

export function langFromExt(ext: string): 'typescript' | 'tsx' | 'javascript' {
  switch (ext) {
    case '.ts': return 'typescript';
    case '.tsx': return 'tsx';
    case '.js':
    case '.jsx': return 'javascript';
    default: return 'javascript';
  }
}
