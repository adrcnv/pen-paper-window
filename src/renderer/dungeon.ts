import type { Bridge } from "../core/bridge.ts";
import type { AtWork, FoeRead, FoeTurn, ItemDoes, Receipt, RunAnswer, RunFoe, RunItem, RunView, RunWorking, WorkingFacts } from "../core/protocol.ts";
import { StreamReader } from "../core/stream.ts";
import { append, h, settled, sleep } from "./dom.ts";
import { rulesView } from "./help.ts";
import type { Particles } from "./fx/particles.ts";
import type { Screen } from "./fx/screen.ts";
import { Receipts } from "./receipts.ts";
import { chooseLevel } from "./levelup.ts";
import { abbr, card, fightChips, harm, tally } from "./facts.ts";
import { modClass, signed } from "./mods.ts";
import { Stage, gather } from "./stage.ts";

// A dungeon run, played here with no DM: floor after floor of the world's
// own people, the band on each falling on the player as they arrive. The
// player picks a foe and strikes it, works a working, waits, eats, wields,
// wears and drops; once the fight is done they take what lies there and go
// down. Every third floor is a camp, every fifth a keeper. The server keeps
// every rule: it answers each move with what happened, played here as the
// story's receipts are, and with the run as it stands, which is all this
// draws. One move at a time.
//
// The floor: the log down the left (folded behind a mark on a narrow
// window), the foes along the top of the rest, the player's bar along the
// foot, and between them the stage, where each moment of the fight is played
// large before it goes into the log (stage.ts).

export interface RunHooks {
  bridge: Bridge;
  particles: Particles;
  screen: Screen;
  sky(run: RunView): void; // the sky over the floor: red while a fight is on
  again(run: RunView): void; // the run over and begun again: its character to make
  leave(): void; // back to the launch menu
  up(): void; // the character gone up into the world above: their story next
}

const DOES: Record<ItemDoes, string> = { eat: "Eat", drink: "Drink", wield: "Wield", wear: "Wear", take_off: "Take off", drop: "Drop", buy: "Buy" };

export function playRun(host: HTMLElement, first: RunView, hooks: RunHooks, opening?: RunAnswer): void {
  new Run(host, first, hooks).open(opening);
}

class Run {
  private host: HTMLElement;
  private view: RunView;
  private hooks: RunHooks;
  private target: string | null = null; // the foe a blow or an aimed working goes at
  private busy = false;
  private packOpen = false;
  private sheetOpen = false;
  private askedLevel = 0; // the floor a new level was last offered on, by itself
  private cues = new Map<string, () => void | Promise<void>>(); // the fight's beats, played on the stage in the receipts' turn
  private beats = 0;
  private reader: StreamReader;
  private receipts: Receipts;
  private stage!: Stage;
  private statusSeen = new Set<string>(); // what was at work on whom when last drawn: anything new is struck in
  private statusNow = new Set<string>();
  private drawn = false;
  private els = {} as Record<"run" | "head" | "ways" | "foes" | "log" | "logMark" | "after" | "me" | "moves" | "pack" | "sheet" | "err", HTMLElement>;

  constructor(host: HTMLElement, view: RunView, hooks: RunHooks) {
    this.host = host;
    this.view = view;
    this.hooks = hooks;
    this.reader = new StreamReader(view.me?.name);
    this.receipts = new Receipts({
      particles: hooks.particles, screen: hooks.screen,
      hp: (hp) => this.hpTo(hp),
      coins: (d) => this.coinsBy(d),
      purse: () => this.host.querySelector(".run-coins"),
      toTab: () => {},
      turn: (t) => this.landed(t),
      cue: (id) => {
        const go = this.cues.get(id);
        this.cues.delete(id);
        return go?.();
      },
    });
  }

  open(opening?: RunAnswer): void {
    // Pausing keeps the run as it is, for when the player comes back to it.
    const pause = h("button", { type: "button", class: "quiet", title: "back to the menu: the run waits here as it is" }, "pause");
    pause.addEventListener("click", () => this.hooks.leave());
    this.els.ways = h("span", { class: "run-ways" });
    // How it all works, as the story's help tab tells it.
    const help = h("button", { type: "button", class: "quiet", title: "how a roll, a fight and the Deep go" }, "help");
    help.addEventListener("click", () => this.help());
    this.els.head = h("div", { class: "run-title" });
    this.els.foes = h("section", { class: "run-foes", "aria-label": "the foes" });
    this.els.log = h("div", { class: "run-log receipts", "aria-live": "polite" });
    this.els.after = h("section", { class: "run-after" });
    this.els.me = h("div", { class: "run-me" });
    this.els.moves = h("div", { class: "run-moves" });
    this.els.pack = h("div", { class: "run-pack" });
    this.els.sheet = h("div", { class: "run-pack run-sheet-host" });
    this.els.err = h("p", { class: "err" });
    // The log keeps its newest line in view as the receipts play.
    const frame = h("aside", { class: "run-log-frame", "aria-label": "what has happened" }, this.els.log);
    new MutationObserver(() => { frame.scrollTop = frame.scrollHeight; }).observe(this.els.log, { childList: true, subtree: true });
    // On a narrow window the log folds away behind a mark in the head.
    this.els.logMark = h("button", { type: "button", class: "quiet log-mark", "aria-expanded": "false", title: "what has happened" }, "log");
    this.els.logMark.addEventListener("click", () => {
      const open = this.els.run.classList.toggle("log-open");
      this.els.logMark.setAttribute("aria-expanded", String(open));
    });
    this.stage = new Stage({
      particles: this.hooks.particles, screen: this.hooks.screen, log: this.els.log,
      into: (line) => (getComputedStyle(frame).visibility === "hidden" ? this.els.logMark : line),
      // Below the foes when there is room enough there, else over the middle of them.
      room: () => {
        const scroll = this.els.foes.parentElement!;
        const used = this.els.foes.offsetTop + this.els.foes.offsetHeight + this.els.after.offsetHeight - scroll.scrollTop;
        return scroll.clientHeight - used >= 230 ? Math.max(0, used) : 0;
      },
    });
    this.els.run = h("div", { class: "run" },
      h("header", { class: "run-head" }, this.els.head, this.els.logMark, this.els.ways, help, pause),
      frame,
      h("div", { class: "run-field" },
        h("div", { class: "run-arena" }, h("div", { class: "run-scroll" }, this.els.foes, this.els.after), this.stage.el),
        h("footer", { class: "run-bar" }, this.els.me, this.els.moves, this.els.err, h("div", { class: "run-folds" }, this.els.pack, this.els.sheet))));
    this.host.replaceChildren(this.els.run);
    this.host.hidden = false;
    document.body.classList.add("in-run");
    // A floor begun with the window: drawn as it stood before the band's first blows, which then play.
    if (opening) {
      const now = this.view;
      this.view = unstruck(now, opening);
      void this.receipts.done().then(() => {
        if (this.busy || this.view.me?.hp === now.me?.hp) return;
        this.view = now;
        this.draw();
      });
    }
    this.draw();
    if (opening) this.floorBegins(opening);
    else if (this.view.floor > 0) this.els.log.append(h("div", { class: "floor-break" }, `✦ the ${ordinal(this.view.floor)} floor ✦`));
  }

