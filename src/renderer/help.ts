import type { Fx, Settings, Speed } from "../core/bridge.ts";
import type { Stance } from "../core/protocol.ts";
import { h } from "./dom.ts";

// The help tab: how to play, how a roll and a fight go, what each score is
// for, the Deep; then the window's settings and what the colours in the
// story mean. Its words are here, apart from the panels, to be written and
// rewritten, and held to the rules as the server keeps them (rewritten
// 2026-12-02: the user, "explain combat's atomics and what each stat does").

const SPEEDS: [Speed, string][] = [["slow", "slow"], ["normal", "normal"], ["fast", "fast"], ["off", "at once"]];
const MOTION: [Fx, string][] = [["full", "full"], ["calm", "calm"], ["off", "still"]];

// What each score is for, as the rules use it.
const SCORES: [string, string][] = [
  ["Strength", "blows with most weapons, and the harm they do; a grip, a shove or a pin, given or held off"],
  ["Dexterity", "blows with light blades and bows; getting out of the way of blows, shots and blasts; how soon you act in a fight"],
  ["Constitution", "your health; holding out against poison, rot and sickness"],
  ["Intelligence", "how much you read of a foe (from 14, what they can do); seeing through a trick"],
  ["Wisdom", "noticing what is hidden; holding out against fear and charm"],
  ["Charisma", "words: persuading, bargaining, being believed"],
];

// The rules, for the help tab and for a run's own help.
export function rulesView(): Node[] {
  return [
    h("h3", null, "a roll"),
    h("p", null, "Anything uncertain is a roll: a d20 and the score it runs on, against a number to beat, or against the other side's own roll (both sides roll, and a tie goes to whoever is struck). The DM adds an edge for how well the move is set up, from −2 for nonsense to +4 for a stroke of genius. A 20 doubles the harm of whatever lands; a 1 on a working that misses sets off what can go wrong with it."),
    h("h3", null, "a fight"),
    h("p", null, "Each round everyone rolls for their turn: a d20, their Dexterity, and what they hold or have at work on them. It is rolled again every round, so a quick foe can go twice running. Foes take their own turns as you act, and choose what to do as sharply as their wits allow. What you wear takes its guard off each blow that lands on you (10 at most). At a quarter of their health someone is beaten, under a tenth they are down, and at nothing dead. Someone stunned loses their next turn."),
    h("h3", null, "workings"),
    h("p", null, "Your calling's workings each have so many uses until you rest, and some a cost: health, coin, what they use up, arrows. What a working is decides what meets it: a blow, a shot or a blast is dodged with Dexterity, a struggle met with Strength, what works in the body with Constitution, on the mind with Wisdom, and a trick with Intelligence. What you wear counts only against the first four. Hover a working to see what it does."),
    h("h3", null, "your scores"),
    h("dl", { class: "help" }, ...SCORES.flatMap(([name, what]) => [h("dt", null, name), h("dd", null, what)])),
    h("p", { class: "note" }, "A score's + or − is what it adds to a roll. Each working runs on a score of its own, mostly your calling's."),
    h("h3", null, "health and lives"),
    h("p", null, "A night's rest gives back a quarter of your health, and food a little. In the story you have two lives: the first death turns the world back to before it, the second ends the run, and you may begin again."),
    h("h3", null, "the Deep"),
    h("p", null, "A run below the world, with no DM: floor after floor of the world's own people, and one life. Every third floor is a camp, with a rest and a pedlar; every fifth, a keeper and a cache. A foe beaten to a quarter tests their wits: the sharp ones run, and leave what they carry. At a camp you may leave the Deep with your character, up into your story. Free play runs five a day."),
  ];
}

export function helpView(settings: Settings, change: (patch: Partial<Settings>) => void): Node[] {
  // A setting's choices, the one in force marked; a click changes it at once.
  const choices = <T extends string | boolean>(now: T, options: [T, string][], set: (v: T) => void) =>
    h("div", { class: "choices" }, ...options.map(([v, label]) => {
      const b = h("button", { type: "button", class: v === now ? "on" : "" }, label);
      b.addEventListener("click", () => set(v));
      return b;
    }));
  const legend = h("div", { class: "legend" },
    h("span", { class: "e-person" }, "people"), h("span", { class: "e-place" }, "places"), h("span", { class: "e-thing" }, "things"),
    ...(["hostile", "guarded", "neutral", "warm", "trusting"] as Stance[]).map((s) => h("span", { class: `q-${s}` }, `“${s}”`)));
  return [
    h("h3", null, "playing"),
    h("p", null, "Type what your character does, and put what they say in \"quotes\". The DM tells what happens; the panels on the right show the world as it stands. Hover a name to see who someone is, and click a person, a thing or a ware in the scene to look closer. The little drawing under a place's name is its chart, with you in gold: hover it for what stands there, click it for every name and the roads out. What you carry opens on a click too: how it fights, and equipping it."),
    h("p", null, "Enter sends, and Shift+Enter starts a new line. Esc stops the DM, and a click on the story shows the rest of it at once."),
    ...rulesView(),
    h("h3", null, "settings"),
    h("dl", { class: "help" },
      h("dt", null, "the story"), h("dd", null, choices(settings.speed, SPEEDS, (speed) => change({ speed }))),
      h("dt", null, "movement"), h("dd", null, choices(settings.fx, MOTION, (fx) => change({ fx }))),
      h("dt", null, "dice and wounds"), h("dd", null, choices(settings.receipts, [[true, "shown"], [false, "hidden"]], (receipts) => change({ receipts })))),
    h("h3", null, "colours"), legend,
  ];
}
