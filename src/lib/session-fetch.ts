/** Turn the API's authoritative daily-session denial into a visible sign-out. */
export const SESSION_ENDED_EVENT = 'atlas-session-ended';
export const sessionAwareFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (response.status === 401 && typeof window !== 'undefined') {
    try {
      const body = await response.clone().json();
      if (body?.code === 'PT401') window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
    } catch { /* Other 401 responses retain their normal handling. */ }
  }
  return response;
};
