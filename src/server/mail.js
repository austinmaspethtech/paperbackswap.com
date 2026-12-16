// Kept so older imports work. Email now lives in src/server/email.js (sendEmail, mailerFor, deliverOutbox).
import { mailerFor } from './email.js';
export const outboxMailer = (db) => mailerFor(db, {});
