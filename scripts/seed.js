import bcrypt from "bcryptjs";
import { z } from "zod";
import { createPool, transaction } from "../backend/src/config/db.js";
const email = z.string().email().parse(process.env.SEED_EMAIL).toLowerCase();
const password = z.string().min(14).max(72).parse(process.env.SEED_PASSWORD);
const pool = createPool(process.env.DATABASE_URL);
try {
  const hash = await bcrypt.hash(password, 12);
  await transaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('ats_seed'))");
    if (
      (await db.query("SELECT id FROM users WHERE email=$1", [email])).rowCount
    ) {
      console.log("Account exists; password unchanged");
      return;
    }
    const {
      rows: [workspace],
    } = await db.query(
      "INSERT INTO workspaces(name) VALUES('Recruitment workspace') RETURNING id",
    );
    await db.query(
      "INSERT INTO users(workspace_id,email,password_hash,role) VALUES($1,$2,$3,'administrator')",
      [workspace.id, email, hash],
    );
    await db.query("INSERT INTO retention_policies(workspace_id) VALUES($1)", [
      workspace.id,
    ]);
    console.log("Administrator provisioned");
  });
} finally {
  await pool.end();
}
