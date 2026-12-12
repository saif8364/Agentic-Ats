import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID, createHmac } from "node:crypto";
import { authenticate, digest } from "../middleware/auth.js";
import { HttpError } from "../middleware/errors.js";
import { transaction } from "../config/db.js";
import { audit } from "../repositories/audit.js";
const loginSchema = z
  .object({
    email: z
      .string()
      .email()
      .max(254)
      .transform((s) => s.toLowerCase()),
    password: z.string().min(1).max(72),
  })
  .strict();
const dummyHash = bcrypt.hashSync("no-user-account-placeholder", 12);
export function authRoutes(pool, config) {
  const router = Router();
  const csrfForSession = (sessionId) =>
    createHmac("sha256", config.JWT_SECRET)
      .update(`ats-csrf:${sessionId}`)
      .digest("hex");
  const cookieOptions = {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  };
  router.post(
    "/login",
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 20,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
    async (req, res) => {
      const { email, password } = loginSchema.parse(req.body);
      const {
        rows: [user],
      } = await pool.query("SELECT * FROM users WHERE email=$1 AND active", [
        email,
      ]);
      const valid = await bcrypt.compare(
        password,
        user?.password_hash ?? dummyHash,
      );
      if (!user || !valid) {
        if (user) await audit(pool, user, "auth.login_failed");
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password",
        );
      }
      const sessionId = randomUUID();
      const csrfToken = csrfForSession(sessionId);
      await transaction(pool, async (db) => {
        await db.query(
          "INSERT INTO sessions(id,user_id,csrf_hash,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",
          [sessionId, user.id, digest(csrfToken)],
        );
        await audit(db, user, "auth.login");
      });
      const token = jwt.sign({}, config.JWT_SECRET, {
        algorithm: "HS256",
        subject: user.id,
        jwtid: sessionId,
        issuer: "ats",
        audience: "ats-browser",
        expiresIn: "8h",
      });
      res.cookie("ats_session", token, {
        ...cookieOptions,
        maxAge: 8 * 60 * 60 * 1000,
      });
      res.json({
        user: { id: user.id, email: user.email, role: user.role },
        csrfToken,
      });
    },
  );
  router.use(authenticate(pool, config));
  router.get("/me", async (req, res) => {
    // Stable per-session token allows multiple tabs without making GET mutate session state.
    const csrfToken = csrfForSession(req.user.session_id);
    res.json({
      user: { id: req.user.id, email: req.user.email, role: req.user.role },
      csrfToken,
    });
  });
  router.post("/logout", async (req, res) => {
    await transaction(pool, async (db) => {
      await db.query("DELETE FROM sessions WHERE id=$1", [req.user.session_id]);
      await audit(db, req.user, "auth.logout");
    });
    res.clearCookie("ats_session", cookieOptions).status(204).end();
  });
  return router;
}
