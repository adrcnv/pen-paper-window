import type { ChartPlace, Scene } from "../core/protocol.ts";
import { h } from "./dom.ts";

// A place drawn as an old chart draws a town: no distances and no streets as
// they lie, only what stands on what. A town's places all stand on one street,
// since from any of them one goes to any other, tall in the middle as a town
// looks from the road; its houses, which go on without end, stand as one; what
// lies inside hangs below the ground; a place to explore is the tree of its
// rooms; a road is the line between its two towns. Small in the scene, without
// a word on it, names on hovering; clicked, the same drawing large with every
// name, and the roads out.

const SVG = "http://www.w3.org/2000/svg";
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number | undefined> = {}, ...kids: (Node | string | null)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const k of kids) if (k != null) el.append(k);
  return el;
}

// The buildings, each in a box 16 wide and 24 high standing on y = 24, the
// holes cut by the even-odd rule. `top`: where it ends above the ground.
const BUILDINGS: Record<string, { d: string; top: number }> = {
  temple: { top: 0, d: "M2 24V14.5L6.8 10.6V4.2H6V3h1V1.6h2V3h1v1.2h-.8v6.4L14 14.5V24ZM6.3 24h3.4v-4.3a1.7 1.7 0 0 0-3.4 0ZM7.2 13.5h1.6v2H7.2Z" },
  keep: { top: 1, d: "M3 24V7H1.6V1H4.2v2.4h1.7V1h4.2v2.4h1.7V1h2.6v6H13v17ZM5.8 24h4.4v-3.6a2.2 2.2 0 0 0-4.4 0ZM7.2 9h1.6v4.4H7.2Z" },
  hall: { top: 6, d: "M.5 24V13.4L8 6l7.5 7.4V24ZM2.6 24h1.7v-8.6H2.6ZM7.15 24h1.7v-8.6h-1.7ZM11.7 24h1.7v-8.6h-1.7Z" },
  mine: { top: 5, d: "M2 24 6.6 9.6a2.2 2.2 0 1 1 2.8 0L14 24h-2l-1.2-4H5.2L4 24ZM5.8 18h4.4L8.8 13.2h-1.6Z" },
  barn: { top: 9, d: "M1.5 24V14l3-5h7l3 5v10ZM5.3 24h5.4v-7H5.3ZM7 11h2v2.2H7Z" },
  harbour: { top: 3, d: "M6.8 21V3h1.7l5.2 5.4-1.1 1.1-4.1-4.2V21Zm5.4-11h1v5.5h-1ZM.8 21H15.2v1.5h-1.6V24h-1.6v-1.5H4V24H2.4v-1.5H.8Z" },
  deck: { top: 4, d: "M1 19h14l-2.4 5H3.4ZM7.4 4h1.2v14H7.4ZM9.2 5.4l4.4 11.2H9.2ZM6.8 8.4v8.2H3.2Z" },
  ruin: { top: 8, d: "M1.5 24V11.5l2 1.8 1.2-5.1 2.4 3.2 1.3-1.6V24H6.2v-4.4a1.6 1.6 0 0 0-3.2 0V24ZM10.6 24v-7.4l1.8-1.2 2.1 2.2V24Z" },
  forge: { top: 3, d: "M1 24V15.4l6-3.4 3 1.7V7.5h3.2v8.1l.8.5V24ZM4.4 24h5.2v-4.6H4.4ZM11.6 3a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2Z" },
  tavern: { top: 9, d: "M1 24V14.2L6 9l5 5.2V24ZM4.6 24h2.8v-4.6H4.6ZM11 13.4h4.2v1h-.9v1.2h1.1v3.6h-3.5v-3.6h1.1v-1.2H11Z" },
  workshop: { top: 12, d: "M1 24V12.6l4.6 3v-3l4.6 3v-3l4.8 3V24ZM3.4 24h3.2v-4.4H3.4ZM9.4 18h3.6v2.6H9.4Z" },
  shop: { top: 10, d: "M1 14.6 3 10h10l2 4.6v1.6H1ZM2.4 17h1.5v7H2.4ZM12.1 17h1.5v7h-1.5ZM4.6 20h6.8v1.5H4.6Z" },
  cell: { top: 11, d: "M2 24V11h12v13ZM4.6 14v5h1.1v-5ZM7.45 14v5h1.1v-5ZM10.3 14v5h1.1v-5Z" },
  town: { top: 10, d: "M1.6 14.6 8 10l6.4 4.6ZM3.2 15.4h1.3v5H3.2ZM11.5 15.4h1.3v5h-1.3ZM2.2 20.6h11.6V24H2.2Z" },
  crypt: { top: 14, d: "M2 24v-6h1.2v-2.4L8 14l4.8 1.6V18H14v6ZM6 24h4v-3.6a2 2 0 0 0-4 0Z" },
  cave: { top: 11, d: "M.5 24C1 16.5 4.6 11 8 11s7 5.5 7.5 13ZM5 24h6v-3.2a3 3 0 0 0-6 0Z" },
  cottage: { top: 12, d: "M3 24v-7.6L8 12l5 4.4V24ZM6.9 24h2.2v-4H6.9Z" },
  land: { top: 6, d: "M8 6a5.2 5.2 0 0 1 .9 10.3V24H7.1v-7.7A5.2 5.2 0 0 1 8 6Z" },
  houses: { top: 13, d: "M.6 24v-5.6l2.2-2.2L5 18.4V24ZM5.6 24v-8L8 13l2.4 3v8ZM11 24v-5.6l2.2-2.2 2.2 2.2V24ZM7.2 24h1.6v-3.4H7.2Z" },
  place: { top: 9, d: "M7.2 24V14.6H3.4V9.4h8.8l2.4 2.6-2.4 2.6H8.8V24Z" },
  settlement: { top: 8, d: "M.8 24v-6.4L4 14.8l3.2 2.8V24ZM8 24V12.4l3.6-4.4 3.6 4.4V24ZM10.6 24h2v-3.6h-2Z" },
};

