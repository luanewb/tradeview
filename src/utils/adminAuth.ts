export const ADMIN_USERNAME = 'luandev';

export function isAdminUser(
  user: { username?: string | null; isAdmin?: boolean } | null | undefined
): boolean {
  if (!user) return false;
  if (user.isAdmin === true) return true;
  return String(user.username ?? '').trim().toLowerCase() === ADMIN_USERNAME;
}
