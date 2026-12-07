import { h } from "./dom.ts";
import { signed } from "./mods.ts";

// What a working does in play, laid out to be read at a glance: its kind
// and numbers as chips, what it does on a line of its own, then what it asks
// and what comes of it going wrong, each under its own label. One look
// wherever a working shows: the sheet, the level-up card, creation. The
// server's words are kept; only their layout is the window's.

export interface Working {
  kind?: string;
  dice?: string;
  now?: string; // its dice at the character's level, grown
  per_level?: string;
  every?: number;
  range?: string;
  area?: string;
  runs_on?: string;
  met_with?: string;
  armour_no_help?: boolean;
  status?: string;
  does?: string;
  price?: string[];
  lands?: number;
  adds?: number;
}

export const RANGE: Record<string, string> = { self: "on oneself", close: "within reach", near: "nearby", far: "at a distance" };
const AREA: Record<string, string> = { blast_small: "small burst", blast_large: "wide burst", line_short: "line", cone: "cone" };
const SCORE: Record<string, string> = { strength: "Strength", dexterity: "Dexterity", constitution: "Constitution", intelligence: "Intelligence", wisdom: "Wisdom", charisma: "Charisma" };

export const abbr = (score: string): string => score.slice(0, 3).toUpperCase();

// Its dice at their level, with what its score adds to the harm.
export function harm(w: Working): string | undefined {
  const dice = w.now ?? w.dice;
  return dice && w.adds ? `${dice}${signed(w.adds)}` : dice;
}

function chip(cls: string, text: string, title = ""): HTMLElement {
  return h("span", { class: `fc ${cls}`, title }, text);
}

// The chips of a working: what kind it is, its dice and how they grow, how
// far and how wide, the score it runs on and what resists it. `extra` adds
// the card's own (uses a rest, the level it comes at).
export function chips(w: Working, extra: (HTMLElement | null)[] = []): HTMLElement {
  const dice = harm(w);
  return h("div", { class: "facts" },
    w.kind ? chip(`kind k-${w.kind}`, w.kind) : null,
    dice ? chip("roll", dice, w.now && w.dice && w.now !== w.dice ? `${w.dice} at first, grown with level` : "") : null,
    w.per_level ? chip("grows", `+${w.per_level} / ${w.every ?? 3} lv`, `grows by ${w.per_level} every ${w.every ?? 3} levels`) : null,
    w.range ? chip("range", RANGE[w.range] ?? w.range) : null,
    w.area && w.area !== "self" ? chip("area", AREA[w.area] ?? w.area.replace(/_/g, " ")) : null,
    w.runs_on ? chip("score", abbr(w.runs_on), `runs on ${SCORE[w.runs_on] ?? w.runs_on}`) : null,
    w.met_with && w.met_with !== "dexterity" ? chip("resist", `vs ${abbr(w.met_with)}`, `resisted with ${SCORE[w.met_with] ?? w.met_with}, not a dodge`) : null,
    w.armour_no_help ? chip("resist", "armour no help", "what they wear takes nothing off it") : null,
    !w.does && w.status === "stun" ? chip("status", "stuns") : !w.does && w.status === "poison" ? chip("status", "poisons") : null,
    ...extra);
}

// Who it falls on and what it does to them, in a sentence, told of no one
// (the user, 2026-12-01: a foe's working read as the player's): the same
// words on the player's own card and on a foe's.
function lead(w: Working, aimed: boolean): string {
  const dice = harm(w);
  const far = w.range ? ` ${RANGE[w.range] ?? w.range}` : "";
  const at = aimed ? `At a foe${far}` : w.range === "self" ? "On oneself" : "On oneself or a friend";
  const effect = w.kind === "damage" ? `${w.does ?? "wounds"}${dice ? ` for ${dice}` : ""}`
    : w.kind === "heal" ? `heals${dice ? ` ${dice}` : ""}`
    : w.does ?? (w.status === "stun" ? "takes away their next move" : w.status === "poison" ? "poisons" : "");
  return effect ? `${at}: ${effect}.` : `${at}.`;
}

