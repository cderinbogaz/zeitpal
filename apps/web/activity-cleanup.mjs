// Keep the dashboard and maintenance task on the same D1 binding.
export async function cleanup(db, now = Date.now()) {
  const before = now - 30 * 86400000;
  await db.batch([
    db.prepare('DELETE FROM digest_deliveries WHERE updated<=?').bind(before),
    db.prepare('DELETE FROM device_pairings WHERE expires <= ?').bind(now),
    db
      .prepare(
        "UPDATE work_sessions SET state='stopped', reason='expired' WHERE state!='stopped' AND device IN (SELECT id FROM activity_devices WHERE expires<=?)",
      )
      .bind(now),
    db.prepare('DELETE FROM activity_devices WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM work_events WHERE ended<=?').bind(before),
    db.prepare('DELETE FROM work_sessions WHERE confirmed<=?').bind(before),
  ]);
}
