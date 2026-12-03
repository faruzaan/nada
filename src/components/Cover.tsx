import { useEffect, useState } from 'react';
import { coverUrl } from '../api';
import { gradientFromColor, initials } from '../lib/display';

interface CoverProps {
  albumId?: number | null;
  version?: number;
  color?: string | null;
  title: string;
  size?: 160 | 320 | 640 | 1200;
  className?: string;
  priority?: boolean;
  srcOverride?: string | null;
}

export function Cover({
  albumId,
  version = 0,
  color,
  title,
  size = 320,
  className = '',
  priority = false,
  srcOverride = null,
}: CoverProps) {
  const src = srcOverride ?? coverUrl(albumId, version, size);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`cover cover--fallback ${className}`}
        style={{ background: gradientFromColor(color) }}
        aria-hidden="true"
      >
        <span>{initials(title)}</span>
      </div>
    );
  }

  return (
    <img
      className={`cover ${className}`}
      src={src}
      alt=""
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
