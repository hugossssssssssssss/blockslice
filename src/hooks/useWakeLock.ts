import { useCallback, useEffect, useRef, useState } from 'react';

export function useWakeLock(): {
  supported: boolean;
  active: boolean;
  toggle: () => Promise<void>;
} {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof navigator.wakeLock?.request === 'function';
  const [active, setActive] = useState(false);
  const desiredRef = useRef(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  const acquire = useCallback(async () => {
    if (!supported) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener('release', () => {
        if (!desiredRef.current) setActive(false);
      });
    } catch {
      desiredRef.current = false;
      setActive(false);
    }
  }, [supported]);

  const release = useCallback(async () => {
    desiredRef.current = false;
    setActive(false);
    try {
      await sentinelRef.current?.release();
    } catch {
      // Ignore
    }
    sentinelRef.current = null;
  }, []);

  const toggle = useCallback(async () => {
    if (!supported) return;
    if (desiredRef.current) {
      await release();
    } else {
      desiredRef.current = true;
      await acquire();
    }
  }, [acquire, release, supported]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && desiredRef.current) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void release();
    };
  }, [acquire, release]);

  return { supported, active, toggle };
}
