// YouTube links. Only the 11-character video id and a start time are ever taken from what is typed, so a pasted link
// can never point a screen at anything but YouTube's privacy-enhanced player. No DOM, so it can be unit tested.
const ID = /^[\w-]{11}$/;
const PLAYER = "https://www.youtube-nocookie.com/embed/";

function parse(link) {
  const raw = String(link ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch { return null; }
}

/** The video id in a watch, youtu.be, Shorts, Live or embed link, or a bare id. "" when it isn't one. */
export function youtubeId(link) {
  const raw = String(link ?? "").trim();
  if (ID.test(raw)) return raw;
  const u = parse(raw);
  if (!u) return "";
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const [first, second] = u.pathname.split("/").filter(Boolean);
  let id = "";
  if (host === "youtu.be") id = first;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    id = first === "watch" ? u.searchParams.get("v") : ["shorts", "live", "embed"].includes(first) ? second : "";
  }
  return ID.test(id || "") ? id : "";
}

/** Seconds to start at: what was typed ("90", "1:30", "1:02:03"), else the link's own time (t=90, t=1m30s), else 0. */
export function youtubeStart(typed, link) {
  const s = String(typed ?? "").trim();
  if (/^\d{1,5}(:\d{1,2}){0,2}$/.test(s)) return s.split(":").reduce((total, n) => total * 60 + Number(n), 0);
  const q = parse(link)?.searchParams;
  const m = /^(?:(\d{1,2})h)?(?:(\d{1,4})m)?(?:(\d{1,5})s?)?$/.exec(q?.get("t") || q?.get("start") || "");
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

/** The player's address, or "" when there is no valid link. quiet: always muted (every preview). */
export function youtubeSrc(d, quiet = false) {
  const id = youtubeId(d?.url);
  if (!id) return "";
  const q = new URLSearchParams({ autoplay: "1", mute: d.sound === true && !quiet ? "0" : "1", controls: "0", disablekb: "1", fs: "0", rel: "0", iv_load_policy: "3", playsinline: "1" });
  const start = youtubeStart(d.start, d.url);
  if (start) q.set("start", String(start));
  if (d.loop) { q.set("loop", "1"); q.set("playlist", id); } // YouTube only repeats a playlist, so it gets a playlist of one
  return `${PLAYER}${id}?${q}`;
}
