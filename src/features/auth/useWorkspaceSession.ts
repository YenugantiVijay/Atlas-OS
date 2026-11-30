import { useEffect, useRef } from 'react';
import { sessionExpired } from './access-policy';

/** Browser inactivity protection supplements database authorization and MFA. */
export function useWorkspaceSession(userId: string | undefined, scope: string, signOut: () => Promise<void>) {
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;
  useEffect(() => {
    if (!userId) return;
    const key = `atlas-session-policy:${scope}:${userId}`;
    const now = Date.now();
    let started = now;
    let activity = now;
    let exiting = false;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (Number.isFinite(saved?.started) && Number.isFinite(saved?.activity)) {
        started = saved.started; activity = saved.activity;
      }
    } catch { /* Storage can be unavailable; in-memory protection still applies. */ }
    const save = () => { try { sessionStorage.setItem(key, JSON.stringify({ started, activity })); } catch { /* in-memory fallback */ } };
    const check = () => {
      if (!exiting && sessionExpired(Date.now(), activity, started)) {
        exiting = true;
        try { sessionStorage.removeItem(key); } catch { /* no persisted entry */ }
        void signOutRef.current();
      }
    };
    const touch = () => { check(); if (!exiting) { activity = Date.now(); save(); } };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach(event => window.addEventListener(event, touch, { passive: true }));
    document.addEventListener('visibilitychange', check);
    save(); check();
    const timer = window.setInterval(check, 15000);
    return () => {
      window.clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, touch));
      document.removeEventListener('visibilitychange', check);
    };
  }, [userId, scope]);
}
