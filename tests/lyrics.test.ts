import { describe, expect, it } from 'vitest';
import { parseLrc } from '../server/scanner/lyrics';

describe('parseLrc', () => {
  it('parses synced lines and ignores metadata', () => {
    const result = parseLrc(
      '[ar:Artist]\n[ti:Song]\n[00:01.50]Hello\n[00:03.25]World\n[00:05.00]',
    );
    expect(result.synced).toBe(true);
    expect(result.lines).toEqual([
      { timeMs: 1500, text: 'Hello' },
      { timeMs: 3250, text: 'World' },
    ]);
  });

  it('supports multiple timestamps and offset', () => {
    const result = parseLrc('[offset:500]\n[00:01.00][00:02.00]Repeat\n');
    expect(result.offsetMs).toBe(500);
    expect(result.lines.map((line) => line.timeMs)).toEqual([1500, 2500]);
  });

  it('filters timestamped credits', () => {
    const result = parseLrc(
      '[00:00.00] 作词 : Someone\n[00:01.00] 作曲 : Someone\n[00:02.00]Real lyric\n',
    );
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]?.text).toBe('Real lyric');
  });

  it('falls back to plain text', () => {
    const result = parseLrc('Just a line\nAnother line');
    expect(result.synced).toBe(false);
    expect(result.plain).toBe('Just a line\nAnother line');
  });
});