  // ── what is drawn: the run as the server last told it ─────────────────

  private draw(): void {
    const v = this.view;
    const foes = v.foes ?? [];
    if (!foes.some((f) => f.ref === this.target)) this.target = foes[0]?.ref ?? null;
    this.hooks.sky(v);
    fill(this.els.head,
      h("span", { class: "deep" }, "The Deep"),
      h("span", { class: "floor" }, v.floor > 0 ? `${ordinal(v.floor)} floor` : "the way down"),
      v.keeper ? h("span", { class: "tag keeper" }, "a keeper") : null,
      v.camp ? h("span", { class: "tag camp" }, "a camp") : null,
      v.fight ? this.strip(v) : null,
      (v.deepest ?? 0) > v.floor ? h("span", { class: "deepest" }, `deepest ${ordinal(v.deepest ?? 0)}`) : null);
    this.statusNow = new Set();
    fill(this.els.foes, ...foes.map((f) => this.foeCard(f)),
      ...(v.fallen ?? []).map((f) => h("span", { class: `fallen ${f.how === "dead" ? "dead" : "gone"}` }, f.name, h("i", null, f.how))));
    fill(this.els.ways, ...this.ways());
    fill(this.els.after, ...this.afterFight());
    fill(this.els.me, ...this.meLine());
    this.statusSeen = this.statusNow;
    this.drawn = true;
    this.els.moves.replaceChildren(...this.moves());
    this.els.pack.replaceChildren(...this.pack());
    this.els.sheet.replaceChildren(...this.sheet());
    for (const b of this.host.querySelectorAll<HTMLButtonElement>(".run-bar button, .run-after button, .run-foes button")) {
      if (this.busy && !b.classList.contains("pack-toggle")) b.disabled = true;
    }
    // The death told first (its banner), then the run's end.
    if (v.over) setTimeout(() => this.over(), this.hooks.screen.mode === "off" ? 0 : 1800);
  }

  // The round: everyone in it in their order, those gone dimmed, the player
  // marked; the foes after the player are who strike next.
  private strip(v: RunView): HTMLElement {
    const f = v.fight!;
    const names = new Map((v.foes ?? []).map((x) => [x.ref, x.name.split(" ")[0]]));
    return h("span", { class: "strip", title: "who goes when this round: those dimmed have gone; the foes after you strike once you have moved" },
      h("span", { class: "round" }, `round ${f.round}`),
      ...f.order.map((ref, i) => {
        const you = !names.has(ref);
        return h("span", { class: `who${you ? " you" : ""}${f.gone.includes(ref) ? " gone" : ""}` }, i ? h("i", null, "›") : null, you ? "you" : names.get(ref)!);
      }));
  }

