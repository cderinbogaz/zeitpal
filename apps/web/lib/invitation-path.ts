// A navigation hint only. Membership and roles are resolved from D1 on acceptance.
export const joinCookie = 'zeitpal-join';
export const joinPath = /^\/join\/([a-zA-Z0-9_-]{1,128})$/;

export function pastedInvitation(value: string, origin: string) {
  try {
    const url = new URL(value.trim());
    if (url.origin !== origin || url.username || url.password) return null;
    const path = url.pathname.replace(/\/$/, '');
    return /^\/(join|invite)\/[a-zA-Z0-9_-]{1,128}$/.test(path) ? path : null;
  } catch {
    return null;
  }
}
