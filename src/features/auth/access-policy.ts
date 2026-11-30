/** New accounts use a long password; existing passwords remain valid for sign-in. */
export const NEW_PASSWORD_MINIMUM = 12;
export function newPasswordError(password: string): string | null {
  return password.length < NEW_PASSWORD_MINIMUM
    ? 'Use at least 12 characters. A unique passphrase is easiest to remember.' : null;
}
export const WORKSPACE_SESSION_MS = 24 * 60 * 60 * 1000;
export function sessionStartedAt(token: string): number | undefined {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
    if (!Array.isArray(claims.amr)) return undefined;
    const times = claims.amr.map((item: { timestamp?: number }) => item.timestamp)
      .filter((time: unknown): time is number => typeof time === 'number' && Number.isFinite(time) && time > 0);
    return times.length ? Math.min(...times) * 1000 : undefined;
  } catch { return undefined; }
}
