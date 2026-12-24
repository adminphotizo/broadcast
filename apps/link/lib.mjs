// Pure helpers for the link program (no network, no files): unit-tested in tests/link.test.mjs.

/**
 * Reads FreeShow's `get_output` answer (FreeShow 1.6.7: the active output's `out`).
 * Returns { kind: "scripture", value: { ref, text, version } }, { kind: "none" } when no Bible verse is showing,
 * or { kind: "unknown" } when the answer isn't understood (the caller then takes Scripture off: fail safe).
 * Scripture slides are temporary slides (id "temp") whose customDynamicValues hold scripture_reference,
 * scripture_name and scripture_text (a list of [verse number, text] pairs, or a plain string on a reference slide).
 */
export function parseFreeShowOutput(out) {
  if (out === null || out === undefined || out === "") return { kind: "none" };
  if (typeof out !== "object" || Array.isArray(out)) return { kind: "unknown" };
  const slide = out.slide;
  if (!slide) return { kind: "none" };
  if (typeof slide !== "object") return { kind: "unknown" };
  const dv = slide.customDynamicValues;
  if (slide.id !== "temp" || !dv || typeof dv !== "object") return { kind: "none" };
  const raw = dv.scripture_text ?? dv.scripture1_text;
  if (raw === undefined) return { kind: "none" };
  let text;
  if (typeof raw === "string") text = raw;
  else if (Array.isArray(raw)) {
    if (!raw.every((p) => Array.isArray(p) && typeof p[1] === "string")) return { kind: "unknown" };
    text = raw.map((p) => p[1]).join(" ");
  } else return { kind: "unknown" };
  text = clean(text);
  const ref = clean(String(dv.scripture_reference ?? dv.scripture1_reference ?? ""));
  if (!text && !ref) return { kind: "none" };
  return { kind: "scripture", value: { ref: ref.slice(0, 80), text: text.slice(0, 4000), version: clean(String(dv.scripture_name ?? "")).slice(0, 60) } };
}
// FreeShow verse text can carry light markup (e.g. red letters); keep plain text only.
function clean(s) {
  return s.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim();
}

/** OBS WebSocket v5 authentication: base64(sha256(base64(sha256(password + salt)) + challenge)). */
export async function obsAuth(password, salt, challenge) {
  const sha = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const b64 = (u) => btoa(String.fromCharCode(...u));
  return b64(await sha(b64(await sha(password + salt)) + challenge));
}

/** A new Scripture value must be read twice in a row before it is sent (no flicker). */
export class Stabiliser {
  constructor() { this.candidate = undefined; this.sent = undefined; }
  /** Returns the value to send, or undefined when nothing should be sent. */
  push(value) {
    const k = JSON.stringify(value ?? null);
    if (k === this.sent) { this.candidate = k; return undefined; }
    if (k !== this.candidate) { this.candidate = k; return undefined; }
    this.sent = k;
    return value ?? null;
  }
  /** Fail safe: send null at once (no second read needed to take something off). */
  forceNull() {
    if (this.sent === "null") return undefined;
    this.sent = "null"; this.candidate = "null";
    return null;
  }
}

/** OBS bounds type for camera placement. */
export const boundsType = (fit) => (fit === "fit" ? "OBS_BOUNDS_SCALE_INNER" : "OBS_BOUNDS_SCALE_OUTER");

/** Which transition to set in OBS now, if any. What was already picked when the program started is old news, not a new pick. */
export class TransitionPicks {
  constructor() { this.last = null; }
  next(link) {
    if (!link) return "";
    const at = link.obsTransitionAt || 0, first = this.last === null;
    if (!first && at === this.last) return "";
    this.last = at;
    return first ? "" : link.obsTransition || "";
  }
}