  // A foe: who they are as far as the player can tell, how hurt, what is at
  // work on them, what they hold and what they can do (by the player's
  // Intelligence, the server's read). A click makes them the one aimed at.
  private foeCard(f: RunFoe): HTMLElement {
    const [now, of] = f.hp;
    const r = f.read;
    const works = r?.workings ?? [];
    const b = h("div", { class: `foe${f.ref === this.target ? " on" : ""}${f.legend ? " legend" : ""}`, "data-ref": f.ref, role: "button", tabindex: "0",
      title: "click to aim at them" },
      h("div", { class: "ftop" }, h("span", { class: "fname" }, f.name), h("span", { class: "flevel", title: `level ${f.level}` }, `L${f.level}`)),
      h("div", { class: "fwhat" }, h("span", null, [f.trade?.replace(/_/g, " "), f.calling].filter(Boolean).join(" · ")),
        f.band === "read" ? h("span", { class: "mark", title: "cunning: they read the fight, and choose by it" }, "cunning") : null,
        f.legend ? h("span", { class: "mark legend", title: "one of this world's legends" }, "legend") : null),
      h("div", { class: "fhp" }, bar(now, of), h("span", { class: "num" }, `${now}/${of}`)),
      readScores(r),
      this.pills(f.at_work, f.ref, "below"),
      r?.wields || r?.wears?.length ? h("div", { class: "fgear" },
        r.wields ? h("span", { class: "fg", title: "what they fight with" }, h("i", null, "⚔"), h("span", { class: "v" }, r.wields.name), r.wields.fights ? h("span", { class: "d" }, firstPart(r.wields.fights)) : null) : null,
        r.wears?.length ? hoverCard(h("span", { class: "fg worn", tabindex: "0" }, h("i", null, "⛨"), `wears ${r.wears.length}`),
          h("div", { class: "wcard" }, h("div", { class: "wc-head" }, h("span", { class: "wc-name" }, "What they wear")), h("div", { class: "pl-lead" }, r.wears.join(", "))), "below") : null) : null,
      works.length || r ? h("div", { class: "fworks" },
        ...works.map((w) => hoverCard(h("span", { class: `fw k-${w.kind ?? "x"}${w.seen ? " seen" : ""}`, tabindex: "0" }, w.name),
          workingCard(w.name, w, !!w.aimed, w.seen ? "seen used" : null), "below")),
        r && !r.knows_all ? h("span", { class: "funknown", title: "a sharper mind (Intelligence 14 or more) would tell their calling and all they can do" },
          works.length ? "and what else, you cannot tell" : "what they can do, you cannot tell") : null) : null);
    const aim = () => {
      this.target = f.ref;
      for (const c of this.els.foes.querySelectorAll(".foe")) c.classList.toggle("on", c.getAttribute("data-ref") === f.ref);
      // Mid-move the buttons stay as they are; the run is drawn again once it is done.
      if (!this.busy) this.els.moves.replaceChildren(...this.moves());
    };
    b.addEventListener("click", aim);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aim(); } });
    return b;
  }

  private meLine(): (HTMLElement | null)[] {
    const me = this.view.me;
    if (!me) return [];
    const [now, of] = me.hp;
    const level = me.level_up ? h("button", { type: "button", class: "primary level", title: "what a new level brings, chosen now" }, "A new level: choose") : null;
    level?.addEventListener("click", () => void this.levelUp());
    const s = me.sheet;
    return [
      h("div", { class: "who" }, h("span", { class: "fname" }, me.name), h("span", { class: "fwhat" }, [me.calling, `level ${me.level}`].filter(Boolean).join(" · ")), level,
        h("span", { class: "run-coins", title: "coin" }, `${me.coins} coin`)),
      h("div", { class: "vitals" }, h("span", { class: "k" }, "health"), bar(now, of, true), h("span", { class: "num run-hp" }, `${now}/${of}`),
        s ? h("span", { class: "tally-mini", title: "what all you wear takes off a blow that lands" }, h("span", { class: "k" }, "guard"), h("b", null, String(s.guard))) : null,
        s ? h("span", { class: "tally-mini", title: "what you add to the roll for who goes first" }, h("span", { class: "k" }, "initiative"), h("b", null, signed(s.initiative))) : null),
      h("div", { class: "mrow" },
        s ? h("div", { class: "mestats", title: "what each of your scores adds to a roll made on it" },
          ...s.scores.map((a) => h("span", { class: "g", "data-score": a.name, title: SCORE_SAYS[a.name] ?? "" }, h("span", { class: "k" }, abbr(a.name)), h("span", { class: `v ${modClass(a.mod)}` }, signed(a.mod))))) : null,
        this.pills(me.at_work, "me", "above") ?? (me.under?.length ? h("div", { class: "under" }, me.under.join("; ")) : null)),
    ];
  }

  // What is at work on someone, a chip each by what it does: its working's
  // name, how many turns are left; what it does on a hover. One that was not
  // there when the floor was last drawn is struck in.
  private pills(rows: AtWork[] | undefined, owner: string, where: "above" | "below"): HTMLElement | null {
    if (!rows?.length) return null;
    return h("div", { class: "pills" }, ...rows.map((e) => {
      const key = `${owner}|${e.what}|${e.verb}`;
      this.statusNow.add(key);
      const turns = e.left?.match(/^(\d+)/)?.[1];
      const name = e.what === "stunned" ? "Stunned" : e.what;
      const p = h("span", { class: `pill aw-${e.kind ?? "x"}${this.drawn && !this.statusSeen.has(key) && this.hooks.screen.mode !== "off" ? " new" : ""}`, tabindex: "0" },
        h("i", null, AW_GLYPH[e.kind ?? ""] ?? "✦"), h("span", null, name), turns ? h("b", { title: e.left }, turns) : null);
      return hoverCard(p, h("div", { class: `wcard aw-card aw-${e.kind ?? "x"}` },
        h("div", { class: "wc-head" }, h("span", { class: "wc-name" }, name), e.left ? h("span", { class: "wc-note" }, e.left) : null),
        h("div", { class: "pl-lead" }, e.says)), where);
    }));
  }

  // Which scores meet, for the move under the pointer: the player's that it
  // rolls on, lit in their bar, and the one the foe aimed at meets it with,
  // lit on their card.
  private light(runs?: string, met?: string): void {
    for (const c of this.host.querySelectorAll(".rolls, .meets")) c.classList.remove("rolls", "meets");
    if (runs) this.host.querySelector(`.mestats [data-score="${runs}"]`)?.classList.add("rolls");
    if (met && this.target) this.els.foes.querySelector(`.foe[data-ref="${this.target}"] [data-score="${met}"]`)?.classList.add("meets");
  }

  private lit(el: HTMLElement, runs?: string, met?: string): HTMLElement {
    const on = () => this.light(runs, met);
    const off = () => this.light();
    el.addEventListener("mouseenter", on);
    el.addEventListener("focus", on);
    el.addEventListener("mouseleave", off);
    el.addEventListener("blur", off);
    return el;
  }

  // The sheet, under one mark: the six scores, the guard and initiative with
  // what makes them up, what the jewellery worn does.
  private sheet(): HTMLElement[] {
    const s = this.view.me?.sheet;
    if (!s) return [];
    const toggle = h("button", { type: "button", class: "quiet pack-toggle", "aria-expanded": String(this.sheetOpen) }, `${this.sheetOpen ? "▾" : "▸"} sheet`);
    toggle.addEventListener("click", () => {
      this.sheetOpen = !this.sheetOpen;
      if (this.sheetOpen) this.packOpen = false;
      this.els.sheet.replaceChildren(...this.sheet());
      this.els.pack.replaceChildren(...this.pack());
    });
    if (!this.sheetOpen || this.view.over) return [toggle];
    return [toggle, h("div", { class: "run-sheet" },
      h("div", { class: "stats" }, ...s.scores.map((a) => h("div", { class: "stat", title: SCORE_SAYS[a.name] ?? "" },
        h("div", { class: "k" }, a.name.slice(0, 3).toUpperCase()), h("div", { class: "s" }, String(a.score)), h("div", { class: `m ${modClass(a.mod)}` }, signed(a.mod))))),
      h("div", { class: "tallies" },
        tally("guard", String(s.guard), "what all you wear takes off a blow that lands", s.guard_parts),
        tally("initiative", signed(s.initiative), "what you add to the roll for who goes first", s.initiative_parts)),
      ...(s.worn?.length ? [h("ul", { class: "worn-list" }, ...s.worn.map((w) => h("li", null, h("span", { class: `iname${w.rarity ? ` r-${w.rarity.replace(" ", "-")}` : ""}` }, w.name), h("div", { class: "worn-does" }, w.does))))] : []))];
  }

  // Strike, the workings, wait: a blow or an aimed working at the foe chosen.
  private moves(): HTMLElement[] {
    const me = this.view.me;
    if (!me || this.view.over) return [];
    const fighting = (this.view.foes ?? []).length > 0;
    const held = me.carrying.find((i) => i.equipped === "main" && i.weapon);
    // What each move adds to land and what it harms for, side by side: the dice
    // alone made a fine blade on a weak arm look the better (the user, 2026-11-30).
    const dice = me.strike?.dice ?? (held?.fights ? firstPart(held.fights) : "");
    const strike = h("button", { type: "button", class: "primary strike", title: held ? `a blow with ${held.name}, at the foe chosen` : "a blow with your bare hands, at the foe chosen" },
      h("span", { class: "sname" }, "Strike", landing(me.strike?.lands)), h("span", { class: "swith" }, `${held ? held.name : "bare hands"}${dice ? ` · ${dice}` : ""}${me.strike?.arrows != null ? ` · ${me.strike.arrows} arrows` : ""}`)) as HTMLButtonElement;
    strike.disabled = !fighting || !this.target;
    this.lit(strike, me.strike?.runs_on, me.strike?.met_with ?? "dexterity");
    strike.addEventListener("click", () => this.target && void this.act(() => this.hooks.bridge.runAct({ do: "blow", at: this.target! }), "roll", undefined, this.target));
    const wait = h("button", { type: "button", class: "quiet wait", title: "let your turn go by" }, "Wait") as HTMLButtonElement;
    wait.disabled = !fighting;
    wait.addEventListener("click", () => void this.act(() => this.hooks.bridge.runAct({ do: "wait" }), "pass_turn"));
    return [strike, ...me.workings.map((w) => this.working(w, fighting)), wait];
  }

  private working(w: RunWorking, fighting: boolean): HTMLElement {
    const pips = h("span", { class: "pips" }, ...Array.from({ length: Math.min(w.of, 8) }, (_, i) => h("i", { class: i < w.left ? "full" : "" })));
    const dice = harm(w);
    const b = h("button", { type: "button", class: `working ${w.aimed ? "aimed" : "self"}` },
      h("span", { class: "wname" }, w.name, w.aimed ? landing(w.lands) : null),
      h("span", { class: "wfoot" }, pips, dice ? h("span", { class: "wdice" }, dice) : null,
        w.stock != null ? h("span", { class: `wstock${w.stock ? "" : " none"}`, title: `${w.stock} left of what it spends` }, `×${w.stock}`) : null)) as HTMLButtonElement;
    b.disabled = w.left <= 0 || w.stock === 0 || (w.aimed && (!fighting || !this.target));
    this.lit(b, w.runs_on, w.aimed ? w.met_with ?? "dexterity" : undefined);
    b.addEventListener("click", () => {
      const at = w.aimed ? this.target ?? undefined : undefined;
      void this.act(() => this.hooks.bridge.runAct(at ? { do: "working", ability: w.name, at } : { do: "working", ability: w.name }), "use_ability", undefined, at ?? null);
    });
    const left = w.left <= 0 ? "none left until you rest" : `${w.left} of ${w.of} left until you rest`;
    return hoverCard(b, workingCard(w.name, w, w.aimed, left, w.what), "above");
  }

  // What the player carries, food first, then what they wear and hold: under one mark, opened on a click.
  private pack(): HTMLElement[] {
    const items = [...(this.view.me?.carrying ?? [])].sort((a, b) => rank(a) - rank(b));
    const toggle = h("button", { type: "button", class: "quiet pack-toggle", "aria-expanded": String(this.packOpen) }, `${this.packOpen ? "▾" : "▸"} carried (${items.length})`);
    toggle.addEventListener("click", () => {
      this.packOpen = !this.packOpen;
      // One fold open at a time: the bar stays short enough to leave the log in view.
      if (this.packOpen) this.sheetOpen = false;
      this.els.pack.replaceChildren(...this.pack());
      this.els.sheet.replaceChildren(...this.sheet());
    });
    if (!this.packOpen || this.view.over) return [toggle];
    return [toggle, h("div", { class: "pack-list" }, ...items.map((i) => {
      const acts = i.can.map((d) => {
        const b = h("button", { type: "button", class: d === "drop" ? "quiet" : "" }, DOES[d]) as HTMLButtonElement;
        b.disabled = this.busy;
        b.addEventListener("click", () => void this.act(() => this.hooks.bridge.runItem(i.ref, d), `item:${d}`, i));
        return b;
      });
      return h("div", { class: "pack-row" },
        h("span", { class: "iwho" }, h("span", { class: `iname${i.rarity ? ` r-${i.rarity.replace(" ", "-")}` : ""}` }, i.name), fightChips(i.fights)),
        i.equipped ? h("span", { class: "worn" }, WORN[i.equipped] ?? i.equipped) : null,
        i.heals ? h("span", { class: "heals" }, `heals ${i.heals}`) : null,
        h("span", { class: "acts" }, ...acts));
    }))];
  }

  // The ways out besides pausing: giving the run up; and going up into the
  // world above with the character at any time, a member's (shown to
  // everyone, leading anyone else to what members get: the user,
  // 2026-12-02). At a pedlar's camp anyone goes up for nothing (afterFight).
  private ways(): HTMLElement[] {
    const v = this.view;
    if (v.over || v.gone || !v.me || v.start) return [];
    const out: HTMLElement[] = [];
    if (!(v.camp && !v.fight)) {
      const up = h("button", { type: "button", class: "member up", title: v.member
        ? `Leave the Deep now, fight or no fight: ${v.me.name} goes up into the world above as they are, with all they carry`
        : "Members leave the Deep at any time, with all they carry. Anyone may at a pedlar's camp." }, v.member ? "Go up now" : "Go up now · members") as HTMLButtonElement;
      up.addEventListener("click", () => void (v.member ? this.goUp() : this.hooks.bridge.supporters()));
      out.push(up);
    }
    const give = h("button", { type: "button", class: "quiet", title: "give the run up: it ends here" }, "abandon") as HTMLButtonElement;
    let sure = false;
    give.addEventListener("click", async () => {
      if (this.busy) return;
      if (!sure) {
        sure = true;
        give.textContent = "give it up?";
        return;
      }
      give.disabled = true;
      const out = await this.hooks.bridge.runAbandon();
      if (!out || out.error) {
        give.disabled = false;
        this.els.err.textContent = out?.error ?? "The world server is not answering.";
        return;
      }
      this.view = out.run ?? { ...this.view, over: true, abandoned: true };
      this.draw();
    });
    out.push(give);
    return out;
  }

  // Up into the world above (POST /dungeon/leave), asking first what the
  // server says must be asked: whether to replace someone in a guest's
  // story, or which of an account's playthroughs, all kept, to replace.
  // Gone up, their story is played next.
  private async goUp(choice: { replace?: string; confirm?: boolean } = {}): Promise<void> {
    if (this.busy) return;
    this.els.err.textContent = "";
    const me = this.view.me?.name ?? "They";
    const out = await this.hooks.bridge.runLeave(choice);
    if (!out) return void (this.els.err.textContent = "The world server is not answering.");
    if (out.left) {
      await this.close();
      return this.hooks.up();
    }
    if (out.confirm && out.replaces) {
      const was = out.replaces;
      return this.ask(`${was.name} is in your story`,
        `${was.name} (${[was.calling, `level ${was.level}`].filter(Boolean).join(", ")}) would be gone for good, and ${me} would take their place, in a world made anew.`,
        [ this.button(`Bring ${me} up`, "primary", () => this.goUp({ confirm: true })) ]);
    }
    if (out.full && out.runs) {
      const rows = out.runs.map((r) => this.button(r.character ? `${r.character.name}${r.character.calling ? ` · ${r.character.calling}` : ""} · level ${r.character.level}` : "nobody yet",
        "way", () => this.goUp({ replace: r.run })));
      return this.ask("Your runs are all kept",
        `Choose the one ${me} takes the place of. It goes for good, its world with it.`,
        out.membership ? [ this.button("Members keep 20", "member", () => void this.hooks.bridge.supporters()) ] : [], rows);
    }
    this.els.err.textContent = out.error ?? "";
    if (out.membership) void this.hooks.bridge.supporters();
  }

  private button(label: string, cls: string, go: () => void | Promise<void>): HTMLButtonElement {
    const b = h("button", { type: "button", class: cls }, label) as HTMLButtonElement;
    b.addEventListener("click", () => {
      this.host.querySelector(".run-ask")?.remove();
      void go();
    });
    return b;
  }

  // The rules over the run, put away with a click or Esc.
  private help(): void {
    if (this.host.querySelector(".run-help")) return;
    const close = h("button", { type: "button", class: "quiet" }, "back to the run");
    const box = h("div", { class: "run-help" }, h("div", { class: "body help-text" },
      h("div", { class: "row end" }, close), ...rulesView()));
    const done = () => {
      box.remove();
      document.removeEventListener("keydown", esc);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") done(); };
    close.addEventListener("click", done);
    document.addEventListener("keydown", esc);
    this.host.querySelector(".run")!.append(box);
  }

  // A question over the run, its answers below; staying puts it away.
  private ask(title: string, text: string, answers: HTMLElement[], choices: HTMLElement[] = []): void {
    this.host.querySelector(".run-ask")?.remove();
    const stay = h("button", { type: "button", class: "quiet" }, "stay");
    const box = h("div", { class: "run-ask creation" },
      h("div", { class: "head" }, h("div", { class: "title" }, title), h("div", { class: "rule" })),
      h("p", { class: "lede" }, text),
      choices.length ? h("div", { class: "ways" }, ...choices) : null,
      h("div", { class: "row end" }, stay, ...answers));
    stay.addEventListener("click", () => box.remove());
    this.host.querySelector(".run")!.append(box);
  }

  // Once the fight is done: what lies here to take, and the way down; at a
  // pedlar's camp, the way up for anyone.
  private afterFight(): HTMLElement[] {
    const v = this.view;
    if ((v.foes ?? []).length || v.over || !v.me) return [];
    const loot = v.loot ?? [];
    const rows = loot.map((i) => {
      const take = h("button", { type: "button" }, "Take") as HTMLButtonElement;
      take.addEventListener("click", () => void this.act(() => this.hooks.bridge.runTake(i.ref), "take"));
      return h("div", { class: "loot-row" },
        h("span", { class: "iwho" }, h("span", { class: `iname${i.rarity ? ` r-${i.rarity.replace(" ", "-")}` : ""}` }, i.name), fightChips(i.fights)),
        i.heals ? h("span", { class: "heals" }, `heals ${i.heals}`) : null, take);
    });
    // At a pedlar's camp anyone may go up into the world: beside the way down.
    const upHere = v.camp && !v.fight && !v.start ? this.button(`Leave the Deep with ${v.me.name}`, "", () => this.goUp()) : null;
    upHere?.setAttribute("title", `Up into the world above, here at the pedlar's camp: ${v.me.name} goes as they are, with all they carry, and the run ends there`);
    const all = loot.length > 1 ? h("button", { type: "button", class: "quiet" }, "take everything") as HTMLButtonElement : null;
    all?.addEventListener("click", () => void this.takeAll());
    const coins = v.me.coins;
    const wares = (v.pedlar ?? []).map((i) => {
      const buy = h("button", { type: "button" }, `Buy · ${i.price}`) as HTMLButtonElement;
      buy.disabled = this.busy || i.price > coins;
      if (i.price > coins) buy.title = `${i.price - coins} coin short`;
      buy.addEventListener("click", () => void this.act(() => this.hooks.bridge.runItem(i.ref, "buy"), "item:buy", { ref: i.ref, name: i.name, can: [] }));
      return h("div", { class: "loot-row" },
        h("span", { class: "iwho" }, h("span", { class: `iname${i.rarity ? ` r-${i.rarity.replace(" ", "-")}` : ""}` }, i.left && i.left > 1 ? `${i.name} ×${i.left}` : i.name), fightChips(i.fights)),
        i.heals ? h("span", { class: "heals" }, `heals ${i.heals}`) : null, buy);
    });
    const down = h("button", { type: "button", class: "primary go" }, v.floor > 0 ? "Go down" : "Into the Deep") as HTMLButtonElement;
    down.disabled = !v.can_descend && v.floor > 0;
    down.addEventListener("click", () => void this.act(() => (this.view.floor > 0 ? this.hooks.bridge.runDescend() : this.hooks.bridge.runBegin()), "descend"));
    return [
      ...(wares.length ? [h("h3", null, "The pedlar"), scrolled(h("div", { class: "loot" }, ...wares))] : []),
      ...(loot.length ? [h("h3", null, "What lies here"), scrolled(h("div", { class: "loot" }, ...rows))] : []),
      h("div", { class: "row end" }, all, upHere, down),
    ];
  }

  // ── moves ──────────────────────────────────────────────────────────────

  private async act(go: () => Promise<RunAnswer>, as: string, item?: RunItem, at?: string | null): Promise<void> {
    if (this.busy) return;
    this.setBusy(true);
    this.stage.hurry = false;
    this.light();
    this.els.err.textContent = "";
    const out = await go().catch((e) => ({ error: String(e?.message ?? e) }) as RunAnswer);
    if (!out || out.error) {
      this.els.err.textContent = out?.error ?? "The world server is not answering.";
      if (out?.run) this.view = out.run;
      this.setBusy(false);
      return this.draw();
    }
    if (as === "descend") {
      // The new floor drawn first, as it stood before the band's first blows, so they fall on someone seen.
      if (out.run) {
        this.view = unstruck(out.run, out);
        this.draw();
      }
      this.floorBegins(out);
    }
    else this.tell(as, out, item, at);
    await this.receipts.done();
    await Promise.all([...rising]);
    if (out.run) this.view = out.run;
    this.reader.you = this.view.me?.name;
    this.setBusy(false);
    this.draw();
    // A floor cleared with a new level waiting: its choices, once, by themselves.
    if (!(this.view.foes ?? []).length && this.view.me?.level_up && this.askedLevel !== this.view.floor) {
      this.askedLevel = this.view.floor;
      void this.levelUp();
    }
  }

  private async takeAll(): Promise<void> {
    for (const i of [...(this.view.loot ?? [])]) {
      await this.act(() => this.hooks.bridge.runTake(i.ref), "take");
      if (this.els.err.textContent) return;
    }
  }

  // What a move did, as the story's receipts show a tool's answer.
  private tell(as: string, out: RunAnswer, item?: RunItem, at?: string | null): void {
    const me = this.view.me?.name ?? "";
    const rs: Receipt[] = [];
    if (as.startsWith("item:")) {
      const does = as.slice(5) as ItemDoes;
      if (out.used_up) rs.push({ kind: "item", name: String(out.used_up), gained: false, party: does === "drink" ? "drunk" : "eaten" });
      const [, amount, hp] = String(out.healed ?? "").match(/^(\d+) \(([^)]+)\)/) ?? [];
      if (amount) rs.push({ kind: "hurt", who: me, you: true, amount: -Number(amount), hp, down: false, turnsOnYou: false });
      // The blows that came first, and a death they brought.
      rs.push(...this.reader.receipts("then", {}, { struck_first: out.struck_first, fell: out.fell, died: out.died }));
      if (does === "drop") rs.push({ kind: "item", name: item?.name ?? "", gained: false, party: "the floor" });
      else if (does === "buy") {
        rs.push({ kind: "item", name: String(out.bought ?? item?.name ?? ""), gained: true, party: "the pedlar" });
        rs.push({ kind: "coins", delta: -Number(out.coins), party: "the pedlar", towardDebts: false });
      }
      else if (does === "wield" || does === "wear" || does === "take_off") rs.push({ kind: "blows", blows: [{ text: `${does === "take_off" ? "Took off" : does === "wear" ? "Put on" : "Took up"} ${out.item ?? item?.name ?? ""}`, hit: false }] });
    } else if (as === "take") {
      if (out.taken) rs.push({ kind: "item", name: String(out.taken), gained: true, party: "the floor" });
    } else {
      if (as === "pass_turn") rs.push({ kind: "blows", blows: [{ text: `${me} lets the turn go by`, hit: false }] });
      rs.push(...this.reader.receipts(as, {}, out));
    }
    // The move and what the foes did after it gathered apart: lines of theirs never ride on the move's beat.
    this.play(rs, out, at);
    const after: Receipt[] = out.then ? this.reader.receipts("then", {}, out.then) : [];
    if (out.coins_found) after.push({ kind: "coins", delta: Number(out.coins_found), party: "what the fallen carried", towardDebts: false });
    this.play(after);
  }

  // Receipts into the log, the fight's beats onto the stage in their turn,
  // each with where its outcome falls.
  private play(rs: Receipt[], out?: RunAnswer, at?: string | null): void {
    for (const step of gather(this.byRolls(rs))) {
      if ("receipt" in step) {
        this.receipts.add(this.els.log, step.receipt);
        continue;
      }
      const b = step.beat;
      if (b.kind === "theirs") b.then = () => this.landed(b.turn);
      else if (b.kind === "mine" && out) b.then = () => this.mine(out, at);
      else if (b.kind === "worked" && out) b.then = () => this.mine(out, null);
      const id = `beat${++this.beats}`;
      this.cues.set(id, () => this.stage.play(b));
      this.receipts.add(this.els.log, { kind: "cue", id });
    }
  }

  // A new round's order as the run says it: each by their first name and
  // their roll, the player as "you", so two turns running read as the dice.
  private byRolls(rs: Receipt[]): Receipt[] {
    const me = this.view.me?.name;
    return rs.map((r) => r.kind !== "round" ? r : { ...r, order: r.order.split(", ").map((one) => {
      const m = one.replace(/ \(person:\d+\)/, "").replace(/ \((gone|stunned)\)$/, "").match(/^(.*) (-?\d+)$/);
      if (!m) return one;
      return `${m[1] === me ? "you" : m[1].split(" ")[0]} ${m[2]}`;
    }).join(" · ") });
  }

  // Down a floor (or into the first): the log begins anew, the floor named,
  // and the band falls on the player, those quicker striking at once.
  private floorBegins(out: RunAnswer): void {
    const n = Number(out.floor ?? 0);
    const { screen, particles } = this.hooks;
    this.els.log.replaceChildren(h("div", { class: "floor-break" }, `✦ the ${ordinal(n)} floor ✦`));
    if (out.camp) {
      screen.banner(`${ordinal(n).toUpperCase()} FLOOR`, "a camp: you rest");
      this.receipts.add(this.els.log, { kind: "blows", blows: [{ text: `You rest: ${out.camp}`, hit: false }] });
      if (out.pedlar) this.receipts.add(this.els.log, { kind: "blows", blows: [{ text: "A pedlar has set out their wares", hit: false }] });
      return;
    }
    screen.banner(`${ordinal(n).toUpperCase()} FLOOR`, out.keeper ? "a keeper waits here" : "they fall on you");
    if (Array.isArray(out.band) && out.band.length) {
      screen.fightBegins(() => particles.burst(window.innerWidth / 2, window.innerHeight / 3,
        { count: 60, colors: ["#fff3c4", "#ffb35c", "#ff6a3d", "#ffffff"], speed: 8, gravity: 0.18, spread: Math.PI * 2 }));
      const who = out.band.map((c: RunFoe) => `${c.name}${c.legend ? ", a legend of this world," : ""} (level ${c.level}${c.calling ? `, ${c.calling}` : c.trade ? `, ${c.trade}` : ""})`);
      this.receipts.add(this.els.log, { kind: "blows", blows: [{ text: `Here: ${who.join("; ")}`, hit: false }] });
      // The floor's name and the blades have their moment, then clear for the first blow.
      this.cues.set("arrived", async () => {
        if (screen.mode === "off") return;
        await sleep(1700);
        document.querySelector("#banner .card")?.remove();
      });
      this.receipts.add(this.els.log, { kind: "cue", id: "arrived" });
    }
    this.play(this.reader.receipts("then", {}, { ...out, turn: out.fight }));
  }

  private landed(t: FoeTurn): void {
    const card = (ref?: string) => (ref ? this.els.foes.querySelector<HTMLElement>(`.foe[data-ref="${ref}"]`) : null);
    const still = this.hooks.screen.mode === "off";
    const by = card(t.by);
    if (by && !still) by.animate([{ transform: "none" }, { transform: "translateY(6px) scale(1.02)" }, { transform: "none" }], { duration: 380, easing: "ease-out" });
    const at = t.you ? this.host.querySelector<HTMLElement>(".run-me") : card(t.at);
    if (t.hp) {
      if (t.you) this.hpTo(`${t.hp[0]}/${t.hp[1]}`);
      else if (at) this.foeHp(at, t.hp);
    }
    if (!at) return;
    const helps = t.working && (t.verb_kind === "buff" || t.verb_kind === "utility" || t.healed);
    const mark = !t.landed ? ["miss", "miss"] : t.held === false ? ["no hold", "miss"]
      : t.damage != null && !t.healed ? (t.damage > 0 ? [`−${t.damage}`, "hurt"] : ["guarded", "miss"])
      : t.healed && t.damage ? [`+${t.damage}`, "heal"]
      : [t.with ?? "", helps ? "help" : "laid"];
    float(at, mark[0], mark[1], still);
    // Something that takes a turn or holds the player is told large: it changes what they can do.
    if (t.you && t.landed && t.held !== false && !helps && t.damage == null && (t.verb_kind === "control" || t.verb_kind === "debuff")) {
      this.hooks.screen.banner((t.with ?? "").toUpperCase(), t.laid ?? `${t.who}'s working holds you`, "hurt");
    }
  }

  // What the player's own blow or working did, where it fell: a number off
  // the foe it was at (their bar to where the run says they stand), or on
  // the player for what they worked on themselves.
  private mine(out: RunAnswer, at?: string | null): void {
    const still = this.hooks.screen.mode === "off";
    const roll = out.roll && typeof out.roll === "object" ? out.roll : out;
    const card = at ? this.els.foes.querySelector<HTMLElement>(`.foe[data-ref="${at}"]`) : this.host.querySelector<HTMLElement>(".run-me");
    if (!card) return;
    const landed = roll.success !== false;
    const dmg = out.damage != null ? Number(out.damage) : null;
    float(card, !landed ? "miss" : dmg != null && at ? (dmg > 0 ? `−${dmg}` : "guarded") : dmg != null ? `+${dmg}` : String(out.ability ?? ""),
      !landed ? "miss" : dmg != null && at ? (dmg > 0 ? "hurt" : "miss") : at ? "laid" : "help", still);
    const foe = at && out.run?.foes?.find((f: RunFoe) => f.ref === at);
    if (foe) this.foeHp(card, foe.hp);
    // A foe turned on their own: the blow shown where it fell, on another or on themselves.
    const struck = out.struck as { at: string; damage: number; hp: [number, number] } | undefined;
    const hit = struck && this.els.foes.querySelector<HTMLElement>(`.foe[data-ref="${struck.at}"]`);
    if (struck && hit) {
      float(hit, struck.damage > 0 ? `−${struck.damage}` : "guarded", struck.damage > 0 ? "hurt" : "miss", still);
      this.foeHp(hit, struck.hp);
    }
  }

  private foeHp(card: HTMLElement, hp: [number, number]): void {
    const b = card.querySelector<HTMLElement>(".bar");
    if (b) setBar(b, hp[0], hp[1]);
    const n = card.querySelector(".num");
    if (n) n.textContent = `${hp[0]}/${hp[1]}`;
  }

  private async levelUp(): Promise<void> {
    await chooseLevel(document.querySelector<HTMLElement>("#creation")!, {
      bridge: this.hooks.bridge, particles: this.hooks.particles, screen: this.hooks.screen,
      chosen: async () => {
        const now = await this.hooks.bridge.runView();
        if (now && !("error" in now)) {
          this.view = now;
          this.draw();
        }
      },
    });
  }

  // The character dead: the floor they fell on, and another run, or the menu.
  private over(): void {
    if (this.host.querySelector(".run-over")) return;
    const v = this.view;
    const err = h("p", { class: "err" });
    const again = h("button", { type: "button", class: "primary go" }, "Another run") as HTMLButtonElement;
    again.addEventListener("click", async () => {
      again.disabled = true;
      const out = await this.hooks.bridge.runAgain();
      if (!out || out.error) {
        again.disabled = false;
        err.textContent = out?.error ?? "The world server is not answering.";
        return;
      }
      await this.close();
      this.hooks.again(out.run ?? { floor: 0, make_character: true });
    });
    const menu = h("button", { type: "button", class: "quiet" }, "back to the menu");
    menu.addEventListener("click", () => this.hooks.leave());
    const name = v.me?.name ?? "They";
    // A member brings even the fallen up into the world; shown to everyone.
    const up = !v.abandoned && v.me ? this.button(v.member ? `Bring ${name} up anyway` : `Bring ${name} up anyway · members`, "member",
      () => (v.member ? this.goUp() : void this.hooks.bridge.supporters())) : null;
    // Free play's runs today: none left, and another waits for tomorrow.
    const none = v.runs_left === 0;
    if (none) {
      again.disabled = true;
      again.textContent = "No runs left today";
    }
    const more = none ? this.button("Run without a limit · members", "member", () => void this.hooks.bridge.supporters()) : null;
    const box = h("div", { class: "run-over creation" },
      h("div", { class: "head" }, h("div", { class: "title" }, v.abandoned ? `${name} gave the run up` : `${name} fell`), h("div", { class: "rule" }),
        h("div", { class: "note" }, `on the ${ordinal(v.floor)} floor of the Deep${v.me ? `, at level ${v.me.level}` : ""}`)),
      h("p", { class: "lede" }, v.abandoned ? "The run ends here. Whoever they were down here stays here: the world above goes on as it was."
        : "One life to a run. Whoever fell here fell only here: the world above goes on as it was."),
      v.runs_left != null ? h("p", { class: "note" }, none ? "Free play runs five a day; more at midnight UTC." : `${v.runs_left} run${v.runs_left === 1 ? "" : "s"} left today.`) : null,
      h("div", { class: "row end" }, err, menu, up, more, again));
    this.host.querySelector(".run")!.append(box);
    if (this.hooks.screen.mode !== "off") box.animate([{ opacity: 0, filter: "grayscale(1) brightness(0.4)" }, { opacity: 1, filter: "none" }], { duration: 900, easing: "ease-out" });
  }

  private async close(): Promise<void> {
    const run = this.host.querySelector<HTMLElement>(".run");
    if (run && this.hooks.screen.mode !== "off") await settled(run.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-in", fill: "forwards" }));
    this.host.hidden = true;
    this.host.replaceChildren();
  }

  private setBusy(on: boolean): void {
    this.busy = on;
    this.host.classList.toggle("busy", on);
    for (const b of this.host.querySelectorAll<HTMLButtonElement>(".run-bar button, .run-after button, .run-foes button")) {
      if (on && !b.classList.contains("pack-toggle")) b.disabled = true;
    }
  }

  // The player's health and coin as the receipts move them, before the run is drawn again.
  private hpTo(hp: string): void {
    const [now, of] = hp.split("/").map(Number);
    const el = this.host.querySelector(".run-me .bar");
    if (!el || !of) return;
    setBar(el as HTMLElement, now, of);
    const num = this.host.querySelector(".run-hp");
    if (num) num.textContent = hp;
  }

  private coinsBy(d: number): void {
    const el = this.host.querySelector(".run-coins");
    if (el && this.view.me) el.textContent = `${this.view.me.coins + d} coin`;
  }
}

