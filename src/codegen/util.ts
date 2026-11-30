export function escapeSingle(text: string): string {
  return String(text ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\s+/g, ' ').trim();
}

export function pascalCase(text: string): string {
  const words = String(text ?? '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const joined = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
  const safe = joined.replace(/^[0-9]+/, '');
  return safe || 'GeneratedTest';
}

export function javaIdentifier(text: string): string {
  const p = pascalCase(text);
  return p.charAt(0).toLowerCase() + p.slice(1);
}

export function quoteList(items: string[]): string {
  return items.map((i) => `'${escapeSingle(i)}'`).join(', ');
}

export function storyTitleWithoutId(id: string, title: string): string {
  const t = String(title ?? '').trim();
  const prefix = String(id ?? '').trim().toLowerCase();
  return prefix && t.toLowerCase().startsWith(prefix) ? t.slice(prefix.length).trim() : t;
}

export function storyLabel(id: string, title: string): string {
  const bare = storyTitleWithoutId(id, title);
  return bare ? `${id} ${bare}` : String(id);
}
