/** « /r/CODE » si l'adresse est un lien d'invitation, sinon null. */
export function cheminInvitation(url: string): string | null {
  try {
    const { pathname } = new URL(url);
    return /^\/r\/[A-Za-z0-9]{4,8}\/?$/.test(pathname) ? pathname.replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}
