import type { LanguagePlugin } from './plugin.js';
import typescriptPlugin from './plugins/typescript.js';
import javascriptPlugin from './plugins/javascript.js';

const plugins: LanguagePlugin[] = [];
const extMap = new Map<string, LanguagePlugin>();

export function registerPlugin(plugin: LanguagePlugin): void {
  plugins.push(plugin);
  for (const ext of plugin.extensions) {
    extMap.set(ext, plugin);
  }
}

export function getPluginForFile(filePath: string): LanguagePlugin | undefined {
  const ext = filePath.slice(filePath.lastIndexOf('.'));
  return extMap.get(ext);
}

export function getSupportedExtensions(): string[] {
  return [...extMap.keys()];
}

// Register built-in plugins
registerPlugin(typescriptPlugin);
registerPlugin(javascriptPlugin);