const WORN: Record<string, string> = { main: "in hand", off: "in the other hand", overshirt: "worn", helmet: "worn", pants: "worn", boots: "worn", gloves: "worn", neck: "worn", ring: "worn", cloak: "worn" };

// The run as it stood before the foes' blows in `out` (a floor's band falling
// on the player): the player's health given back what those took.
function unstruck(v: RunView, out: RunAnswer): RunView {
  const events: FoeTurn[] = Array.isArray(out.events) ? out.events : [];
  const took = events.filter((e) => e.you && e.landed && !e.healed).reduce((n, e) => n + Math.max(0, e.damage ?? 0), 0);
  if (!v.me || !took) return v;
  return { ...v, me: { ...v.me, hp: [Math.min(v.me.hp[1], v.me.hp[0] + took), v.me.hp[1]] } };
}

// Food and drink first, for a hurry; then what is worn and held; then the rest.
function rank(i: RunItem): number {
  if (i.heals) return 0;
  if (i.equipped) return 1;
  if (i.weapon) return 2;
  return i.can.some((d) => d === "wear" || d === "wield") ? 3 : 4;
}

function bar(now: number, of: number, you = false): HTMLElement {
  const b = h("div", { class: `bar hp${you ? " you" : ""}` }, h("div", { class: "lag" }), h("div", { class: "fill" }));
  setBar(b, now, of);
  return b;
}

