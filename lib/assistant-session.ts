export const assistantSessionCookie = 'sc-assistant-session-version';

/** Read the storefront's account-change marker. It carries no credentials. */
export function assistantSessionVersion() {
  const prefix = assistantSessionCookie + '=';
  return document.cookie.split(';').map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length) ?? '';
}
