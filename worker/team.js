// Media team allow-list, kept in a SQLite-backed Durable Object (one instance, named "team").
// Built-in admins are stored as fingerprints (this repository is public), so their addresses never appear in code.
import { DurableObject } from "cloudflare:workers";
import { emailHash, normEmail, ROLES } from "./team-core.js";

export { emailHash, normEmail, ROLES };

export const BUILT_IN = [
  { hash: "baec564e6783e14ad139a5c28b8977bbacfdd4b06a43f2fa34f55805765df78f", hint: "ad•••@photizofiregm.org" },
  { hash: "cd84e7d776b464442cbd453909d7a8b746878abffd1dc174adbc562adcee92e0", hint: "ph•••@gmail.com" },
  { hash: "d644f96bf298bd9bd96dfd93e9284b1ee3a33f65d7dcb64a3ad3914efc68ce48", hint: "sa•••@gmail.com" },
];

export class TeamDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS members (email TEXT PRIMARY KEY, role TEXT NOT NULL, added_by TEXT, added_at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS builtin_seen (hash TEXT PRIMARY KEY, email TEXT NOT NULL, last_seen INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, who TEXT, text TEXT)`);
  }

  // Extra permanent admins can be set in the dashboard as OWNER_EMAILS (comma-separated), never in this repo.
  extraOwners() {
    return String(this.env.OWNER_EMAILS || "").split(",").map(normEmail).filter(Boolean);
  }

  async builtInHash(email) {
    const h = await emailHash(email);
    return BUILT_IN.some((b) => b.hash === h) ? h : null;
  }

  async isLocked(email) {
    return Boolean((await this.builtInHash(email)) || this.extraOwners().includes(email));
  }

  /** Role for a signed-in email ("admin" | "operator"), or null when not on the team. Records built-in sign-ins. */
  async roleOf(rawEmail) {
    const email = normEmail(rawEmail);
    if (!email) return null;
    const h = await this.builtInHash(email);
    if (h) {
      this.sql.exec(`INSERT INTO builtin_seen (hash, email, last_seen) VALUES (?, ?, ?)
        ON CONFLICT(hash) DO UPDATE SET email = excluded.email, last_seen = excluded.last_seen`, h, email, Date.now());
      return "admin";
    }
    if (this.extraOwners().includes(email)) return "admin";
    const row = this.sql.exec(`SELECT role FROM members WHERE email = ?`, email).toArray()[0];
    return row ? row.role : null;
  }

  async list() {
    const seen = new Map(this.sql.exec(`SELECT hash, email FROM builtin_seen`).toArray().map((r) => [r.hash, r.email]));
    const builtIn = BUILT_IN.map((b) => ({ email: seen.get(b.hash) || b.hint, role: "admin", locked: true, masked: !seen.has(b.hash) }));
    const extra = this.extraOwners().map((email) => ({ email, role: "admin", locked: true, masked: false }));
    const members = this.sql.exec(`SELECT email, role, added_by, added_at FROM members ORDER BY email`).toArray()
      .map((r) => ({ email: r.email, role: r.role, locked: false, masked: false, addedBy: r.added_by, addedAt: r.added_at }));
    return [...builtIn, ...extra, ...members];
  }

  async add(rawEmail, role, by) {
    const email = normEmail(rawEmail);
    if (!email) return { ok: false, error: "That doesn't look like an email address." };
    if (!ROLES.includes(role)) return { ok: false, error: "Choose Admin or Operator." };
    if (await this.isLocked(email)) return { ok: false, error: "That person is already a permanent admin." };
    const existing = this.sql.exec(`SELECT role FROM members WHERE email = ?`, email).toArray()[0];
    this.sql.exec(`INSERT INTO members (email, role, added_by, added_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET role = excluded.role`, email, role, by, Date.now());
    this.note(by, existing ? `changed ${email} to ${role}` : `added ${email} as ${role}`);
    return { ok: true };
  }

  async remove(rawEmail, by) {
    const email = normEmail(rawEmail);
    if (!email) return { ok: false, error: "Unknown email." };
    if (await this.isLocked(email)) return { ok: false, error: "Permanent admins can't be removed here." };
    if (email === normEmail(by)) return { ok: false, error: "You can't remove yourself. Ask another admin." };
    const n = this.sql.exec(`DELETE FROM members WHERE email = ?`, email).rowsWritten;
    if (!n) return { ok: false, error: "That email isn't on the list." };
    this.note(by, `removed ${email}`);
    return { ok: true };
  }

  note(who, text) {
    this.sql.exec(`INSERT INTO log (at, who, text) VALUES (?, ?, ?)`, Date.now(), who, text);
    this.sql.exec(`DELETE FROM log WHERE id NOT IN (SELECT id FROM log ORDER BY id DESC LIMIT 200)`);
  }

  async recent(limit = 50) {
    return this.sql.exec(`SELECT at, who, text FROM log ORDER BY id DESC LIMIT ?`, Math.min(limit, 200)).toArray();
  }
}