function setBar(b: HTMLElement, now: number, of: number): void {
  const pct = `${Math.max(0, Math.min(100, (100 * now) / Math.max(1, of)))}%`;
  for (const part of b.querySelectorAll<HTMLElement>(".lag, .fill")) part.style.width = pct;
  b.classList.toggle("low", now > 0 && now <= of / 4);
}

// What is at work on someone, marked by its kind.
const AW_GLYPH: Record<string, string> = { buff: "▲", debuff: "▼", control: "⛓", damage: "☠" };

// A foe's six scores as near as the player's Intelligence can tell them,
// each coloured by what it would add to a roll; how good a read it is on a hover.
function readScores(r?: FoeRead): HTMLElement | null {
  if (!r?.scores?.length) return null;
  return h("div", { class: "fstats", title: `${r.eye ? `a ${r.eye} read` : "a read"}: as near as your Intelligence can tell` },
    ...r.scores.map((sc) => {
      const mid = Math.round((sc.lo + sc.hi) / 2);
      return h("span", { class: "g", "data-score": sc.name }, h("span", { class: "k" }, abbr(sc.name)),
        h("span", { class: `v ${modClass(Math.floor((mid - 10) / 2))}` }, sc.lo === sc.hi ? String(sc.lo) : `${sc.lo}–${sc.hi}`));
    }));
}

