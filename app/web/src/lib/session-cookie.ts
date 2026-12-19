/**
 * Whether Clerk's `__client_uat` cookie says this browser may be signed in. Clerk keeps it on the
 * site's own domain (with a per-app copy whose name carries a suffix): 0 when signed out, the time
 * of the last sign-in otherwise. It can be read before Clerk loads, so signed-out visitors don't
 * have to wait for Clerk to find out.
 */
export function hasSessionCookie() {
  return document.cookie.split(";").some((cookie) => {
    const [name = "", value] = cookie.trim().split("=");
    return name.startsWith("__client_uat") && Number(value) > 0;
  });
}
