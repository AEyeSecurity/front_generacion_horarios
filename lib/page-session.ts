export function isPublicPage(path: string): boolean {
  return path === "/" || path === "/home" ||
    ["/login", "/register", "/verify-email", "/verify-code", "/password-reset", "/invite"].some(prefix => path === prefix || path.startsWith(`${prefix}/`));
}

// Expiry screening only, not signature verification. The backend still validates identity.
export function hasUnexpiredAccess(token: string | undefined, now = Date.now()): boolean {
  if (!token) return false;
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(payload));
    return typeof exp === "number" && Number.isFinite(exp) && exp * 1000 > now;
  } catch {
    return false;
  }
}
