import jwt from "jsonwebtoken";
import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError } from "./errors.js";
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export function authenticate(pool, config) {
  return async (req, res, next) => {
    let token;
    try {
      token = jwt.verify(req.cookies.ats_session, config.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: "ats",
        audience: "ats-browser",
      });
    } catch {
      throw new HttpError(401, "UNAUTHENTICATED", "Please log in");
    }
    const {
      rows: [user],
    } = await pool.query(
      `SELECT u.id,u.workspace_id,u.email,u.role,s.id AS session_id,s.csrf_hash
      FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND u.id=$2 AND u.active AND s.expires_at>now()`,
      [token.jti, token.sub],
    );
    if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Session expired");
    req.user = user;
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const provided = req.get("x-csrf-token");
      if (
        !provided ||
        !timingSafeEqual(
          Buffer.from(digest(provided)),
          Buffer.from(user.csrf_hash),
        )
      )
        throw new HttpError(403, "CSRF", "Invalid request token");
    }
    next();
  };
}
export const roles =
  (...allowed) =>
  (req, res, next) => {
    if (!allowed.includes(req.user.role))
      throw new HttpError(403, "FORBIDDEN", "Insufficient permissions");
    next();
  };
export const writer = roles("administrator", "recruiter");
export const reviewer = roles("administrator", "reviewer");
