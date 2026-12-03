import fs from 'node:fs/promises';
import type { LyricsResponse } from '../../shared/types';

const TIMESTAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const METADATA = /^\[(ar|ti|al|by|offset|length|re|ve|tool|encoding):(.*)\]$/i;

function fractionToMs(fraction: string | undefined): number {
  if (!fraction) return 0;
  if (fraction.length === 1) return Number(fraction) * 100;
  if (fraction.length === 2) return Number(fraction) * 10;
  return Number(fraction.slice(0, 3));
}

export function parseLrc(input: string): LyricsResponse {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let offsetMs = 0;
  const lines: { timeMs: number; text: string }[] = [];
  const plainLines: string[] = [];

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const metadata = line.match(METADATA);
    if (metadata) {
      if (metadata[1]?.toLowerCase() === 'offset') {
        const parsed = Number(metadata[2]);
        if (Number.isFinite(parsed)) offsetMs = parsed;
      }
      continue;
    }

    TIMESTAMP.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP.exec(line)) !== null) {
      const minutes = Number(match[1] ?? 0);
      const seconds = Number(match[2] ?? 0);
      const ms = fractionToMs(match[3]);
      timestamps.push(minutes * 60_000 + seconds * 1000 + ms);
    }

    const content = line.replace(TIMESTAMP, '').trim();
    if (timestamps.length === 0) {
      plainLines.push(line);
      continue;
    }
    if (!content) continue;
    // Some LRC files put credits on timestamped lines at the start. They are
    // metadata, not lyrics, so skip the common labels.
    if (
      /^(作词|作曲|编曲|制作人|作詞|編曲|製作人|lyrics?|composer|arranger|producer|mix(ed)?|master(ed)?)\s*[:：]/iu.test(
        content,
      )
    ) {
      continue;
    }
    for (const timestamp of timestamps) {
      lines.push({ timeMs: Math.max(0, timestamp + offsetMs), text: content });
    }
  }

  if (lines.length === 0) {
    return {
      synced: false,
      lines: [],
      plain: plainLines.join('\n').trim() || undefined,
      offsetMs,
    };
  }

  lines.sort((a, b) => a.timeMs - b.timeMs);
  return { synced: true, lines, offsetMs };
}

export async function readLrcFile(filePath: string): Promise<LyricsResponse | null> {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return parseLrc(content);
  } catch {
    return null;
  }
}
