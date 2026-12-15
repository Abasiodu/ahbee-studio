/**
 * TEMPORARY admin lock for integrations.
 *
 * Integrations (Google Analytics, Search Console, Facebook, Instagram,
 * TikTok, LinkedIn, email providers) are still being set up by the owner,
 * so they are locked for everyone except the admin account below. The
 * server enforces the same rule on every /api/integrations/* route
 * (see server/middleware/integrations-admin.ts).
 *
 * To unlock integrations for all users once setup is finished, remove
 * the isAdminEmail checks in the UI and delete that middleware file.
 */
export const ADMIN_EMAIL = "info@ahbeeagency.com";

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.trim().toLowerCase() === ADMIN_EMAIL;
}
