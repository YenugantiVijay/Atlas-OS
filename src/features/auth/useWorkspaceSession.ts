import { SESSION_ENDED_EVENT } from '@/lib/session-fetch';
import { useEffect, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sessionStartedAt, WORKSPACE_SESSION_MS } from './access-policy';

/** API checks the real auth.sessions row. This timer supplies the matching browser UX. */
export function useWorkspaceSession(session: Session | null, signOut: () => Promise<void>) {
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;
  const token = session?.access_token;
  useEffect(() => {
    if (!token) return;
    const started = sessionStartedAt(token);
    let exiting = false;
    const end = () => {
      if (!exiting) {
        exiting = true;
        void signOutRef.current();
      }
    };
    const check = () => {
      if (!exiting && started !== undefined && Date.now() >= started + WORKSPACE_SESSION_MS) {
        exiting = true;
        void signOutRef.current();
      }
    };
    check();
    const timer = window.setInterval(check, 10000);
    window.addEventListener(SESSION_ENDED_EVENT, end);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(SESSION_ENDED_EVENT, end);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [token]);
}
