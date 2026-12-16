// Email adapter. Test mode (the only mode until Austin approves launch) writes each message to the
// email_outbox table instead of sending it. Postmark replaces this at launch, behind the same send().
export function outboxMailer(db) {
  return {
    mode: 'test-outbox',
    send: ({ memberId, template, data }) =>
      db.query(`INSERT INTO email_outbox (member_id, template, data) VALUES ($1, $2, $3)`, [memberId ?? null, template, JSON.stringify(data || {})]),
  };
}
