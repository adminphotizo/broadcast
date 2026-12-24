// The guide inside Control. Plain words for the whole media team; each part says who it is for.
// In `body`, a line starting "- " is a bullet and "1. " a numbered step. **Words** are bold. Keep it in step with
// docs/SETUP-SCREENS.md and docs/FREESHOW-LINK.md, which hold the setup details. tests/phase5.test.mjs checks the #numbers.

export const GUIDE_TAGS = { all: "Everything", operator: "Operators", setup: "Setting up", admin: "Admins", help: "Something is wrong" };

export const GUIDE = [
  { id: "before", title: "Before every service", tags: ["operator"], body: [
    "1. Open Control on the computer you will use. The top bar should say **Connected**.",
    "2. Look at **OBS**, **FreeShow** and **Stage**. With one Control open, each should say **2 connected**: the real screen, and Control's own preview. **1 connected** means the real screen is missing.",
    "3. Show a graphic on each screen, look at the real screen, then hide it.",
    "4. If you use FreeShow Scripture, show a verse in FreeShow and check it appears under **Scripture from FreeShow**.",
    "5. Play every YouTube video once. Some owners don't let their videos play on other sites.",
    "6. Press **Clear all screens** and set the speaker timer.",
    "After Control has been updated, refresh the browser source in OBS and FreeShow, and the stage screen's page. An open page keeps the old version.",
  ] },
  { id: "show", title: "Showing and hiding a graphic", tags: ["operator"], body: [
    "1. Pick a template on the left. It joins the rundown and opens in the editor.",
    "2. Fill in the words, and choose the screens under **Send to**.",
    "3. Press **Show**. Press **Hide** to take it off.",
    "- Your edits stay in the editor until you press **Save** or **Show**, so half-typed words never reach the stream.",
    "- Tick **Live typing** if you want the screens to change as you type.",
    "- To take one graphic off one screen, press **✕** next to it under that screen.",
    "- **Send to** acts at once, even when the graphic is on air.",
  ] },
  { id: "keys", title: "Keys", tags: ["operator"], body: [
    "- **Ctrl K** (**⌘ K** on a Mac): search items, actions and templates. **↑ ↓** choose, **Enter** opens, **Esc** closes.",
    "- **Space**: show what is in the editor. **Esc**: hide it.",
    "- **← →**: previous and next page. **1** to **9**: open a rundown item.",
    "- **/**: find a template. **?**: this guide.",
    "- On the ⠿ handle: **↑ ↓** move an item in the rundown.",
    "Keys wait while you type in a box, and while the search or this guide is open.",
  ] },
  { id: "rundown", title: "The rundown and Shown before", tags: ["operator"], body: [
    "- Drag the ⠿ handle to put items in order. **Esc** cancels a drag.",
    "- **Unsaved changes** marks an item you edited but have not saved.",
    "- **Shown before** keeps graphics that were on air while Control was open on that device. **Use again** opens one; **Show now** puts it straight on its screens.",
    "- Children's names and FreeShow Scripture are never kept there.",
  ] },
  { id: "words", title: "Lyrics and Scripture", tags: ["operator"], body: [
    "- Each page of lyrics has one or two lines. An empty line always starts a new page. Use **Prev** and **Next**.",
    "- With **Follow FreeShow** on, a verse shown in FreeShow's Bible drawer goes on the stream by itself, and comes off with it.",
    "- Use the King James Version unless the church holds a licence for another one.",
    "- The church's CCLI number is typed once, in any **Copyright Bar**, and used on every bar whose own box is empty.",
  ] },
  { id: "move", title: "Moving and resizing", tags: ["operator"], body: [
    "1. Open **Move and resize** under the preview and pick the screen.",
    "2. Drag the preview, or use the arrow keys (**Shift** for bigger steps). It saves when you let go.",
    "- Under **Move**, pick a part, such as the name, to move it on its own.",
    "- **In front on** changes which graphic covers which. **Usual order** undoes it. An emergency scroll is always in front.",
    "- A camera frame moves in one piece. If automatic placement is off, type the new **OBS position** numbers into OBS as well.",
  ] },
  { id: "timer", title: "The speaker timer", tags: ["operator"], body: [
    "- Set the minutes, or a time to **finish by**, then press **Set & start**. The Stage screen shows it by itself.",
    "- It turns gold at 5 minutes and orange at 2. After the grace period it turns red.",
    "- **+1 min** and **−1 min** work while it runs. **Clear** takes it off the Stage screen.",
  ] },
  { id: "video", title: "Stings, moving backgrounds and YouTube", tags: ["operator"], body: [
    "- **Intro Sting** (#1001) and **Transition Sting** (#1002) play once and come off by themselves.",
    "- **Motion Background** (#1301) covers the cameras on OBS, and FreeShow's own slides on FreeShow.",
    "- YouTube plays full screen (#1901) or in a corner (#1902). It is silent unless you tick **Sound on**.",
    "- Hide a YouTube video before it ends, or tick **Repeat**. Otherwise YouTube's own end screen shows.",
    "- Pressing **Show again**, or refreshing the screen, starts a video from the beginning.",
  ] },
  { id: "transition", title: "The OBS transition", tags: ["operator", "setup"], body: [
    "- **OBS transition**, under the OBS screen, picks what OBS plays when it changes scene. It doesn't change the scene.",
    "- The menu shows what OBS is using now. If someone changes it in OBS, Control follows and never changes it back.",
    "- It needs the link program 1.1.0 or later on the OBS computer. With an older one the menu is grey, and everything else works.",
    "- A scene in OBS with its own transition override keeps that one.",
  ] },
  { id: "emergency", title: "When something goes wrong", tags: ["help", "operator"], body: [
    "- Wrong thing on air: press **Clear all screens**.",
    "- **Reconnecting…**: the internet dropped. The screens keep their last picture, and Control reconnects by itself.",
    "- Nothing shows on one screen: check it says **2 connected** or more (Control's own preview is one of them), then **Settings › Switched on**, then **Send to**.",
    "- A real screen isn't counted: refresh its browser source, or paste its link in again.",
    "- A YouTube video shows an error: its owner doesn't allow it on other sites. Hide it and use another copy.",
    "- FreeShow Scripture doesn't appear: check the link program's window is open on the FreeShow computer.",
    "- The cameras don't fit the frame: check the names under **Camera placement** match your OBS sources.",
  ] },
  { id: "screens", title: "Connecting the screens", tags: ["setup"], body: [
    "1. In **Screen links**, press **Copy link** next to the screen.",
    "2. OBS: add a **Browser** source, 1920 × 1080, paste the link, and drag it to the top of the sources.",
    "3. FreeShow: add a website item that fills the slide, and paste the link.",
    "4. Stage screen: open the link in its browser and press **F11**.",
    "Anyone with a link can see that screen, so keep the links private. If one gets out, an admin presses **New link**.",
  ] },
  { id: "link", title: "The link program", tags: ["setup"], body: [
    "It runs on the FreeShow and OBS computer. It brings Scripture from FreeShow, and does the camera placement, the NDI switch and the OBS transition.",
    "1. An admin makes a link token in Control.",
    "2. Press **Download** under **Link program**, start the program, and paste the token when it asks.",
    "3. Leave its window open during the service. If it stops, FreeShow Scripture comes off within about 10 seconds.",
    "To update it: close it, download the new one and start it. It keeps its settings.",
  ] },
  { id: "admin", title: "For admins", tags: ["admin"], body: [
    "- **Who can sign in**: add people by their Google address. **Operators** run the desk; **Admins** can also change this list, the screen links and the link token.",
    "- **Saved copies** puts back an earlier rundown. Clear all screens first. Nothing goes on air, and you can undo it.",
    "- Only show a child's name with their parent's or guardian's consent. Never put a street address or postcode on air.",
  ] },
];

