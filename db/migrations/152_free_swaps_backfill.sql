-- Runs after 150 (which adds memberships.payment_id and source). See 028_free_swaps_expire.sql.
-- Limited years already bought on the test site: mark the grant they received.
UPDATE memberships s SET free_swaps_granted = 30
 WHERE s.level = 'limited' AND s.source IN ('kiosk', 'gift') AND s.ends_on > current_date
   AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.id = s.payment_id AND p.status = 'refunded')
   AND EXISTS (SELECT 1 FROM ledger_entries l WHERE l.member_id = s.member_id AND l.reason = 'membership_free_swaps' AND l.external_ref = 'payment:' || s.payment_id || ':free_swaps');
