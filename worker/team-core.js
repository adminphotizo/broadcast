// Shared helpers with no Worker-only imports, so Node tests can load them.
export const ROLES = ["admin", "operator"];

export function normEmail(s) {
  const e = String(s ?? "").trim().toLowerCase();
  if (e.length < 6 || e.length > 254) return null;
  return /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) ? e : null;
}

export async function emailHash(email) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`photizo-broadcast:${email}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
