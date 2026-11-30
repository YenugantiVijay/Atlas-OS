import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Session } from '@supabase/supabase-js';
import { newPasswordError, sessionStartedAt, WORKSPACE_SESSION_MS } from './access-policy';
import { useWorkspaceSession } from './useWorkspaceSession';
const session=(started:number,issued=started)=>({user:{id:'user'},access_token:'header.'+btoa(JSON.stringify({iat:issued/1000,amr:[{method:'password',timestamp:started/1000},{method:'totp',timestamp:started/1000+1}]}))+'.sig'}) as Session;
afterEach(()=>vi.useRealTimers());
describe('daily client account protection',()=>{
 it('requires long new passwords',()=>{expect(newPasswordError('short')).toContain('12');expect(newPasswordError('a unique long passphrase')).toBeNull();});
 it('signs out at 24 hours regardless of interaction',()=>{
  vi.useFakeTimers();const start=Date.now(),out=vi.fn().mockResolvedValue(undefined);
  renderHook(()=>useWorkspaceSession(session(start),out));
  act(()=>vi.advanceTimersByTime(WORKSPACE_SESSION_MS-10000));expect(out).not.toHaveBeenCalled();
  act(()=>{window.dispatchEvent(new Event('keydown'));vi.advanceTimersByTime(10000);});expect(out).toHaveBeenCalledTimes(1);
 });
 it('does not extend the deadline when tokens refresh',()=>{
  vi.useFakeTimers();const start=Date.now(),out=vi.fn().mockResolvedValue(undefined);
  const hook=renderHook(({value})=>useWorkspaceSession(value,out),{initialProps:{value:session(start)}});
  act(()=>vi.advanceTimersByTime(WORKSPACE_SESSION_MS-10000));hook.rerender({value:session(start,Date.now())});
  act(()=>vi.advanceTimersByTime(10000));expect(out).toHaveBeenCalledTimes(1);
 });
 it('rejects an old session immediately after reopening or waking',()=>{
  vi.useFakeTimers();const out=vi.fn().mockResolvedValue(undefined);
  renderHook(()=>useWorkspaceSession(session(Date.now()-WORKSPACE_SESSION_MS),out));expect(out).toHaveBeenCalledTimes(1);
 });
 it('skips demo state and leaves unavailable JWT metadata to the server guard',()=>{
  expect(sessionStartedAt('invalid')).toBeUndefined();const out=vi.fn().mockResolvedValue(undefined);
  renderHook(()=>useWorkspaceSession(null,out));expect(out).not.toHaveBeenCalled();
 });
 it('honors API expiry even when JWT timing metadata is unavailable',()=>{
  const out=vi.fn().mockResolvedValue(undefined);
  renderHook(()=>useWorkspaceSession({user:{id:'user'},access_token:'invalid'} as Session,out));
  act(()=>window.dispatchEvent(new Event('atlas-session-ended')));expect(out).toHaveBeenCalledTimes(1);
 });

});