// How a weapon harms or armour guards, as the world's rules have it: the
// server's "; "-parted line, a chip each; what a worn piece does is a
// sentence of its own and comes last, "; " and all.
export function fightChips(fights?: string): HTMLElement | null {
  if (!fights) return null;
  const worn = fights.indexOf("while worn: ");
  const parts = worn < 0 ? fights.split("; ") : [...(worn ? fights.slice(0, worn - 2).split("; ") : []), fights.slice(worn)];
  return h("div", { class: "fights facts" }, ...parts.map((f) => h("span", { class: f.startsWith("while worn: ") ? "fc said" : "fc" }, f)));
}

// What it does, in the server's words, on a line of its own.
// What it does, on a line of its own: the server's words, or for what only
// wounds or heals (which the server leaves to the dice), who it falls on and
// for what (the user, 2026-11-30: a wounding card's line stood empty).
export function does(w: Working, aimed = Boolean(w.met_with)): HTMLElement | null {
  const said = w.does ?? (w.kind === "damage" || w.kind === "heal" ? lead(w, aimed) : undefined);
  return said ? h("div", { class: "fdoes" }, said) : null;
}

// A working as the level-up card has it, for wherever one shows: its name
// (and a note beside it), its chips, what it does, what it asks and what a 1
// brings, and how the world tells it.
export function card(name: string, w: Working, opts: { extra?: (HTMLElement | null)[]; note?: string | null; what?: string; aimed?: boolean } = {}): HTMLElement[] {
  return [
    h("div", { class: "fhead" }, h("span", { class: "fname" }, name), opts.note ? h("span", { class: "fnote" }, opts.note) : null),
    chips(w, opts.extra ?? []), does(w, opts.aimed ?? Boolean(w.met_with)), ...price(w),
    opts.what ? h("span", { class: "fwhat" }, opts.what) : null,
  ].filter((e): e is HTMLElement => e !== null);
}

// What it asks and what comes of it going wrong, each with its label: the
// server says them as "costs: …" and "on a natural 1 that fails, …".
export function price(w: Working): HTMLElement[] {
  return (w.price ?? []).map((line) => {
    const cost = line.match(/^costs: (.*)$/s);
    const wrong = line.match(/^on a natural 1 that fails, (.*)$/s);
    const [kind, label, rest] = cost ? ["cost", "costs", cost[1]] : wrong ? ["wrong", "on a 1 roll", wrong[1]] : ["cost", "needs", line];
    return h("div", { class: `fprice ${kind}`, title: wrong ? "when the die shows a 1 and it fails" : "" }, h("span", { class: "plab" }, label), h("span", { class: "ptext" }, rest));
  });
}

// Uses left of a rest as marks, one each; past eight, or kept by stock, as words.
export function uses(u: string): HTMLElement {
  const m = u.match(/^(\d+)\/(\d+)$/);
  if (!m || +m[2] < 1 || +m[2] > 8) return h("span", { class: "uses" }, u);
  const left = +m[1], of = +m[2];
  return h("span", { class: "uses pips", title: `${left} of ${of} left until you rest` },
    ...Array.from({ length: of }, (_, i) => h("i", { class: i < left ? "on" : "off" })));
}

// Nothing left of it until a rest, or of what it uses up.
export function spent(u: string): boolean {
  return /^0\//.test(u) || /^0 left/.test(u);
}

// A sum and what it is made of, as the server breaks it down: each part
// with its number, what does not count struck through with why.
export interface Part { what: string; n: number; not?: string }

export function tally(label: string, value: string, title: string, parts?: Part[]): HTMLElement {
  return h("div", { class: "tally", title },
    h("div", { class: "k" }, label), h("div", { class: "s" }, value),
    parts?.length ? h("div", { class: "parts" }, ...parts.map((p) => h("div", { class: `part${p.not ? " not" : ""}` },
      h("span", { class: "pw" }, p.what), h("span", { class: "pn" }, signed(p.n)),
      p.not ? h("span", { class: "why" }, p.not) : null))) : null);
}
