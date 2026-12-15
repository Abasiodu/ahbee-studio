import { defineMiddleware } from "nitro";
import { createError, getRequestURL } from "nitro/h3";
import { isAdminEmail, verifyUserIdentity } from "../utils/integrations";

/**
 * TEMPORARY admin lock for integrations.
 *
 * Integrations are still being set up by the owner, so every
 * /api/integrations/* route is restricted to the admin account
 * (info@ahbeeagency.com) until setup is finished. Non-admins get a 403
 * with a "coming soon" message, so the lock holds even if someone calls
 * the API directly instead of using the UI.
 *
 * OAuth callbacks are exempt: they are reached by redirecting back from
 * the provider with a single-use state nonce and no Authorization header,
 * and they only complete connections the admin started. The state nonce
 * still binds each callback to the user who started the flow.
 *
 * To unlock integrations for all users once setup is finished, delete
 * this file (and the isAdminEmail checks in the client UI).
 */
const CALLBACK_SUFFIX = "/callback";

export default defineMiddleware(async (event, next) => {
  const { pathname } = getRequestURL(event);
  if (!pathname.startsWith("/api/integrations/")) {
    return next();
  }
  if (pathname.endsWith(CALLBACK_SUFFIX)) {
    return next();
  }
  const { email } = await verifyUserIdentity(event);
  if (!isAdminEmail(email)) {
    throw createError({
      statusCode: 403,
      statusMessage:
        "Integrations are coming soon. We are still setting them up — please check back shortly.",
    });
  }
  return next();
});
