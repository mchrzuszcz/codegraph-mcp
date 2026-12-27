export function formatName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const parseInput = (raw: string): string[] => {
  return raw.split(',').map(s => s.trim());
};
