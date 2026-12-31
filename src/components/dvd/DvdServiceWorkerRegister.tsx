'use client';

import { useEffect } from 'react';

export function DvdServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      return;
    }
    if (
      typeof window === 'undefined' ||
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }

    void navigator.serviceWorker
      .register('/dvd-sw.js', { scope: '/dvd' })
      .catch(() => {
        // Échec silencieux (navigation privée, politique navigateur, etc.)
      });
  }, []);

  return null;
}