// Which stand tall in the middle of a town, which low at its edges.
const STATURE: Record<string, number> = { temple: 9, keep: 9, hall: 8, mine: 7, barn: 6, harbour: 6, deck: 6, ruin: 5, forge: 5, tavern: 5, workshop: 4, shop: 4, cell: 4, town: 3, crypt: 2, cave: 2, cottage: 1, land: 0 };
const stature = (p: ChartPlace) => STATURE[p.kind ?? "place"] ?? 1;

// What is drawn as one stop: a place, or all of a town's houses, listed.
type Stopping = ChartPlace & { list?: string[] };
const LISTED = 30; // of the houses, on hovering

// A town's houses as one stop, but for the one the player is in, which stands
// by itself for what hangs from it. A lone house is only a house.
function housed(places: ChartPlace[]): Stopping[] {
  const houses = places.filter((p) => p.kind === "cottage" && !p.way);
  if (houses.length < 2) return places;
  return [...places.filter((p) => !houses.includes(p)), { name: `${houses.length} houses`, kind: "houses", list: houses.map((p) => p.name).sort() }];
}

function mound(places: Stopping[]): Stopping[] {
  const out: Stopping[] = [];
  [...places].sort((a, b) => stature(b) - stature(a)).forEach((p, i) => (i % 2 ? out.push(p) : out.unshift(p)));
  return out;
}

const building = (p: ChartPlace) => BUILDINGS[p.kind ?? "place"] ?? BUILDINGS.place;

// Who stands on the street: a town's places, or a lone place itself.
const lining = (root: ChartPlace) => (root.size ? mound(housed(root.under ?? [])) : [root]);

