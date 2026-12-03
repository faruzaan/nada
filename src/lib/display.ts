import { formatDuration, formatLongDuration } from '../../shared/format';

export { formatDuration, formatLongDuration };

export function initials(value: string): string {
  const parts = value
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '♪';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function gradientFromColor(color: string | null | undefined): string {
  const base = color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#6d4aff';
  return `linear-gradient(145deg, ${base}, color-mix(in srgb, ${base} 45%, #08080c))`;
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Selamat malam';
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return `${count} ${pluralForm ?? singular}`;
}

export function trackSubtitle(track: {
  artistName: string;
  albumTitle: string;
  year?: number | null;
}): string {
  return `${track.artistName} · ${track.albumTitle}`;
}