const plain = (s) => [s.title, ...s.body].join(" ").replaceAll("**", "").toLowerCase();
/** The parts for one kind of reader that have every word typed. */
export function findSections(tag, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return GUIDE.filter((s) => (tag === "all" || s.tags.includes(tag)) && words.every((w) => plain(s).includes(w)));
}

function bold(h, el, text) {
  text.split("**").forEach((x, i) => { if (x) el.append(i % 2 ? h("b", null, x) : x); });
  return el;
}
function sectionBody(h, s) {
  const out = [];
  for (const line of s.body) {
    const m = /^(- |\d+\. )(.*)$/.exec(line), tag = !m ? "p" : m[1] === "- " ? "ul" : "ol";
    if (!m) { out.push(bold(h, h("p"), line)); continue; }
    if (out.at(-1)?.localName !== tag) out.push(h(tag));
    out.at(-1).append(bold(h, h("li"), m[2]));
  }
  return out;
}

export function setupGuide(h) {
  const dlg = h("dialog", "guide"), title = h("h2", "card-title", "Guide"), box = h("div", "guide-body");
  title.id = "guide-title"; dlg.setAttribute("aria-labelledby", title.id);
  const close = h("button", "btn btn-ghost btn-small", "Close"); close.type = "button"; close.addEventListener("click", () => dlg.close());
  const head = h("div", "guide-head"); head.append(title, close);
  const find = h("input"); find.type = "search"; find.placeholder = "Search the guide"; find.setAttribute("aria-label", "Search the guide"); find.autocomplete = "off";
  const tags = h("div", "guide-tags"); tags.setAttribute("role", "group"); tags.setAttribute("aria-label", "Who it is for");
  let tag = "all";
  const draw = () => {
    for (const b of tags.children) b.setAttribute("aria-pressed", String(b.dataset.tag === tag));
    const found = findSections(tag, find.value), open = Boolean(find.value.trim());
    box.replaceChildren(...found.map((s, i) => {
      const d = h("details", "guide-part"), sum = h("summary", null, s.title);
      d.open = open || i === 0;
      d.append(sum, ...sectionBody(h, s));
      return d;
    }));
    if (!found.length) box.append(h("p", "pe-hint", "Nothing in the guide matches that."));
    box.scrollTop = 0;
  };
  for (const [k, label] of Object.entries(GUIDE_TAGS)) {
    const b = h("button", "chip", label); b.type = "button"; b.dataset.tag = k;
    b.addEventListener("click", () => { tag = k; draw(); });
    tags.append(b);
  }
  find.addEventListener("input", draw);
  find.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); dlg.close(); } });
  dlg.append(head, find, tags, box);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  return { open() { if (dlg.open) return; tag = "all"; find.value = ""; draw(); dlg.showModal(); close.focus(); } };
}
