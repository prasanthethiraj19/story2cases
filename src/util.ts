export function pad(n: number, width = 3): string {
  return String(n).padStart(width, '0');
}

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function clean(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/^[\s:,;.-]+|[\s:,;.]+$/g, '').trim();
}

export function titleCase(text: string): string {
  const t = clean(text);
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function lowerFirst(text: string): string {
  const t = clean(text);
  if (!t) return t;
  if (/^[A-Z]{2}/.test(t)) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

export function csvEscape(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = key(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

export function slug(text: string): string {
  return normalize(text).replace(/\s+/g, '-').slice(0, 48);
}
