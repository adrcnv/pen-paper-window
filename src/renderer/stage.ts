import type { FoeTurn, Receipt } from "../core/protocol.ts";
import { append, h, settled, sleep } from "./dom.ts";
import { modClass, signed } from "./mods.ts";
import type { Particles } from "./fx/particles.ts";
import type { Screen } from "./fx/screen.ts";
import { D20, centre, land, ring, shapeOf, spin, turnSaid } from "./receipts.ts";

// The middle of a run's floor. Each moment of the fight is played large
// there, then drawn into the log as its line. A contest shows the number to
// beat first, with the score that made it; then the die thrown at it, slow
// for the player's own; the verdict; the harm; what it laid. What needs no
// roll is shown by its name and what it did. Rounds are struck in between,
// so a foe going twice reads as the dice. A click hurries the rest of the
// move. With the window still, only the lines are written.

type Check = Extract<Receipt, { kind: "check" }>;
type Dice = Extract<Receipt, { kind: "dice" }>;

export type Beat = (
  | { kind: "mine"; check: Check; dice?: Dice; power?: string; laid: string[] } // the player's own roll at a foe
  | { kind: "worked"; power: string; dice?: Dice; laid: string[] } // a working of the player's with no roll
  | { kind: "theirs"; turn: FoeTurn } // a foe's turn
  | { kind: "round"; round: number; order: string } // a new round, its order rolled
) & { then?: () => void }; // its outcome where it fell, once the verdict is in

export type Step = { beat: Beat } | { receipt: Receipt };

// A move's receipts as the stage takes them: the fight's moments gathered
// into beats (a working named, its roll, its harm and what it laid, as one),
// everything else left for the log as it was.
export function gather(rs: Receipt[]): Step[] {
  const out: Step[] = [];
  let i = 0;
  const dice = (): Dice | undefined => (rs[i]?.kind === "dice" ? (rs[i++] as Dice) : undefined);
  const laid = (): string[] => {
    const l: string[] = [];
    while (rs[i]?.kind === "blows") l.push(...(rs[i++] as Extract<Receipt, { kind: "blows" }>).blows.map((b) => b.text));
    return l;
  };
  const mine = (check: Check, power?: string): Step => {
    const d = dice();
    const step: Step = { beat: { kind: "mine", check, dice: d, power, laid: laid() } };
    return step;
  };
  while (i < rs.length) {
    const r = rs[i++];
    if (r.kind === "power" && !r.learned) {
      const next = rs[i];
      if (next?.kind === "check" && next.who == null) {
        i++;
        out.push(mine(next, r.name));
      } else {
        out.push({ beat: { kind: "worked", power: r.name, dice: dice(), laid: laid() } });
      }
    } else if (r.kind === "check" && r.who == null) {
      out.push(mine(r));
      if (r.blows.length) out.push({ receipt: { kind: "blows", blows: r.blows } });
    } else if (r.kind === "turn") {
      const { kind: _k, ...turn } = r;
      out.push({ beat: { kind: "theirs", turn } });
    } else if (r.kind === "round") {
      out.push({ beat: { kind: "round", round: r.round, order: r.order } }, { receipt: r });
    } else {
      out.push({ receipt: r });
    }
  }
  return out;
}

const SCORE: Record<string, string> = { strength: "Strength", dexterity: "Dexterity", constitution: "Constitution", intelligence: "Intelligence", wisdom: "Wisdom", charisma: "Charisma" };
const first = (name?: string) => (name ?? "").split(" ")[0];

// A contest as the stage lays it out: who rolls (a) at whom (b), with what,
// on what score; the die, what it adds and the sum; what met it; the verdict
// in the player's terms; the harm and what it laid.
interface Contest {
  a: { name: string; you: boolean };
  b?: { name: string; you: boolean };
  with?: string;
  score?: string;
  roll: number;
  mod: number;
  total: number;
  theirScore?: string;
  beat?: number; // ties go to them: more than this wins
  need?: number; // a difficulty: this or more
  success: boolean;
  critical: boolean;
  fumble: boolean;
  word: string;
  good: boolean; // for the player
  harm?: { dice?: Dice; amount?: number; guard?: number };
  laid: string[];
  slow: boolean;
}

