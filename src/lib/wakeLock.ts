import { useEffect, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
}

export function useWakeLock(enabled: boolean): { active: boolean; supported: boolean } {
  const [active, setActive] = useState(false);
  const supported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator && Boolean(navigator.wakeLock);

  useEffect(() => {
    if (!enabled || !supported) {
      setActive(false);
      return;
    }
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    async function request() {
      try {
        const manager = (navigator as unknown as {
          wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        }).wakeLock;
        sentinel = await manager.request('screen');
        if (cancelled) {
          await sentinel.release();
          return;
        }
        setActive(true);
        sentinel.addEventListener('release', () => setActive(false));
      } catch {
        setActive(false);
      }
    }

    void request();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && enabled) void request();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel && !sentinel.released) void sentinel.release();
      setActive(false);
    };
  }, [enabled, supported]);

  return { active, supported };
}
