export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export async function logAudit(db, { user, module, action, entityType = null, entityId = null, details = null, ip = null }) {
  try {
    await db.run(`
      INSERT INTO audit_logs (user_id, username, module, action, entity_type, entity_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      user?.id || null,
      user?.username || 'system',
      module,
      action,
      entityType,
      entityId != null ? String(entityId) : null,
      typeof details === 'string' ? details : JSON.stringify(details),
      ip || null
    );
  } catch {
    // audit logging must never break primary transaction flow
  }
}

export async function createNotification(db, { userId = null, category, title, message }) {
  await db.run(`
    INSERT INTO notifications (user_id, category, title, message)
    VALUES (?, ?, ?, ?)
  `, userId, category, title, message);
}

export async function nextDocNumber(db, prefixKey, defaultPrefix, table, column) {
  const row = await db.get('SELECT setting_value FROM settings WHERE setting_key = ?', prefixKey);
  const prefix = row?.setting_value || defaultPrefix;
  const countRow = await db.get(`SELECT COUNT(*) as cnt FROM ${table}`);
  let seq = Number(countRow.cnt) + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await db.get(`SELECT 1 FROM ${table} WHERE ${column} = ?`, candidate);
    if (!exists) return candidate;
    seq += 1;
  }
}