// A working on a hover, as the level-up card has it (the user, 2026-12-01:
// that one reads better): name and a note, chips, what it does, what it asks
// and what a 1 brings, and how the world tells it. The same words for a
// foe's as for the player's own.
function workingCard(name: string, w: WorkingFacts, aimed: boolean, note?: string | null, told?: string): HTMLElement {
  return h("div", { class: "wcard first" }, ...card(name, w, { note, what: told, aimed }));
}

// Something with a card that shows while the pointer is on it or it has focus.
// It is placed on the window itself, so no scrolling part of the floor cuts it off.
function hoverCard(el: HTMLElement, card: HTMLElement, where: "above" | "below"): HTMLElement {
  const host = h("span", { class: `has-card ${where}` }, el, card);
  const place = () => {
    card.style.visibility = "hidden";
    requestAnimationFrame(() => {
    card.style.visibility = "";
    const r = el.getBoundingClientRect();
    const w = card.offsetWidth, ht = card.offsetHeight;
    if (!w) return;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const below = r.bottom + 6, above = r.top - ht - 8;
    const top = where === "below" ? (below + ht <= window.innerHeight - 8 ? below : Math.max(8, above)) : (above >= 8 ? above : Math.min(below, window.innerHeight - ht - 8));
    Object.assign(card.style, { left: `${left}px`, top: `${top}px` });
    });
  };
  host.addEventListener("mouseenter", place);
  host.addEventListener("focusin", place);
  return host;
}

