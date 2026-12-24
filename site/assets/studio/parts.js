// Which parts of a graphic can be moved and resized on their own (render.js marks them with data-part).
// Graphics not listed here move only as a whole. Camera frames are left out on purpose: OBS lines its cameras up
// with the frame's windows, so a frame must always move in one piece.
const P = (o) => Object.entries(o).map(([key, label]) => ({ key, label }));
const BY_KIND = {
  verse: P({ ref: "Reference", text: "Verse text" }),
  verseFull: P({ ref: "Reference", text: "Verse text", page: "Page number" }),
  sermon: P({ series: "Series", title: "Title", speaker: "Speaker" }),
  strap: P({ name: "Name", title: "Title" }),
  kitLower: P({ name: "Name", title: "Title" }),
  card: P({ kicker: "Kicker", heading: "Heading", body: "Details", meta: "When and where" }),
  countdown: P({ logo: "Logo", heading: "Heading", time: "Time" }),
  stageTimer: P({ label: "Label", time: "Time", bar: "Bar", foot: "Bottom line" }),
};
/** The movable parts of a template: [{ key, label }]. Empty: it moves only as a whole. */
export const partsOf = (template) => BY_KIND[template?.kind] || [];
