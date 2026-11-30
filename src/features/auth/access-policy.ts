/** New accounts use a long password; existing passwords remain valid for sign-in. */
export const NEW_PASSWORD_MINIMUM = 12;
export function newPasswordError(password: string): string | null {
  return password.length < NEW_PASSWORD_MINIMUM
    ? 'Use at least 12 characters. A unique passphrase is easiest to remember.' : null;
}
export const WORKSPACE_IDLE_MS = 30 * 60 * 1000;
export const WORKSPACE_SESSION_MS = 8 * 60 * 60 * 1000;
export function sessionExpired(now: number, lastActivity: number, started: number): boolean {
  return now - lastActivity >= WORKSPACE_IDLE_MS || now - started >= WORKSPACE_SESSION_MS;
}
