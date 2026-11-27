// Control page: who is signed in, and the media team list (admins can add and remove people).
const $ = (id) => document.getElementById(id);
const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });

async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(path, { credentials: "same-origin", ...opts, headers: { Accept: "application/json", ...(opts.headers || {}) } });
  } catch {
    // Access redirects expired sessions to Google, which fetch can't follow: reload to sign in again.
    throw new Error("Your sign-in has expired. Reload the page to sign in again.");
  }
  let body = {};
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok && !("ok" in body)) throw new Error(body.error || `Something went wrong (${res.status}).`);
  return body;
}

function say(text, kind = "") {
  const m = $("msg");
  m.textContent = text;
  m.className = `msg ${kind}`;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

let me = null;

function renderMembers(members, canManage) {
  const ul = $("members");
  ul.replaceChildren();
  ul.removeAttribute("aria-busy");
  for (const m of members) {
    const li = el("li", "member");
    const who = el("div", "member-who");
    const mail = el("span", "member-email", m.email);
    if (m.masked) mail.title = "Shown in full after this person first signs in";
    who.append(mail);
    const tags = el("div", "member-tags");
    tags.append(el("span", `role-pill ${m.role}`, m.role === "admin" ? "Admin" : "Operator"));
    if (m.locked) tags.append(el("span", "lock-pill", "Permanent"));
    if (me && m.email === me.email) tags.append(el("span", "you-pill", "You"));
    who.append(tags);
    if (m.addedBy) who.append(el("span", "member-meta", `Added by ${m.addedBy}${m.addedAt ? ` · ${fmt.format(m.addedAt)}` : ""}`));
    li.append(who);
    if (canManage && !m.locked && !(me && m.email === me.email)) {
      const b = el("button", "btn btn-danger btn-small", "Remove");
      b.type = "button";
      b.setAttribute("aria-label", `Remove ${m.email}`);
      b.addEventListener("click", () => removeMember(m.email, b));
      li.append(b);
    }
    ul.append(li);
  }
  if (!members.length) ul.append(el("li", "members-empty", "No one yet."));
}

function renderLog(entries) {
  const card = $("log-card");
  if (!entries.length) { card.hidden = true; return; }
  card.hidden = false;
  const ol = $("log");
  ol.replaceChildren(...entries.map((e) => {
    const li = el("li");
    li.append(el("time", "mono", fmt.format(e.at)), el("span", null, `${e.who} ${e.text}`));
    return li;
  }));
}

async function refresh() {
  const [team, log] = await Promise.all([api("/control/api/team"), api("/control/api/log")]);
  renderMembers(team.members, team.canManage);
  $("add-form").hidden = !team.canManage;
  $("readonly-hint").hidden = team.canManage;
  renderLog(log.entries || []);
}

async function removeMember(email, button) {
  if (!confirm(`Remove ${email} from the media team? They will lose access to Control straight away.`)) return;
  button.disabled = true;
  try {
    const r = await api(`/control/api/team/${encodeURIComponent(email)}`, { method: "DELETE" });
    if (!r.ok) throw new Error(r.error);
    say(`Removed ${email}.`, "ok");
    await refresh();
  } catch (e) {
    say(e.message, "bad");
    button.disabled = false;
  }
}

$("add-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const email = $("add-email").value.trim();
  const role = $("add-role").value;
  if (!email) { say("Type an email address first.", "bad"); $("add-email").focus(); return; }
  $("add-btn").disabled = true;
  try {
    const r = await api("/control/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, role }) });
    if (!r.ok) throw new Error(r.error);
    say(`${email.toLowerCase()} can now sign in as ${role === "admin" ? "an Admin" : "an Operator"}.`, "ok");
    $("add-email").value = "";
    await refresh();
  } catch (e) {
    say(e.message, "bad");
  } finally {
    $("add-btn").disabled = false;
  }
});

(async () => {
  try {
    me = await api("/control/api/me");
    $("who-email").textContent = me.email;
    const pill = $("who-role");
    pill.textContent = me.role === "admin" ? "Admin" : "Operator";
    pill.classList.add(me.role);
    pill.hidden = false;
    await refresh();
  } catch (e) {
    say(e.message, "bad");
    $("members").replaceChildren(el("li", "members-empty", "Couldn't load the team."));
  }
})();
