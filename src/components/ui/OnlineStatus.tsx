import { useEffect, useState } from 'react';
export function OnlineStatus() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    // Remove only this app's former worker/cache. Keep unrelated registrations and data.
    if ('serviceWorker' in navigator) void navigator.serviceWorker.getRegistrations().then(regs => {
      for (const reg of regs) {
        const script = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL;
        if (script === new URL('/sw.js', location.origin).href) void reg.unregister();
      }
    }).catch(() => undefined);
    if ('caches' in window) void caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('atlas-public-pwa-')).map(key => caches.delete(key)))).catch(() => undefined);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return offline ? <aside role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">Atlas OS needs an internet connection. Reconnect before saving; check any unconfirmed transaction before retrying.</aside> : null;
}
