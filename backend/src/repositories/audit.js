export async function audit(db, user, action, entityId = null) {
  await db.query(
    "INSERT INTO audit_logs (workspace_id, actor_id, action, entity_id) VALUES ($1,$2,$3,$4)",
    [user.workspace_id, user.id, action, entityId],
  );
}