// Something done with no roll: who, on whom, with what, and what came of it.
interface Plain {
  a: { name: string; you: boolean };
  b?: { name: string; you: boolean };
  with: string;
  lines: string[];
  tone: "help" | "bad";
  dice?: Dice;
}

export interface StageHooks {
  particles: Particles;
  screen: Screen;
  log: HTMLElement; // where the lines go
  into(line: HTMLElement): HTMLElement; // what a beat is drawn into: its line, or the log's mark while the log is folded away
  room(): number; // where the floor is free below the foes, from the stage's top: the beat is played there when it fits
}

export class Stage {
  readonly el: HTMLElement;
  hurry = false; // the rest of the move played quickly: a click on the stage
  private hooks: StageHooks;

  constructor(hooks: StageHooks) {
    this.hooks = hooks;
    this.el = h("div", { class: "stage", title: "click to hurry" });
    this.el.addEventListener("click", () => { this.hurry = true; });
  }

  private get still(): boolean {
    return this.hooks.screen.mode === "off";
  }

  // Calm keeps the stage and its colours, and drops the motion: no tumbling, no flight, no sparks.
  private get calm(): boolean {
    return this.hooks.screen.mode === "calm";
  }

  private stamp(el: HTMLElement, ms: number, from: number): Promise<void> {
    return this.calm ? settled(el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms })) : stamp(el, ms, from);
  }

  private burst(x: number, y: number, o: Parameters<Particles["burst"]>[2]): void {
    if (!this.calm) this.hooks.particles.burst(x, y, o);
  }

  private ms(n: number): number {
    return this.hurry ? Math.min(n, 40) : n;
  }

  async play(b: Beat): Promise<void> {
    if (b.kind === "round") return this.round(b);
    const line = lineOf(b);
    if (this.still) {
      this.hooks.log.append(line);
      b.then?.();
      return;
    }
    const card = h("div", { class: `st-card st-${b.kind}` });
    this.el.style.top = `${this.hooks.room()}px`;
    this.el.replaceChildren(card);
    this.el.classList.add("on");
    let told = false;
    try {
      card.animate(this.calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(0.86)" }, { opacity: 1, transform: "none" }],
        { duration: this.ms(170), easing: "cubic-bezier(.2,.9,.3,1.2)" });
      if (b.kind === "mine") await this.contest(card, mineContest(b));
      else if (b.kind === "theirs") {
        const c = theirContest(b.turn);
        await (c ? this.contest(card, c) : this.plain(card, theirPlain(b.turn)));
      } else await this.plain(card, { a: { name: "You", you: true }, with: b.power, lines: b.laid, tone: "help", dice: b.dice });
      // A moment to read it: longer for the player's own, and for what landed.
      const landed = b.kind === "theirs" ? b.turn.landed : true;
      await sleep(this.ms(b.kind === "mine" ? 520 : landed ? 320 : 160));
      b.then?.();
      told = true;
      await this.suck(card, line);
    } finally {
      // Whatever went wrong on the way, the line is written, the outcome shown, and the floor left clear.
      if (!line.isConnected) this.hooks.log.append(line);
      line.classList.remove("arriving");
      if (!told) b.then?.();
      card.remove();
      if (!this.el.firstChild) this.el.classList.remove("on");
    }
  }

  // A new round struck across the middle, its order beside it.
  private async round(b: Extract<Beat, { kind: "round" }>): Promise<void> {
    if (this.still || this.hurry || this.calm) return;
    const el = h("div", { class: "st-round" }, h("b", null, `Round ${b.round}`), h("span", null, b.order));
    this.el.style.top = `${this.hooks.room()}px`;
    this.el.replaceChildren(el);
    this.el.classList.add("on");
    await settled(el.animate([{ opacity: 0, transform: "scale(1.3)", letterSpacing: "0.4em" }, { opacity: 1, transform: "none", letterSpacing: "0.12em", offset: 0.3 },
      { opacity: 1, transform: "none", offset: 0.8 }, { opacity: 0, transform: "translateY(-8px)" }], { duration: 900, easing: "ease-out", fill: "forwards" }));
    el.remove();
    this.el.classList.remove("on");
  }

  private async contest(card: HTMLElement, c: Contest): Promise<void> {
    const { screen } = this.hooks;
    const die = h("span", { class: `die st-die${c.slow ? " slow" : ""}` });
    die.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${D20}"/></svg>`;
    const face = h("b", null, "?");
    die.append(face);
    const mod = h("span", { class: `st-mod ${modClass(c.mod)}` }, signed(c.mod));
    mod.style.visibility = "hidden";
    const total = h("b", { class: "st-total" }, "?");
    const bar = c.beat ?? c.need;
    const barEl = h("b", { class: "st-beat" }, bar != null ? String(bar) : "–");
    const verdict = h("div", { class: `st-verdict ${c.good ? "good" : "bad"}` }, c.word);
    verdict.style.visibility = "hidden";
    const out = h("div", { class: "st-out" });
    card.append(head(c.a, c.b, c.with),
      h("div", { class: "st-duel" },
        h("div", { class: `st-side st-roller ${c.a.you ? "st-you" : "st-foe"}` }, die,
          h("div", { class: "st-sum" }, c.score ? h("span", { class: "st-sc" }, SCORE[c.score] ?? c.score) : h("span", { class: "st-sc" }, "bulk"), mod, h("span", { class: "st-eq" }, "="), total)),
        h("span", { class: "st-vs" }, "vs"),
        h("div", { class: `st-side st-target ${c.b?.you ? "st-you" : "st-foe"}` },
          h("span", { class: "st-k" }, c.beat != null ? "to beat" : "needs"), barEl,
          c.theirScore ? h("span", { class: "st-sc" }, c.b?.you ? `your ${SCORE[c.theirScore] ?? c.theirScore}` : `${first(c.b?.name)}'s ${SCORE[c.theirScore] ?? c.theirScore}`) : null)),
      verdict, out);
    // The number to beat, first.
    await this.stamp(barEl, this.ms(c.slow ? 240 : 140), 1.7);
    await sleep(this.ms(c.slow ? 200 : 60));
    // The die thrown at it.
    if (this.hurry) face.textContent = String(c.roll);
    else if (this.calm) await sleep(c.slow ? 500 : 200);
    else await spin(die, face, c.roll, c.slow ? 1400 : 480);
    face.textContent = String(c.roll);
    land(die, c.roll, !this.hurry && !this.calm);
    mod.style.visibility = "";
    total.textContent = String(c.total);
    total.classList.add(c.good ? "good" : "bad");
    await this.stamp(total, this.ms(c.slow ? 220 : 140), 1.6);
    // The verdict, in the player's terms.
    verdict.style.visibility = "";
    await this.stamp(verdict, this.ms(c.slow ? 280 : 210), 2);
    const at = centre(verdict);
    if (c.critical && c.success) {
      this.burst(at.x, at.y, { count: 60, speed: 6.5, shape: c.good ? "star" : "spark", colors: c.good ? ["#ffd77a", "#fff3a6", "#ffffff"] : ["#ff6b5c", "#ffb0a6", "#7a1d1d"] });
      if (c.a.you) screen.banner("CRITICAL", "a natural twenty", "level");
    } else if (c.fumble && !c.success) {
      this.burst(at.x, at.y, { count: 26, speed: 3.2, colors: ["#ff5c5c", "#7a1d1d"], gravity: 0.25 });
    } else if (c.good) {
      this.burst(at.x, at.y, { count: c.a.you ? 22 : 10, speed: 3, colors: c.a.you ? ["#ffd77a", "#fff3a6"] : ["#66db6a", "#c8ffc9"], life: 0.7 });
    }
    if (!c.good && !this.calm) ring(at, verdict, "#ff6b5c", 1.6);
    if (c.harm) await this.harm(out, c.harm, !!c.b?.you);
    for (const l of c.laid) await this.laidLine(out, l, c.good ? "good" : "bad");
  }

  private async plain(card: HTMLElement, p: Plain): Promise<void> {
    const name = h("div", { class: `st-name ${p.tone}` }, p.with);
    const out = h("div", { class: "st-out" });
    card.append(head(p.a, p.b), name, out);
    await this.stamp(name, this.ms(300), 1.6);
    const at = centre(name);
    this.burst(at.x, at.y, { count: 16, speed: 2.6, shape: p.tone === "help" ? "star" : "spark",
      colors: p.tone === "help" ? ["#ffd77a", "#c8ffc9", "#ffffff"] : ["#ff6b5c", "#b06bff"], life: 0.7 });
    if (p.dice) await this.harm(out, { dice: p.dice }, false, true);
    for (const l of p.lines.filter(Boolean)) await this.laidLine(out, l, p.tone === "help" ? "good" : "bad");
  }

  // The harm: each die in its shape tumbling and landing, the sum, what a
  // guard took off it; or, told by number alone, the number. On the player
  // it shakes the floor by how much of them it took.
  private async harm(out: HTMLElement, harm: Contest["harm"] & {}, onYou: boolean, heal = false): Promise<void> {
    const { screen } = this.hooks;
    const row = h("div", { class: `st-harm${heal ? " heal" : ""}` });
    out.append(row);
    let dealt = harm.amount ?? 0;
    if (harm.dice?.sides && harm.dice.sides.length === harm.dice.rolls.length && harm.dice.rolls.length) {
      const d = harm.dice;
      const sides = d.sides!;
      const dice = d.rolls.map((f, i) => {
        const el = h("span", { class: `die pip d${sides[i]} rolling` });
        el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${shapeOf(sides[i])}"/></svg>`;
        const b = h("b", null, "?");
        el.append(b);
        return { el, b, f, n: sides[i] };
      });
      const flat = d.total - d.rolls.reduce((a, b) => a + b, 0);
      const sum = h("b", { class: "st-dmg" }, "…");
      append(row, ...dice.map((x) => x.el), flat ? h("span", { class: "flat" }, `${flat > 0 ? "+" : "−"}${Math.abs(flat)}`) : null, h("span", { class: "eq" }, "="), sum);
      if (!this.hurry && !this.calm) {
        for (let t = 0; t < 6; t++) {
          for (const x of dice) x.b.textContent = String(1 + Math.floor(Math.random() * x.n));
          await sleep(45 + t * 10);
        }
      }
      for (const x of dice) {
        x.b.textContent = String(x.f);
        x.el.classList.remove("rolling");
        x.el.classList.add("land");
        if (x.f === x.n && x.n > 1) x.el.classList.add("max");
      }
      sum.textContent = String(d.total);
      await this.stamp(sum, this.ms(220), 1.6);
      dealt = d.total;
      if (d.guard) {
        const left = Math.max(0, d.total - d.guard);
        const g = h("span", { class: "st-guard" }, `− ${d.guard} guard = `, h("b", null, String(left)));
        row.append(g);
        await this.stamp(g, this.ms(200), 1.3);
        dealt = left;
      }
    } else if (harm.amount != null) {
      const n = h("b", { class: "st-dmg big" }, harm.amount > 0 ? `−${harm.amount}` : "0");
      append(row, n, harm.guard ? h("span", { class: "st-guard" }, `${onYou ? "your" : "their"} guard took ${harm.guard}`) : null);
      await this.stamp(n, this.ms(260), 1.9);
    }
    if (onYou && dealt > 0 && !heal) {
      screen.shake(Math.min(16, 5 + dealt));
      screen.wash("hurt");
      screen.slash();
    }
  }

  private async laidLine(out: HTMLElement, text: string, tone: "good" | "bad"): Promise<void> {
    const l = h("div", { class: `st-laid ${tone}` }, text);
    out.append(l);
    await settled(l.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: this.ms(220), easing: "ease-out" }));
  }

  // The card drawn into the log: it shrinks onto its line, which lights as it lands.
  private async suck(card: HTMLElement, line: HTMLElement): Promise<void> {
    line.classList.add("arriving");
    this.hooks.log.append(line);
    if (this.calm) {
      await settled(card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: this.ms(220), fill: "forwards" }));
      card.remove();
      line.classList.remove("arriving");
      return;
    }
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const to = this.hooks.into(line).getBoundingClientRect();
    const from = card.getBoundingClientRect();
    card.style.transformOrigin = "0 0";
    const sx = Math.max(0.04, to.width / Math.max(1, from.width));
    const sy = Math.max(0.04, to.height / Math.max(1, from.height));
    await settled(card.animate([{ transform: "none", opacity: 1, filter: "none" },
      { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${sx}, ${sy})`, opacity: 0.2, filter: "blur(1px)" }],
      { duration: this.ms(320), easing: "cubic-bezier(.55,0,.8,.35)", fill: "forwards" }));
    card.remove();
    line.classList.remove("arriving");
    line.animate([{ background: "rgba(255, 215, 122, 0.2)" }, { background: "rgba(255, 215, 122, 0)" }], { duration: 700, easing: "ease-out" });
  }
}

function head(a: { name: string; you: boolean }, b?: { name: string; you: boolean }, w?: string): HTMLElement {
  return h("div", { class: "st-head" },
    h("span", { class: a.you ? "st-you" : "st-foe" }, a.name),
    b ? h("span", { class: "st-arrow" }, "→") : null,
    b ? h("span", { class: b.you ? "st-you" : "st-foe" }, b.name) : null,
    w ? h("span", { class: "st-with" }, w) : null);
}

// Struck in: big and blurred down to its size.
function stamp(el: HTMLElement, ms: number, from: number): Promise<void> {
  return settled(el.animate([{ transform: `scale(${from})`, opacity: 0, filter: "blur(2px)" }, { transform: "scale(0.94)", opacity: 1, filter: "blur(0)", offset: 0.6 },
    { transform: "scale(1)", opacity: 1 }], { duration: ms, easing: "cubic-bezier(.2,.9,.3,1.2)" }));
}

function mineContest(b: Extract<Beat, { kind: "mine" }>): Contest {
  const c = b.check;
  const blow = !!c.blow && !b.power;
  const dodge = (c.theirScore ?? "dexterity") === "dexterity";
  const need = c.beat == null ? Number(String(c.against).replace(/^DC /, "")) : undefined;
  const word = c.success
    ? (c.critical ? (blow ? "CRITICAL HIT" : "CRITICAL") : blow ? "HIT" : "IT LANDS")
    : c.fumble ? "FUMBLE" : blow ? "MISS" : dodge ? "DODGED" : "RESISTED";
  const harm = c.success && b.dice ? { dice: b.dice } : undefined;
  return { a: { name: "You", you: true }, b: c.vs ? { name: c.vs, you: false } : undefined, with: b.power ?? c.with, score: c.score,
    roll: c.roll, mod: c.mod, total: c.total, theirScore: c.theirScore, beat: c.beat, need: Number.isFinite(need) ? need : undefined,
    success: c.success, critical: c.critical, fumble: c.fumble, word, good: c.success, harm, laid: b.laid, slow: true };
}

// A foe's turn at someone, as a contest: none when it needed no roll, or was
// sent back, or only helped.
function theirContest(t: FoeTurn): Contest | null {
  if (t.roll == null || t.total == null || t.against == null || t.sent_back || helps(t) || !t.at || t.at === t.by) return null;
  const won = t.total > t.against;
  const onYou = !!t.you;
  const dodge = (t.their_score ?? "dexterity") === "dexterity";
  let word: string;
  let good: boolean;
  if (!won) [word, good] = [onYou ? (dodge ? "YOU GET CLEAR" : "YOU RESIST") : "MISS", onYou];
  else if (t.landed && t.held === false) [word, good] = ["IT DOES NOT TAKE", onYou];
  else if (t.landed && t.damage === 0) [word, good] = [onYou ? "YOUR GUARD HOLDS" : "GUARDED", onYou];
  else if (t.landed && t.damage == null && t.laid) [word, good] = ["IT TAKES HOLD", !onYou];
  else [word, good] = [t.roll === 20 ? "CRITICAL HIT" : "HIT", !onYou];
  return { a: { name: t.who, you: false }, b: { name: onYou ? "you" : t.whom ?? "someone", you: onYou }, with: t.with ?? (t.runs_on ? undefined : "bare hands"),
    score: t.runs_on, roll: t.roll, mod: t.total - t.roll, total: t.total, theirScore: t.their_score, beat: t.against,
    success: won, critical: t.roll === 20, fumble: t.roll === 1, word, good,
    harm: t.landed && t.damage != null && t.damage > 0 ? { amount: t.damage, guard: t.guard } : undefined,
    laid: t.landed && t.laid ? [t.laid] : [], slow: false };
}

function helps(t: FoeTurn): boolean {
  return !!t.working && (t.verb_kind === "buff" || t.verb_kind === "utility" || !!t.healed);
}

function theirPlain(t: FoeTurn): Plain {
  const self = !t.at || t.at === t.by;
  const lines = t.sent_back ? [t.sent_back] : t.healed && t.damage ? [`${t.damage} health back`] : t.laid ? [t.laid] : [];
  return { a: { name: t.who, you: false }, b: self ? undefined : { name: t.you ? "you" : t.whom ?? "someone", you: !!t.you }, with: t.with ?? "a blow",
    lines, tone: helps(t) && !t.you ? "help" : "bad" };
}

// A beat's line in the log: what happened in words, the roll behind it as a tail.
export function lineOf(b: Exclude<Beat, { kind: "round" }>): HTMLElement {
  if (b.kind === "theirs") {
    const t = turnSaid(b.turn);
    return h("div", { class: `chip blow ll ${t.hurts ? "hit" : "miss"}${b.turn.you ? " at-you" : ""}` }, h("span", { class: "icon" }, b.turn.working ? "✧" : "⚔"),
      h("span", null, t.text, t.tail ? h("span", { class: "tail" }, ` ${t.tail}`) : null,
        b.turn.wrong ? h("span", { class: "ll-more" }, String(b.turn.wrong).replace(/^a natural 1, and /, "")) : null));
  }
  if (b.kind === "worked") {
    return h("div", { class: "chip power ll" }, h("span", { class: "icon" }, "✧"),
      h("span", null, `You use ${b.power}${b.dice ? `: ${b.dice.total}` : ""}`, b.laid.length ? h("span", { class: "tail" }, ` ${b.laid.join("; ")}`) : null));
  }
  const c = b.check;
  const at = c.vs ?? "them";
  const w = b.power ?? c.with ?? "a blow";
  const dodge = (c.theirScore ?? "dexterity") === "dexterity";
  const guard = b.dice?.guard ?? 0;
  const dealt = b.dice ? Math.max(0, b.dice.total - guard) : null;
  let text: string;
  if (!c.success) text = b.power ? `${at} ${dodge ? "gets clear of" : "resists"} your ${w}` : `You swing ${w} at ${at}, and miss`;
  else if (dealt != null) text = dealt > 0 ? `You hit ${at} with ${w} for ${dealt}${guard ? ` (their guard took ${Math.min(guard, b.dice!.total)})` : ""}` : `Your ${w} lands on ${at}, but their guard takes all of it`;
  else text = `Your ${w} lands on ${at}`;
  if (c.success && b.laid.length) text += `; ${b.laid.join("; ")}`;
  const tail = `(${c.total} against ${c.beat ?? c.against})`;
  return h("div", { class: `chip blow ll mine ${c.success ? "hit" : "miss"}` }, h("span", { class: "icon" }, b.power ? "✧" : "⚔"),
    h("span", null, text, h("span", { class: "tail" }, ` ${tail}`)));
}
