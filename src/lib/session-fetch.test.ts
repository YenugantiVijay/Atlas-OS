import { it, expect, vi, afterEach } from 'vitest';
import { SESSION_ENDED_EVENT, sessionAwareFetch } from './session-fetch';
afterEach(()=>vi.unstubAllGlobals());
it('preserves responses and broadcasts only an authoritative session expiry',async()=>{
 const listener=vi.fn();window.addEventListener(SESSION_ENDED_EVENT,listener);
 try {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({code:'PT401'},{status:401})));
  const response=await sessionAwareFetch('https://atlas.test/rest/v1/orders');
  expect(await response.json()).toEqual({code:'PT401'});expect(listener).toHaveBeenCalledTimes(1);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({code:'invalid_credentials'},{status:401})));
  await sessionAwareFetch('https://atlas.test/auth/v1/token');expect(listener).toHaveBeenCalledTimes(1);
 }finally{window.removeEventListener(SESSION_ENDED_EVENT,listener);}
});
