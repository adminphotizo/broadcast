// Ctrl/⌘ K search for the desk: rundown items, actions and templates in one box. Nothing here changes what is on air by
// itself: each command is a function desk.js supplies.

/**
 * The commands that match every word typed, best first: a name that starts with the words, then a name that has them,
 * then a match in the hint or keywords. Otherwise the order given.
 */
export function findCommands(cmds, q, max = 40) {
  const text = q.toLowerCase().trim(), words = text.split(/\s+/).filter(Boolean);
  const score = (c) => {
    const name = c.label.toLowerCase(), all = `${name} ${c.hint || ""} ${c.keywords || ""}`.toLowerCase();
    if (!words.every((w) => all.includes(w))) return 0;
    if (!text) return 1;
    return name.startsWith(text) ? 4 : words.every((w) => name.split(/[^\p{L}\p{N}#]+/u).some((x) => x.startsWith(w))) ? 3 : words.every((w) => name.includes(w)) ? 2 : 1;
  };
  return cmds.map((c, i) => ({ c, i, s: score(c) })).filter((x) => x.s).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, max).map((x) => x.c);
}

/** The search box. `commands()` gives the list each time it opens. Returns { open }. */
export function setupPalette(h, commands) {
  const dlg = h("dialog", "pal"), input = h("input"), list = h("ul", "pal-list"), count = h("p", "sr-only");
  dlg.setAttribute("aria-label", "Search");
  input.type = "search"; input.id = "pal-in"; input.autocomplete = "off"; input.placeholder = "Search items, actions and templates…";
  for (const [k, v] of Object.entries({ "aria-label": "Search items, actions and templates", role: "combobox", "aria-expanded": "true", "aria-controls": "pal-list", "aria-autocomplete": "list" })) input.setAttribute(k, v);
  list.id = "pal-list"; list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "Results");
  count.setAttribute("role", "status");
  const close = h("button", "btn btn-ghost btn-small", "Close"); close.type = "button"; close.addEventListener("click", () => dlg.close());
  const top = h("div", "pal-top"); top.append(input, close);
  dlg.append(top, list, count);
  document.body.append(dlg);

  let cmds = [], found = [], at = 0;
  const mark = () => {
    [...list.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === at)));
    const li = found.length ? list.children[at] : null;
    if (li) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
  };
  const run = (c) => {
    if (!c) return;
    dlg.close();
    document.activeElement?.blur(); // so a held Enter can't press the button that had the focus before
    c.run();
  };
  const draw = () => {
    found = findCommands(cmds, input.value); at = 0;
    list.replaceChildren(...found.map((c, i) => {
      const li = h("li", "pal-item"); li.id = `pal-${i}`; li.setAttribute("role", "option");
      li.append(h("span", "pal-kind", c.kind), h("b", null, c.label), h("small", null, c.hint || ""));
      li.addEventListener("click", () => run(c));
      return li;
    }));
    if (!found.length) { const li = h("li", "pal-none", "Nothing found."); li.setAttribute("role", "presentation"); list.append(li); }
    count.textContent = found.length ? `${found.length} result${found.length === 1 ? "" : "s"}` : "Nothing found";
    mark();
  };
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const go = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 8, PageUp: at - 8 }[e.key];
    if (go !== undefined) { e.preventDefault(); at = Math.max(0, Math.min(found.length - 1, go)); mark(); }
    else if (e.key === "Enter") { e.preventDefault(); if (!e.repeat) run(found[at]); }
    else if (e.key === "Escape") { e.preventDefault(); dlg.close(); } // a search box would only empty itself
  });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); }); // outside the box
  return { open() { if (dlg.open) return; cmds = commands(); input.value = ""; dlg.showModal(); draw(); input.focus(); } };
}
