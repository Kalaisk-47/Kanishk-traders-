const { parseDurationToMs } = require("./jwt");

const DEFAULT_COOKIE_NAME = "kanishk_auth_token";

/**
 * Returns the configured authentication cookie name.
 */
function getAuthCookieName() {
  return (process.env.AUTH_COOKIE_NAME || DEFAULT_COOKIE_NAME).trim() || DEFAULT_COOKIE_NAME;
}

/**
 * Parses the Cookie HTTP header into a key/value map without extra dependencies.
 * @param {string | undefined} cookieHeader
 * @returns {Record<string, string>}
 */
function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== "string") {
    return cookies;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex <= 0) continue;

    const name = pair.slice(0, separatorIndex).trim();
    const rawValue = pair.slice(separatorIndex + 1).trim();
    if (!name) continue;

    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }

  return cookies;
}

/**
 * Resolves SameSite attribute safely ("lax", "strict", or "none").
 */
function resolveSameSite() {
  const raw = (process.env.COOKIE_SAME_SITE || "lax").trim().toLowerCase();
  if (raw === "strict" || raw === "lax" || raw === "none") {
    return raw;
  }
  return "lax";
}

/**
 * Resolves whether the auth cookie requires HTTPS.
 * Production and SameSite=None always enforce Secure=true.
 */
function resolveCookieSecure(sameSite) {
  if (sameSite === "none") {
    return true;
  }
  if (process.env.COOKIE_SECURE !== undefined && process.env.COOKIE_SECURE !== "") {
    return String(process.env.COOKIE_SECURE).toLowerCase() === "true";
  }
  return process.env.NODE_ENV === "production";
}

/**
 * Builds HttpOnly cookie options aligned with JWT expiration and environment.
 */
function getAuthCookieOptions() {
  const sameSite = resolveSameSite();
  const secure = resolveCookieSecure(sameSite);
  const expiresIn = (process.env.JWT_EXPIRES_IN || "7d").trim();

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    maxAge: parseDurationToMs(expiresIn)
  };
}

/**
 * Builds options passed to res.clearCookie so browsers remove the cookie reliably.
 */
function getClearCookieOptions() {
  const sameSite = resolveSameSite();
  const secure = resolveCookieSecure(sameSite);

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/"
  };
}

module.exports = {
  getAuthCookieName,
  parseCookies,
  getAuthCookieOptions,
  getClearCookieOptions
};
