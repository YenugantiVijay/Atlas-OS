import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { newPasswordError, WORKSPACE_IDLE_MS, WORKSPACE_SESSION_MS } from './access-policy';
import { useWorkspaceSession } from './useWorkspaceSession';
afterEach(() => { vi.useRealTimers(); sessionStorage.clear(); });
describe('client account protection', () => {
 it('rejects short new passwords and accepts long passphrases', () => {
  expect(newPasswordError('short')).toContain('12');
  expect(newPasswordError('a unique long passphrase')).toBeNull();
 });
 it('signs out an unattended cloud session', () => {
  vi.useFakeTimers(); const signOut=vi.fn().mockResolvedValue(undefined);
  renderHook(()=>useWorkspaceSession('user','school',signOut));
  act(()=>vi.advanceTimersByTime(WORKSPACE_IDLE_MS)); expect(signOut).toHaveBeenCalledTimes(1);
  act(()=>vi.advanceTimersByTime(60000)); expect(signOut).toHaveBeenCalledTimes(1);
 });
 it('allows interaction to extend idle time but never the eight-hour session', () => {
  vi.useFakeTimers(); const signOut=vi.fn().mockResolvedValue(undefined);
  renderHook(()=>useWorkspaceSession('user','shop',signOut));
  for(let i=0;i<WORKSPACE_SESSION_MS/(20*60000)-1;i++)act(()=>{
   vi.advanceTimersByTime(20*60000); window.dispatchEvent(new Event('keydown'));
  });
  expect(signOut).not.toHaveBeenCalled();
  act(()=>vi.advanceTimersByTime(20*60000)); expect(signOut).toHaveBeenCalledTimes(1);
 });
 it('retains inactivity across reloads and ignores demo sessions', () => {
  vi.useFakeTimers(); const signOut=vi.fn().mockResolvedValue(undefined);
  sessionStorage.setItem('atlas-session-policy:shop:user',JSON.stringify({started:Date.now()-WORKSPACE_IDLE_MS,activity:Date.now()-WORKSPACE_IDLE_MS}));
  const hook=renderHook(()=>useWorkspaceSession('user','shop',signOut));
  expect(signOut).toHaveBeenCalledTimes(1); hook.unmount(); signOut.mockClear();
  renderHook(()=>useWorkspaceSession(undefined,'shop',signOut));
  act(()=>vi.advanceTimersByTime(WORKSPACE_SESSION_MS));expect(signOut).not.toHaveBeenCalled();
 });
});