// A list kept short, with no scrollbar to say there is more of it: a faint
// arrow below while there is (the user, 2026-12-02), which scrolls it on a click.
function scrolled(list: HTMLElement): HTMLElement {
  const more = h("button", { type: "button", class: "more", tabindex: "-1", title: "more below", "aria-hidden": "true" }, "▾");
  more.addEventListener("click", () => list.scrollBy({ top: list.clientHeight * 0.8, behavior: "smooth" }));
  const look = () => more.classList.toggle("on", list.scrollTop + list.clientHeight < list.scrollHeight - 2);
  list.addEventListener("scroll", look, { passive: true });
  new ResizeObserver(look).observe(list);
  requestAnimationFrame(look);
  return h("div", { class: "loot-wrap" }, list, more);
}

// Marks still rising: the run is drawn again once they are gone.
const rising = new Set<Promise<void>>();

// How loud an outcome is told where it fell, by how much it changes the
// player's lot: 3 the whole floor too (a banner: something holds the player);
// 2 a large number, the card jolted and lit; 1 a small mark. The stage has
// told each already; this says where.
const LOUD: Record<string, number> = { hurt: 2, heal: 2, laid: 1, help: 1, miss: 1 };

function float(on: HTMLElement, text: string, kind: string, still: boolean): void {
  if (!text) return;
  const loud = LOUD[kind] ?? 1;
  const f = h("span", { class: `float ${kind} t${loud}` }, text);
  on.append(f);
  if (still) { setTimeout(() => f.remove(), 1200); return; }
  if (loud >= 2) {
    on.animate([{ transform: "none", boxShadow: `0 0 0 1px ${kind === "heal" ? "#66db6a" : "#ff6b5c"}, 0 0 30px ${kind === "heal" ? "rgba(102,219,106,0.45)" : "rgba(255,107,92,0.5)"}` },
      { transform: "translateX(-5px)", offset: 0.2 }, { transform: "translateX(4px)", offset: 0.45 }, { transform: "none", boxShadow: "none" }], { duration: 480, easing: "ease-out" });
  }
  const gone: Promise<void> = settled(f.animate([{ opacity: 0, transform: "translate(-50%, 6px) scale(0.8)" }, { opacity: 1, transform: "translate(-50%, -10px) scale(1.15)", offset: 0.2 },
    { opacity: 1, transform: "translate(-50%, -22px) scale(1)", offset: 0.7 }, { opacity: 0, transform: "translate(-50%, -34px)" }], { duration: 1000, easing: "ease-out", fill: "forwards" })).then(() => { f.remove(); rising.delete(gone); });
  rising.add(gone);
}

// The first of a weapon's "; "-parted line: what it deals.
// What a move adds to its roll to land, as a small mark beside its name.
function landing(n?: number): HTMLElement | null {
  return n == null ? null : h("span", { class: `land ${modClass(n)}`, title: `adds ${signed(n)} to its roll to land` }, signed(n));
}

function firstPart(fights: string): string {
  return fights.split("; ")[0];
}

// What a score is known to do here, said once for someone new.
const SCORE_SAYS: Record<string, string> = {
  dexterity: "Dexterity: getting out of the way of most blows and workings, and who goes first",
  intelligence: "Intelligence: reading foes; at 14 or more you can tell their calling and all they can do",
};

export function ordinal(n: number): string {
  const tens = n % 100;
  const end = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${end}`;
}

function fill(el: HTMLElement, ...kids: (Node | string | null | undefined | false)[]): void {
  el.replaceChildren();
  append(el, ...kids);
}
