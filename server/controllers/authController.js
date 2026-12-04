const AppError = require("../utils/AppError");
const ownerModel = require("../models/ownerModel");
const { hashPassword, verifyPassword } = require("../utils/password");
const { signOwnerToken } = require("../utils/jwt");
const {
  getAuthCookieName,
  getAuthCookieOptions,
  getClearCookieOptions
} = require("../utils/cookies");

const MAX_USERNAME_LENGTH = 50;
const MAX_PASSWORD_LENGTH = 200;

let dummyHashPromise = null;

/**
 * Generates a one-time in-memory dummy bcrypt hash to equalize response timing
 * when a submitted username does not exist.
 */
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword("kanishk-dummy-timing-padding");
  }
  return dummyHashPromise;
}

/**
 * POST /api/auth/login
 * Authenticates the single owner account and sets an HttpOnly JWT cookie.
 */
async function loginOwner(req, res, next) {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return next(new AppError("Username and password are required.", 400));
    }

    const { username, password } = req.body;
    if (typeof username !== "string" || typeof password !== "string") {
      return next(new AppError("Username and password are required.", 400));
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      return next(new AppError("Username and password are required.", 400));
    }

    if (trimmedUsername.length > MAX_USERNAME_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return next(new AppError("Invalid username or password.", 401));
    }

    const owner = await ownerModel.findOwnerByUsername(trimmedUsername);
    if (!owner) {
      await verifyPassword(password, await getDummyHash());
      return next(new AppError("Invalid username or password.", 401));
    }

    const isPasswordValid = await verifyPassword(password, owner.password_hash);
    if (!isPasswordValid) {
      return next(new AppError("Invalid username or password.", 401));
    }

    const token = signOwnerToken(owner);
    res.cookie(getAuthCookieName(), token, getAuthCookieOptions());

    return res.status(200).json({
      status: "ok",
      message: "Login successful.",
      owner: {
        id: owner.id,
        username: owner.username,
        created_at: owner.created_at
      }
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/auth/logout
 * Clears the HttpOnly authentication cookie.
 */
function logoutOwner(req, res) {
  res.clearCookie(getAuthCookieName(), getClearCookieOptions());

  return res.status(200).json({
    status: "ok",
    message: "Logged out successfully."
  });
}

/**
 * GET /api/auth/me
 * Returns the currently authenticated owner profile.
 */
function getCurrentOwner(req, res) {
  return res.status(200).json({
    status: "ok",
    owner: req.owner
  });
}

module.exports = {
  loginOwner,
  logoutOwner,
  getCurrentOwner
};