// A name as a chart gives it: no article, a capital.
function short(name: string): string {
  const bare = name.replace(/^(the|an?) /i, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

let ruler: CanvasRenderingContext2D | null = null;
function textWidth(text: string, px: number): number {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = `${px}px Alegreya, Georgia, serif`;
  return ruler.measureText(text).width;
}

// ── laying it out ──────────────────────────────────────────────────────

interface Stop {
  place: Stopping;
  x: number;
  y: number; // where it stands
  form: "building" | "room" | "dot"; // a dot: the street itself, a place one stands on
  from?: Stop;
  ground?: boolean;
}

interface Scale {
  width: number;
  pad: number;
  size: number; // of a building, against its box
  pitch: [number, number]; // the least and most between buildings
  unit: number; // a room's width, hanging
  drop: number; // and its depth
  names: boolean;
}

interface Laid {
  stops: Stop[];
  streets: { y: number; x1: number; x2: number }[];
  bottom: number;
}

const RISE = 38; // the angle a building's name rises at
const FALL = 28; // and a room's falls
const NAME = 15;
const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);

function lay(root: ChartPlace, road: Scene["road"], o: Scale): Laid {
  const stops: Stop[] = [];
  const streets: Laid["streets"] = [];
  const centre = o.width / 2;
  // On a road, nobody stands on it: the two towns at its ends, the road between them.
  const standing = road ? [] : lining(root);
  const most = o.names ? Math.max(1, Math.floor((o.width - 2 * o.pad) / o.pitch[0])) : Number.POSITIVE_INFINITY;
  const rows: Stopping[][] = [];
  for (let i = 0; i < standing.length; i += most === Number.POSITIVE_INFINITY ? standing.length : most) rows.push(standing.slice(i, i + most));
  if (!rows.length) rows.push([]);
  let y = 0;
  rows.forEach((row, r) => {
    const headroom = 24 * o.size + (!o.names ? 0 : root.size ? Math.max(0, ...row.map((p) => textWidth(short(p.name), NAME) * sin(RISE))) + 8 : road ? 22 : 0);
    const ground = y + headroom + 4;
    const pitch = Math.min(o.pitch[1], (o.width - 2 * o.pad) / Math.max(row.length, 1));
    const left = centre - ((row.length - 1) * pitch) / 2;
    const span = Math.max(((row.length - 1) * pitch) / 2 + 16 * o.size, o.width * 0.32);
    streets.push({ y: ground, x1: Math.max(o.pad / 2, centre - span), x2: Math.min(o.width - o.pad / 2, centre + span) });
    const here = row.map((place, i): Stop => ({ place, x: left + i * pitch, y: ground, form: "building", ground: true }));
    stops.push(...here);
    let deepest = ground;
    for (const s of here) if (s.place.under?.length && (s.place.way || !root.size)) deepest = Math.max(deepest, hang(s, stops, o));
    // The street itself, a place to stand on, in the middle of the first.
    if (r === 0 && (road || root.size)) {
      const street: Stop = { place: root, x: centre, y: ground, form: "dot", ground: true };
      stops.push(street);
      if (road) {
        for (const [i, end] of road.between.slice(0, 2).entries()) {
          const x = i ? o.width - o.pad - 8 * o.size : o.pad + 8 * o.size;
          stops.push({ place: { name: end, kind: "settlement" }, x, y: ground, form: "building", ground: true });
        }
        streets[0] = { y: ground, x1: o.pad + 8 * o.size, x2: o.width - o.pad - 8 * o.size };
        if (root.under?.length) deepest = Math.max(deepest, hang(street, stops, o));
      }
    }
    y = deepest + (o.names ? 22 : 0);
  });
  return { stops, streets, bottom: y };
}

// What lies inside a stop, below it: each room over the rooms beyond it.
function hang(top: Stop, stops: Stop[], o: Scale): number {
  const leaves = (p: ChartPlace): number => Math.max(1, (p.under ?? []).reduce((n, k) => n + leaves(k), 0));
  const depth = (p: ChartPlace): number => 1 + Math.max(0, ...(p.under ?? []).map(depth));
  const room = o.width - 2 * o.pad;
  const unit = Math.min(o.unit, room / leaves(top.place));
  const drop = o.names ? o.drop : Math.min(o.drop, 92 / depth(top.place));
  let deepest = top.y;
  const go = (from: Stop, left: number, level: number) => {
    let at = left;
    for (const place of from.place.under ?? []) {
      const w = leaves(place) * unit;
      const stop: Stop = { place, x: at + w / 2, y: top.y + level * drop, form: "room", from };
      stops.push(stop);
      deepest = Math.max(deepest, stop.y + (o.names ? textWidth(short(place.name), NAME) * sin(FALL) + 8 : 0));
      go(stop, at, level + 1);
      at += w;
    }
  };
  const total = leaves(top.place) * unit;
  go(top, Math.max(o.pad, Math.min(top.x - total / 2, o.width - o.pad - total)), 1);
  return deepest;
}

// ── drawing it ─────────────────────────────────────────────────────────

function drawn(root: ChartPlace, road: Scene["road"], o: Scale, far: boolean): { el: SVGSVGElement; stops: Stop[] } {
  const { stops, streets, bottom } = lay(root, road, o);
  const lines = svg("g");
  for (const st of streets) {
    lines.append(svg("line", { class: "chart-street", x1: st.x1, x2: st.x2, y1: st.y, y2: st.y }));
    // The roads that leave the town at its ends.
    if (far && !road) for (const [a, b] of [[st.x1, Math.max(0, st.x1 - 26)], [st.x2, Math.min(o.width, st.x2 + 26)]]) lines.append(svg("line", { class: "chart-street far", x1: a, x2: b, y1: st.y, y2: st.y }));
  }
  const links = svg("g");
  const marks = svg("g");
  const names = svg("g");
  const order = stops.map((s, i) => ({ s, i })).sort((a, b) => Number(!!a.s.place.here) - Number(!!b.s.place.here) || (a.s.form === "building" && b.s.form === "building" ? stature(b.s.place) - stature(a.s.place) : 0));
  for (const { s, i } of order) {
    const p = s.place;
    if (s.from) {
      const g = (s.y - s.from.y) * 0.3;
      links.append(svg("path", { class: `chart-link${p.way ? " way" : ""}${p.one_way ? " one-way" : ""}`, d: `M${s.from.x} ${s.from.y}v${g}L${s.x} ${s.y - g}V${s.y}` }));
    }
    const mark = svg("g", { class: `chart-stop${p.here ? " here" : ""}${p.way ? " way" : ""}`, "data-i": i });
    if (s.form === "building") {
      mark.append(svg("path", { class: `chart-b t${i % 3}`, d: building(p).d, transform: `translate(${s.x - 8 * o.size} ${s.y - 24 * o.size}) scale(${o.size})`, "fill-rule": "evenodd" }));
    } else if (s.form === "room") {
      const r = o.names ? 4.5 : 2.6;
      if (p.exit) mark.append(svg("path", { class: "chart-room open", d: `M${s.x} ${s.y - r * 1.3}l${r} ${r * 1.3}l${-r} ${r * 1.3}l${-r} ${-r * 1.3}z` }));
      else mark.append(svg("rect", { class: `chart-room${p.unseen ? " open" : ""}`, x: s.x - r, y: s.y - r, width: r * 2, height: r * 2, rx: r * 0.3 }));
    } else if (p.here || road) {
      mark.append(svg("circle", { class: "chart-room", cx: s.x, cy: s.y, r: o.names ? 5 : 3 }));
    }
    if (p.here) mark.append(svg("circle", { class: "chart-you", cx: s.x, cy: s.y, r: o.names ? 8 : 5 }));
    marks.append(mark);
    if (!o.names || s.form === "dot") continue;
    const label = short(p.name);
    if (s.form === "building") {
      if (road) {
        names.append(svg("text", { class: "chart-name", x: s.x, y: s.y - 24 * o.size - 6, "text-anchor": "middle" }, p.name));
        continue;
      }
      if (!root.size) continue; // a lone place: the chart's title names it
      // All from one height, so the names lie parallel; a fine line down to a low roof.
      const x = s.x, y = s.y - 24 * o.size - 5, roof = s.y - (24 - building(p).top) * o.size;
      if (roof - y > 8) names.append(svg("line", { class: "chart-leader", x1: x, x2: x, y1: y + 2, y2: roof - 2 }));
      names.append(svg("text", { class: `chart-name${p.here ? " here" : ""}`, x, y, transform: `rotate(${-RISE} ${x} ${y})` }, label));
    } else {
      const x = s.x + 8, y = s.y + 4;
      names.append(svg("text", { class: `chart-name small${p.here ? " here" : ""}`, x, y, transform: `rotate(${FALL} ${x} ${y})` }, label));
    }
  }
  // Where the names ran to: the drawing is framed to them.
  let top = 0, right = o.width;
  if (o.names) for (const s of stops) {
    const len = textWidth(short(s.place.name), NAME);
    if (s.form === "building") {
      if (!root.size) continue;
      right = Math.max(right, s.x + len * Math.cos((RISE * Math.PI) / 180) + 6);
      top = Math.min(top, s.y - 24 * o.size - len * sin(RISE) - 10);
    } else if (s.form === "room") right = Math.max(right, s.x + 8 + len * Math.cos((FALL * Math.PI) / 180) + 6);
  }
  const height = bottom + (o.names ? 12 : 6);
  const el = svg("svg", { class: "chart-drawing", viewBox: `0 ${top} ${right} ${height - top}`, role: "img", "aria-label": `${root.name}: ${stops.length} places` }, lines, links, marks, names);
  if (o.names) { el.style.width = `${right}px`; el.style.maxWidth = "100%"; }
  return { el, stops };
}

// The name of what the pointer is over, who keeps it, how the way goes.
function hovering(view: HTMLElement, el: SVGSVGElement, stops: Stop[]): void {
  const card = h("div", { class: "atlas-card chart-card" });
  card.hidden = true;
  view.append(card);
  let on: Element | null = null;
  const leave = () => {
    on?.classList.remove("on");
    on = null;
    card.hidden = true;
  };
  view.addEventListener("pointermove", (e) => {
    const box = el.viewBox.baseVal;
    const r = el.getBoundingClientRect();
    const k = box.width / r.width;
    const x = box.x + (e.clientX - r.left) * k, y = box.y + (e.clientY - r.top) * k;
    const ground = stops.find((s) => s.ground)?.y ?? 0;
    // Above the ground the buildings go by x alone, they stand so close.
    const near = stops
      .filter((s) => (s.form !== "dot" || s.place.here))
      .map((s, i) => ({ s, i: stops.indexOf(s), d: (s.x - x) ** 2 + (s.ground && y <= ground + 4 ? 0 : (s.y - y) ** 2) + i * 1e-6 }))
      .sort((p, q) => p.d - q.d)[0];
    if (!near || near.d > (22 * k + 10) ** 2) return leave();
    on?.classList.remove("on");
    on = el.querySelector(`[data-i="${near.i}"]`);
    on?.classList.add("on");
    const p = near.s.place;
    card.replaceChildren(...[
      h("div", { class: "name" }, p.name),
      ...(p.list ? [h("div", { class: `chart-list${p.list.length > 10 ? " long" : ""}` }, ...p.list.slice(0, LISTED).map((n) => h("div", null, n)),
        p.list.length > LISTED ? h("div", { class: "muted" }, `and ${p.list.length - LISTED} more`) : null)] : []),
      ...(p.kept_by ? [h("div", { class: "muted" }, `kept by ${p.kept_by}`)] : []),
      ...(p.how ? [h("div", { class: "muted" }, p.how)] : []),
      ...(p.unseen ? [h("div", { class: "muted" }, "not yet gone into")] : []),
      ...(p.here ? [h("div", { class: "here" }, "you are here")] : []),
    ]);
    card.hidden = false;
    const v = view.getBoundingClientRect();
    card.style.left = `${Math.max(0, Math.min(e.clientX - v.left - card.offsetWidth / 2, v.width - card.offsetWidth))}px`;
    card.style.top = `${Math.min(e.clientY - v.top + 16, window.innerHeight - v.top - card.offsetHeight - 8)}px`; // on the screen, however long the list
  });
  view.addEventListener("pointerleave", leave);
}

const small = (root: ChartPlace): Scale => ({ width: 300, pad: 12, size: lining(root).length <= 14 ? 1.15 : 1, pitch: [0, 21], unit: 14, drop: 13, names: false });

// Is there anything to draw beyond the one place the player stands on?
const hasDrawing = (s: Scene) => !!s.chart && (!!s.road || !!s.chart.under?.length);

// The chart as the scene shows it: a little drawing that opens the large one,
// or a word for the roads out where one place is all there is to draw.
export function chartView(s: Scene, open: () => void): HTMLElement | null {
  if (!s.chart) return null;
  if (!hasDrawing(s)) {
    if (!s.beyond.length) return null;
    const out = h("button", { type: "button", class: "chart-word" }, "the roads out ⤢");
    out.addEventListener("click", open);
    return out;
  }
  const { el, stops } = drawn(s.chart, s.road, small(s.chart), s.beyond.length > 0);
  const view = h("div", { class: "chart", role: "button", tabindex: "0", "aria-label": "Open the chart of this place" }, el, h("span", { class: "chart-more", "aria-hidden": "true" }, "⤢"));
  view.addEventListener("click", open);
  view.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  hovering(view, el, stops);
  return view;
}

// The chart large, every name on it, and the roads out.
export function chartPlate(s: Scene): HTMLElement {
  const root = s.chart!;
  const width = Math.max(420, Math.min(window.innerWidth * 0.92 - 110, 1120));
  const out = h("div", { class: "chart-plate" }, h("h2", null, root.name), root.size ? h("div", { class: "sub" }, root.size) : null);
  if (hasDrawing(s)) {
    const { el, stops } = drawn(root, s.road, { width, pad: 16, size: 1.9, pitch: [32, 66], unit: 62, drop: 58, names: true }, s.beyond.length > 0);
    const view = h("div", { class: "chart-large" }, el);
    hovering(view, el, stops);
    out.append(view);
  }
  if (s.beyond.length) out.append(h("h3", null, "the roads out"), roadsOut(s.beyond));
  return out;
}

// ── the roads out ──────────────────────────────────────────────────────

const WAY: Record<string, [number, number]> = { // which way it leaves, x and y
  north: [0, -1], "north-east": [0.71, -0.71], "north-west": [-0.71, -0.71], east: [1, 0], west: [-1, 0],
  "south-east": [0.71, 0.71], "south-west": [-0.71, 0.71], south: [0, 1],
};
const REACH = 18; // how far each line goes the way it leaves
const SPREAD = 172; // from here to where the names begin

// The towns near as a stop's spider map draws them: each line leaves here by
// the way its town lies, runs level, turns at the angle of a line map, and
// comes level again to the name. North of here above the middle and south of
// it below, on each side, so that lines part in order and none crosses another.
function roadsOut(beyond: Scene["beyond"]): SVGSVGElement {
  type Out = Scene["beyond"][number];
  const dirOf = (o: Out): [number, number] => WAY[o.towards ?? ""] ?? [1, 0];
  const wayLines = (o: Out) => o.way.split(/;\s*/);
  const tall = (o: Out) => 30 + wayLines(o).length * 13;
  const sum = (list: Out[]) => list.reduce((n, o) => n + tall(o), 0);
  // Which side: east to the right, west to the left, due north or south to the emptier.
  const sides: [Out[], Out[]] = [[], []];
  const flat = (o: Out) => dirOf(o)[0] === 0;
  for (const o of beyond.filter((x) => !flat(x))) sides[dirOf(o)[0] < 0 ? 0 : 1].push(o);
  for (const o of beyond.filter(flat)) sides[sides[0].length <= sides[1].length ? 0 : 1].push(o);
  const layers = sides.map((side) => {
    const up = side.filter((o) => dirOf(o)[1] < 0).sort((a, b) => dirOf(a)[1] - dirOf(b)[1]);
    const level = side.filter((o) => dirOf(o)[1] === 0);
    const down = side.filter((o) => dirOf(o)[1] > 0).sort((a, b) => dirOf(a)[1] - dirOf(b)[1]);
    return { up, level, down };
  });
  const above = Math.max(...layers.map((l) => sum(l.up) + sum(l.level) / 2), 30);
  const below = Math.max(...layers.map((l) => sum(l.down) + sum(l.level) / 2), 30);
  const mid = above;
  // The widest name on each side says how far the drawing runs.
  const reach = (side: Out[]) => Math.max(0, ...side.flatMap((o) => [textWidth(o.name, 16), ...wayLines(o).map((w) => textWidth(w, 11.5) * 1.08)]));
  const leftWide = reach(sides[0]), rightWide = reach(sides[1]);
  const centre = Math.max(SPREAD, leftWide + SPREAD + 12);
  const width = centre + Math.max(SPREAD, rightWide + SPREAD + 12);
  const lines = svg("g"), words = svg("g");
  layers.forEach((l, s) => {
    const dir = s ? 1 : -1;
    const edge = centre + dir * SPREAD;
    let y = mid - sum(l.up) - sum(l.level) / 2;
    for (const o of [...l.up, ...l.level, ...l.down]) {
      const line = y + 13;
      const [wx, wy] = dirOf(o);
      const sx = centre + wx * REACH, sy = mid + wy * REACH;
      const fall = Math.abs(line - sy);
      const run = Math.min(fall, Math.abs(edge - sx) - 10); // at the line map's angle, where there is room
      const at = edge - dir * (run + 10);
      lines.append(svg("path", { class: "chart-road", d: `M${centre} ${mid}L${sx} ${sy}H${at}L${at + dir * run} ${line}H${edge}` }));
      const anchor = s ? "start" : "end", tx = edge + dir * 8;
      const [first, ...rest] = wayLines(o);
      words.append(svg("text", { class: "chart-name road", x: tx, y: line + 4, "text-anchor": anchor }, o.name),
        svg("text", { class: "chart-way", x: tx, y: line + 19, "text-anchor": anchor }, first),
        ...rest.map((more, n) => svg("text", { class: "chart-way", x: tx, y: line + 32 + n * 13, "text-anchor": anchor }, more)));
      y += tall(o);
    }
  });
  const seal = svg("g", {}, svg("circle", { class: "chart-seal", cx: centre, cy: mid, r: 6 }), svg("text", { class: "chart-north", x: centre, y: Math.max(10, mid - 36), "text-anchor": "middle" }, "N"));
  const el = svg("svg", { class: "chart-drawing chart-roads", viewBox: `0 0 ${width} ${above + below + 6}`, role: "img", "aria-label": `The roads out: ${beyond.map((o) => o.name).join(", ")}` }, lines, seal, words);
  el.style.width = `${width}px`;
  el.style.maxWidth = "100%";
  return el;
}
