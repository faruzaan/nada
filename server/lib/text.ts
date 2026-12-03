const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });

export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b);
}

export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function stripDiacritics(value: string): string {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '');
}

export function sortName(value: string): string {
  const normalized = normalizeWhitespace(stripDiacritics(value)).toLowerCase();
  return normalized.replace(/^(the|a|an)\s+/i, '');
}

export function slugify(value: string): string {
  return (
    stripDiacritics(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'unknown'
  );
}

export function splitArtistNames(artist: string | undefined, artists: string[] | undefined): string[] {
  if (artists && artists.length > 0) {
    return [...new Set(artists.map((name) => normalizeWhitespace(name)).filter(Boolean))];
  }
  if (!artist) return [];
  const normalized = normalizeWhitespace(artist);
  if (!normalized) return [];

  // Semicolons are an unambiguous multi-value separator.
  if (normalized.includes(';')) {
    return [...new Set(normalized.split(';').map(normalizeWhitespace).filter(Boolean))];
  }

  // Only split comma credits when there are at least three names. This keeps
  // names such as "Tyler, The Creator" and "Earth, Wind & Fire" intact.
  const parts = normalized.split(',').map(normalizeWhitespace).filter(Boolean);
  if (parts.length >= 3) return [...new Set(parts)];

  return [normalized];
}

export function normalizeForMatch(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/\b(feat|featuring|ft|with)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
