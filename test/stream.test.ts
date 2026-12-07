import { test } from "node:test";
import assert from "node:assert/strict";
import { StreamReader } from "../src/core/stream.ts";
import type { GameEvent, Receipt } from "../src/core/protocol.ts";
import { textRow, toolRows } from "./helpers.ts";

const receipts = (r: StreamReader, rows: unknown[]): Receipt[] =>
  rows.flatMap((row) => r.feed(row)).flatMap((e: GameEvent) => (e.type === "receipt" ? [e.receipt] : []));

test("a failed check with foes striking back, from a real fight", () => {
  const r = new StreamReader("Gerd Ulfsson");
  const [check] = receipts(r, toolRows("roll", { ability: "charisma", dc: 11 }, {
    who: "Gerd Ulfsson", ability: "charisma", roll: 7, total: 6, dc: 11, success: false, why: "pressure Kenric",
    foes_strike: ["Kenric Wynter (person:342): 15 against your guard of 15 — hits for 3 (you are at 21/24)"],
  }));
  assert.deepEqual(check, {
    kind: "check", who: null, ability: "charisma", roll: 7, mod: -1, total: 6, against: "DC 11", success: false,
    critical: false, fumble: false, why: "pressure Kenric",
    blows: [{ text: "Kenric Wynter: 15 against your guard of 15 — hits for 3 (you are at 21/24)", hit: true }],
  });
});

test("the edge the player's own play earned stands apart from the score, and says when it made the success", () => {
  const r = new StreamReader("Ken");
  const [made, plain, blow] = receipts(r, [
    ...toolRows("roll", { ability: "charisma", dc: 15, edge: 3 }, { who: "Ken", ability: "charisma", roll: 12, total: 14, for_play: "+3", dc: 15, success: false }),
    ...toolRows("roll", { ability: "charisma", dc: 12, edge: 2 }, { who: "Ken", ability: "charisma", roll: 12, total: 15, for_play: "+2", dc: 12, success: true }),
    ...toolRows("roll", { with: "item:4", against: "person:9", edge: 1 }, {
      who: "Ken", blow: true, with: "an iron sword", runs_on: "strength", roll: 10, total: 13, for_play: "+1", against: "Hob", their_total: 12, success: true }),
  ]);
  assert.deepEqual([(made as any).mod, (made as any).edge, (made as any).turned], [-1, 3, undefined]);
  assert.deepEqual([(plain as any).edge, (plain as any).turned], [2, undefined], "it would have passed without the edge");
  assert.deepEqual([(blow as any).mod, (blow as any).edge, (blow as any).turned], [2, 1, true]);
  const [lost, theirs] = receipts(r, [
    ...toolRows("roll", { ability: "charisma", dc: 12, edge: -2 }, { who: "Ken", ability: "charisma", roll: 12, total: 11, for_play: "-2", dc: 12, success: false }),
    ...toolRows("roll", { who: "person:9", ability: "wisdom", against: "player", edge: 2 }, {
      who: "Hob", ability: "wisdom", roll: 9, total: 12, for_play: "+2", against: "Ken", their_total: 11, success: true }),
  ]);
  assert.deepEqual([(lost as any).mod, (lost as any).edge, (lost as any).turned], [1, -2, true], "nonsense cost the roll");
  assert.deepEqual([(theirs as any).who, (theirs as any).edge, (theirs as any).turned], ["Hob", 2, true]);
  const [fair, unweighed] = receipts(r, [
    ...toolRows("roll", { ability: "wisdom", dc: 12, edge: 0 }, { who: "Ken", ability: "wisdom", roll: 12, total: 13, for_play: "+0", dc: 12, success: true }),
    ...toolRows("roll", { ability: "wisdom", dc: 12 }, { who: "Ken", ability: "wisdom", roll: 12, total: 13, dc: 12, success: true }),
  ]);
  assert.deepEqual([(fair as any).edge, (fair as any).turned, (fair as any).mod], [0, undefined, 1], "an ordinary try is still weighed");
  assert.equal((unweighed as any).edge, undefined);
  assert.equal((blow as any).blow, true);
});

test("a meal paid for and eaten heals, and shows as a heal", () => {
  const r = new StreamReader("Yuno");
  const got = receipts(r, toolRows("transfer", { coins: 1, to: "person:332", fed: true }, {
    from: "Yuno", to: "Bess Ingleton", coins: 1, healed: "2 (17/30)", why: "a bowl of oats" }));
  assert.deepEqual(got.map((x) => x.kind), ["coins", "hurt"]);
  assert.deepEqual(got[1], { kind: "hurt", who: "Yuno", you: true, amount: -2, hp: "17/30", down: false, turnsOnYou: false });
});

test("modest growth past what a day gives shows nothing", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, [
    ...toolRows("award_xp", { amount: 3, modest: true }, { gained: 9, xp: 9, level: 1, modest_left_today: 1, why: "sword drill" }),
    ...toolRows("award_xp", { amount: 3, modest: true }, { gained: 0, xp: 24, modest: "a day's modest growth is spent; more comes tomorrow" }),
  ]);
  assert.deepEqual(got.map((x) => [x.kind, (x as any).gained]), [["xp", 9]]);
});

test("coins in and out, a wound dealt, a level gained, a long road", () => {
  const r = new StreamReader("Gerd Ulfsson");
  const got = receipts(r, [
    ...toolRows("transfer", { from: "person:89", to: "player", coins: 8 }, { from: "Casimir Krasnov", to: "Gerd Ulfsson", coins: 8 }),
    ...toolRows("transfer", { to: "person:84", coins: 2 }, { from: "Gerd Ulfsson", to: "Hanka Petrenko", coins: 2, toward_debts: true }),
    ...toolRows("hurt", { who: "person:341", amount: 6 }, { who: "Eastmund Fennwick", hp: "4/10", turns_on_you: true }),
    ...toolRows("award_xp", { amount: 30 }, { gained: 150, level: 2, new_level: true, why: "broke the rustlers" }),
    ...toolRows("move", { to: "place:9" }, { to: "Dubrslav", took_minutes: 240, heading: "north", stopped_on_the_road: true }),
    ...toolRows("move", { to: "place:97" }, { to: "the Common Room", took_minutes: 10 }),
  ]);
  assert.deepEqual(got.map((x) => x.kind), ["coins", "coins", "hurt", "xp", "travel", "waylaid"]);
  assert.deepEqual(got[0], { kind: "coins", delta: 8, party: "Casimir Krasnov", towardDebts: false });
  assert.deepEqual(got[1], { kind: "coins", delta: -2, party: "Hanka Petrenko", towardDebts: true });
  assert.deepEqual(got[2], { kind: "hurt", who: "Eastmund Fennwick", you: false, amount: 6, hp: "4/10", down: false, turnsOnYou: true });
  assert.equal((got[3] as any).level, 2);
});

test("refusals and errors show nothing; tool calls and text show what the DM is doing", () => {
  const r = new StreamReader("Gerd Ulfsson");
  const events = [
    ...toolRows("transfer", { coins: 25 }, { error: "Casimir Krasnov has 8 coins, not 25" }),
    textRow("The hall is quiet."),
  ].flatMap((row) => r.feed(row));
  assert.deepEqual(events, [{ type: "activity", text: "counting coins" }, { type: "activity", text: "telling it" }]);
});

test("an ability landed on its own score shows the power, then the roll made for it", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, toolRows("use_ability", { ability: "edgewright.hardened_edge", dc: 12 }, {
    ability: "Hardened Edge", uses_left: 2, runs_on: "strength",
    roll: { who: "Ken", ability: "strength", roll: 9, total: 11, dc: 12, success: false, why: "Hardened Edge" },
  }));
  assert.deepEqual(got.map((x) => x.kind), ["power", "check"]);
  assert.equal((got[1] as any).ability, "strength");
  assert.equal((got[1] as any).against, "DC 12");
});

test("a thing used up goes from the player's hands with nowhere it went", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, toolRows("transfer", { item: "item:65", used_up: true }, { used_up: "jar of pickled cabbage", by: "Ken", why: "eaten" }));
  assert.deepEqual(got, [{ kind: "item", name: "jar of pickled cabbage", gained: false, party: "used up" }]);
});

test("a character made during the turn becomes the one coins are counted for", () => {
  const r = new StreamReader(undefined);
  const got = receipts(r, [
    ...toolRows("create_character", {}, { name: "Ada Marr", class: "rogue" }),
    ...toolRows("transfer", {}, { from: "Ada Marr", to: "Bertha", coins: 3 }),
  ]);
  assert.deepEqual(got[1], { kind: "coins", delta: -3, party: "Bertha", towardDebts: false });
});

test("the dice of birth: six scores, then a reroll naming the one that changed", () => {
  const r = new StreamReader(undefined);
  const abilities = { strength: 10, dexterity: 6, constitution: 16, intelligence: 13, wisdom: 9, charisma: 10 };
  const got = receipts(r, [
    ...toolRows("roll_abilities", {}, { abilities, may_reroll_one: true }),
    ...toolRows("roll_abilities", {}, { abilities, already_rolled: "the dice have spoken; these stand" }),
    ...toolRows("reroll_stat", { ability: "dexterity" }, { ability: "dexterity", was: 6, now: 14, abilities: { ...abilities, dexterity: 14 } }),
  ]);
  assert.equal(got.length, 2, "asking again shows nothing new");
  assert.deepEqual(got[0], { kind: "abilities", scores: Object.entries(abilities).map(([name, score]) => ({ name, score })) });
  assert.deepEqual({ ...got[1], scores: undefined }, { kind: "abilities", scores: undefined, rerolled: "dexterity", was: 6 });
});

test("a score raised, a foe brought down counting itself, and a foe's working on its blow", () => {
  const r = new StreamReader("Jaron");
  const got = receipts(r, [
    ...toolRows("choose_ability", { score: "strength" }, { raised: "strength", was: 15, now: 16, highest: 21 }),
    ...toolRows("hurt", { who: "person:9", amount: 8 }, { who: "Stenric", hp: "0/14", dead: true,
      xp: { gained: 450, xp: 900, level: 3, new_level: true, why: "brought down Stenric" } }),
    ...toolRows("roll", { who: "person:9", against: "player", edge: 0 }, { who: "Vidar", blow: true, used: "Hex Bolt", runs_on: "intelligence", roll: 14, total: 17,
      for_play: "+0", against: "Jaron", their_total: 14, success: true, damage: 7, damage_dice: "2d6", damage_rolls: [3, 4], damage_sides: [6, 6] }),
  ]);
  assert.deepEqual(got[0], { kind: "raised", ability: "strength", was: 15, now: 16 });
  assert.deepEqual(got.slice(1, 3).map((x) => x.kind), ["hurt", "xp"]);
  assert.deepEqual(got[2], { kind: "xp", gained: 450, why: "brought down Stenric", level: 3 });
  const blow = got[3] as Extract<Receipt, { kind: "check" }>;
  assert.equal(blow.ability, "intelligence · Hex Bolt");
  assert.equal(blow.blow, true);
  assert.deepEqual(got[4], { kind: "dice", expr: "2d6", rolls: [3, 4], total: 7, why: "Hex Bolt · harm", sides: [6, 6] });
});

test("a roll met with anything but the dodge says what met it", () => {
  const r = new StreamReader("Ken");
  const [mind, dodge] = receipts(r, [
    ...toolRows("roll", { who: "person:9", against: "player", edge: 0 }, { who: "Hob", blow: true, used: "Dread", runs_on: "wisdom", roll: 12, total: 14, against: "Ken", their_score: "wisdom", their_total: 9, success: true }),
    ...toolRows("roll", { against: "person:9", edge: 0 }, { who: "Ken", blow: true, with: "knife", runs_on: "dexterity", roll: 12, total: 14, against: "Hob", their_score: "dexterity", their_total: 9, success: true }),
  ]);
  assert.equal((mind as any).against, "Ken's wisdom 9");
  assert.equal((dodge as any).against, "Hob 9");
});

test("a working that catches several shows one roll, one harm, and what became of each", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, toolRows("use_ability", { ability: "Cinder Storm", against: "person:9", also: ["person:8", "person:7"] }, {
    ability: "Cinder Storm", uses_left: 1, damage_dice: "3d6", damage_rolls: [4, 5, 6], damage_sides: [6, 6, 6], rolled: 15,
    roll: { who: "Ken", ability: "wisdom", roll: 15, total: 19, against: "Hob, Rosk, Ilya", success: true },
    caught: [
      { against: "Hob", ref: "person:9", their_total: 9, success: true, damage: 15 },
      { against: "Rosk", ref: "person:8", their_total: 4, success: true, damage: 12, rolled: 15, guard: 3 },
      { against: "Ilya", ref: "person:7", their_total: 20, success: false },
    ] }));
  assert.deepEqual(got.map((x) => x.kind), ["power", "check", "dice", "blows"]);
  assert.equal((got[1] as any).against, "Hob, Rosk, Ilya");
  assert.equal((got[2] as any).total, 15);
  assert.deepEqual((got[3] as any).blows, [
    { text: "Hob: hit for 15", hit: true },
    { text: "Rosk: hit for 12 (15 less 3 guard)", hit: true },
    { text: "Ilya gets clear (20)", hit: false },
  ]);
});

test("a stun and a poison show beside the blow, and poison falling shows as a wound, whatever the call", () => {
  const r = new StreamReader("Ken");
  const [power, check, stun] = receipts(r, toolRows("use_ability", { ability: "Snare", against: "person:9" }, {
    ability: "Snare", uses_left: 1, roll: { who: "Ken", ability: "wisdom", roll: 15, total: 19, against: "Hob", their_total: 9, success: true }, stun: "Hob loses their next turn" }));
  assert.deepEqual([power.kind, check.kind], ["power", "check"]);
  assert.deepEqual((stun as any).blows, [{ text: "Hob loses their next turn", hit: true }]);
  const venom = receipts(r, toolRows("use_ability", { ability: "Venom", against: "person:9" }, {
    ability: "Venom", uses_left: 1, roll: { who: "Ken", ability: "wisdom", roll: 15, total: 19, against: "Hob", their_total: 9, success: true },
    damage: 4, rolled: 12, harm_to_come: 8, damage_rolls: [12], damage_sides: [12] }));
  assert.equal((venom[2] as any).total, 12);
  assert.deepEqual((venom[3] as any).blows, [{ text: "8 more to come from it", hit: true }]);
  const fell = receipts(r, toolRows("advance_time", { minutes: 30 }, { time: "day 2", still_at_work: [
    { who: "Hob", hp: "4/20", amount: 4, why: "Venom" },
    { who: "Ken", hp: "12/30", amount: 4, why: "Venom" } ] }));
  assert.deepEqual(fell.map((x) => [x.kind, (x as any).who, (x as any).amount, (x as any).you]), [["hurt", "Hob", 4, false], ["hurt", "Ken", 4, true]]);
  const held = receipts(r, toolRows("roll", { who: "person:9", against: "player", edge: 0 }, { who: "Hob", blow: true, used: "Snare", runs_on: "wisdom", roll: 12, total: 14, against: "Ken", their_total: 9, success: true, stun: "Ken loses their next turn" }));
  assert.deepEqual((held[1] as any).blows, [{ text: "Ken loses their next turn", hit: true }]);
});

test("what a working does shows beside it, and what wears off or was readied says so, whatever the call", () => {
  const r = new StreamReader();
  const got = receipts(r, toolRows("use_ability", { ability: "Dense Skin" }, { ability: "Dense Skin", kind: "buff", uses_left: 2, does: "Ken: takes 2 more off every blow, 2 turns",
    drained: "Ken gets back 5", turn: { round: 1, braced: ["Hob readies Might: 5 more harm, 2 turns"] } }));
  assert.deepEqual((got[0] as any).blows, [{ text: "Hob readies Might: 5 more harm, 2 turns", hit: false }]);
  assert.deepEqual((got.at(-1) as any).blows, [{ text: "Ken: takes 2 more off every blow, 2 turns", hit: false }, { text: "Ken gets back 5", hit: false }]);
  const over = receipts(r, toolRows("advance_time", { minutes: 30 }, { time: "day 2", wore_off: ["Dense Skin on Ken"] }));
  assert.deepEqual((over.at(-1) as any).blows, [{ text: "Dense Skin on Ken wears off", hit: false }]);
  const line = receipts(r, toolRows("use_ability", { ability: "Slow" }, { ability: "Slow", uses_left: 1, struck_first: ["Hob (person:9) with Slow: 14 against your 9: -2 to their initiative, 2 turns", "Ida (person:8) with a club: 3 against your 9: misses"] }));
  assert.deepEqual((line[0] as any).blows.map((b: any) => b.hit), [true, false]);
});

test("a working sent back shows no contest, and a second action and health from a kill say so", () => {
  const r = new StreamReader();
  const back = receipts(r, toolRows("roll", { who: "person:9", against: "player", edge: 0 }, { who: "Hob", blow: true, used: "Snare", roll: 12, total: 14, sent_back: "Ken's Mirror turns it back on Hob; Hob loses their next turn" }));
  assert.equal(back.length, 1);
  assert.deepEqual((back[0] as any).blows, [{ text: "Ken's Mirror turns it back on Hob; Hob loses their next turn", hit: true }]);
  const twice = receipts(r, toolRows("use_ability", { ability: "Lance" }, { ability: "Lance", uses_left: 1, turn: { round: 2, acted_again: "Ken acts again this round, by Flurry" } }));
  assert.deepEqual((twice[0] as any).blows, [{ text: "Ken acts again this round, by Flurry", hit: false }]);
  const fed = receipts(r, toolRows("hurt", { who: "person:9", amount: 9 }, { who: "Hob", hp: "0/20", dead: true, feasted: "Ken gets back 6 from Feast" }));
  assert.deepEqual((fed.find((x: any) => x.kind === "blows") as any).blows, [{ text: "Ken gets back 6 from Feast", hit: false }]);
  const foe = receipts(r, toolRows("roll", { who: "person:9", against: "player", edge: 0 }, { who: "Hob", blow: true, with: "a club", runs_on: "strength", roll: 12, total: 14, against: "Ken", their_total: 9, success: true, again: "acting again by Frenzy: Hob (person:9) with a club: 3 against your 9: misses" }));
  assert.deepEqual((foe.find((x: any) => x.kind === "blows") as any).blows, [{ text: "acting again by Frenzy: Hob with a club: 3 against your 9: misses", hit: false }]);
});

test("a turn the player lost to a stun is said, before the blows it let in", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, toolRows("roll", { against: "person:9", edge: 0 }, {
    who: "Ken", blow: true, with: "knife", runs_on: "dexterity", roll: 12, total: 14, against: "Hob", their_total: 9, success: false,
    turn: { round: 3, lost_turn: "Ken was stunned, and that round went by before this move" }, struck_first: ["Hob (person:9) with a club: 14 against your 9: hits for 3 (you are at 20/30)"] }));
  assert.deepEqual((got[0] as any).blows, [{ text: "Ken was stunned, and that round went by before this move", hit: true }]);
  assert.deepEqual(got.map((x) => x.kind), ["blows", "blows", "check"]);
});

test("an area working that wounds no one says who it caught, with no number for harm", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, toolRows("use_ability", { ability: "Dread Aura", against: "person:9", also: ["person:8"] }, {
    ability: "Dread Aura", uses_left: 1,
    roll: { who: "Ken", ability: "wisdom", roll: 15, total: 19, against: "Hob, Rosk", success: true },
    caught: [ { against: "Hob", their_score: "wisdom", their_total: 9, success: true }, { against: "Rosk", their_score: "wisdom", their_total: 20, success: false } ] }));
  assert.deepEqual(got.map((x) => x.kind), ["power", "check", "blows"]);
  assert.deepEqual((got[2] as any).blows, [ { text: "Hob is caught (9)", hit: true }, { text: "Rosk gets clear (20)", hit: false } ]);
});

test("a working's harm comes die by die with each die's size, once it lands", () => {
  const r = new StreamReader("Jaron");
  const landed = { ability: "Hollin Blow", kind: "damage", uses_left: 2, damage: 13, damage_dice: "1d8+1d4+1d6", damage_rolls: [5, 3, 5], damage_sides: [8, 4, 6],
                   roll: { who: "Jaron", ability: "strength", roll: 16, total: 20, against: "a wolf", their_total: 9, success: true } };
  const got = receipts(r, toolRows("use_ability", { ability: "Hollin Blow", against: "person:3" }, landed));
  assert.deepEqual(got.map((x) => x.kind), ["power", "check", "dice"]);
  assert.deepEqual(got[2], { kind: "dice", expr: "1d8+1d4+1d6", rolls: [5, 3, 5], total: 13, why: "Hollin Blow", sides: [8, 4, 6] });
  const missed = receipts(new StreamReader("Jaron"), toolRows("use_ability", { ability: "Hollin Blow", against: "person:3" }, { ...landed, roll: { ...landed.roll, success: false } }));
  assert.deepEqual(missed.map((x) => x.kind), ["power", "check"]);
});

test("in a fight, a new round's order, and the foes who were up striking before the turn taken", () => {
  const r = new StreamReader("Jaron");
  const got = receipts(r, toolRows("roll", { ability: "strength", against: "person:3", edge: 0 }, {
    who: "Jaron", ability: "strength", roll: 12, total: 14, for_play: "+0", against: "old wolf", their_total: 9, success: true,
    struck_first: ["grey wolf (person:2) with bare hands and bulk: 21 against your guard of 12 — hits for 6 (you are at 24/30)"],
    turn: { round: 2, new: true, order: "grey wolf (person:2) 19, Jaron 14, old wolf (person:3) 3", up: "old wolf (person:3)" } }));
  assert.deepEqual(got.map((x) => x.kind), ["round", "blows", "check"]);
  assert.deepEqual(got[1], { kind: "blows", blows: [{ text: "grey wolf with bare hands and bulk: 21 against your guard of 12 — hits for 6 (you are at 24/30)", hit: true }] });
});

test("a foe's blow dealt by its roll wounds the player, and a death after it turns the world back or ends the run", () => {
  const r = new StreamReader("Godda");
  const got = receipts(r, toolRows("roll", { who: "person:1685", against: "player", edge: 2 }, {
    who: "Eadwin Westbrook", blow: true, with: "bare hands and bulk", roll: 18, total: 20, against: "Godda", their_total: 14, success: true,
    damage: 19, dealt: "the blow is dealt: Godda is at 0/19, dead", your_hp: "0/19",
    turned_back: "Godda died, and the world turned back to day 2, 08:20 (morning), at Wold Keep: what came after did not happen.", lives_left: 1,
  }));
  assert.deepEqual(got.map((x) => x.kind), ["check", "dice", "hurt", "turnedBack"]);
  assert.deepEqual(got[2], { kind: "hurt", who: "Godda", you: true, amount: 19, hp: "0/19", down: false, turnsOnYou: false });
  assert.equal((got[3] as any).left, 1);
  const [, last] = receipts(r, toolRows("hurt", { amount: 99 }, { who: "Godda", hp: "0/19", dead: true, died: "Godda is dead, their last life spent." }));
  assert.deepEqual(last, { kind: "died", name: "Godda" });
});

test("a blow beats what the other side rolled, and what the guard took off shows beside what was rolled", () => {
  const r = new StreamReader("Ken");
  const got = receipts(r, toolRows("roll", { against: "person:9", edge: 0 }, {
    who: "Ken", blow: true, with: "longsword", runs_on: "strength", roll: 12, total: 15, for_play: "+0", against: "Hob", their_total: 9, success: true,
    damage: 4, rolled: 7, guard: 3, damage_dice: "1d8+2", damage_rolls: [5], damage_sides: [8] }));
  assert.equal((got[0] as any).against, "Hob 9");
  assert.equal((got[0] as any).blow, true);
  assert.deepEqual([(got[1] as any).total, (got[1] as any).guard], [7, 3]);
});

test("a blow the guard turned wounds nobody, on either side", () => {
  const r = new StreamReader("Ken");
  const atMe = receipts(r, toolRows("roll", { who: "person:9", against: "player", edge: 0 }, {
    who: "Hob", blow: true, with: "club", runs_on: "strength", roll: 12, total: 14, for_play: "+0", against: "Ken", their_total: 9, success: true,
    damage: 0, rolled: 3, guard: 3, damage_rolls: [3], damage_sides: [6], your_hp: "30/30", dealt: "the blow is dealt" }));
  assert.deepEqual(atMe.map((x) => x.kind), ["check", "dice"]);
  assert.deepEqual(receipts(r, toolRows("hurt", { who: "person:9", amount: 0 }, { who: "Hob", hp: "20/20" })), []);
  assert.deepEqual(receipts(r, toolRows("hurt", { who: "person:9", amount: 0 }, { who: "Hob", hp: "20/20", turns_on_you: true })).map((x) => x.kind), ["hurt"]);
});

test("a contest must beat what the other side rolled, and says when the edge made it", () => {
  const r = new StreamReader("Ken");
  const [made, tied] = receipts(r, [
    ...toolRows("roll", { ability: "charisma", against: "person:9", edge: 2 }, {
      who: "Ken", ability: "charisma", roll: 8, total: 11, for_play: "+2", against: "Hob", their_total: 10, success: true }),
    ...toolRows("roll", { ability: "charisma", against: "person:9", edge: 2 }, {
      who: "Ken", ability: "charisma", roll: 9, total: 12, for_play: "+2", against: "Hob", their_total: 9, success: true }),
  ]);
  assert.equal((made as any).against, "Hob 10");
  assert.equal((made as any).turned, true);
  assert.equal((made as any).blow, undefined);
  assert.equal((tied as any).turned, undefined, "ten beats nine without the edge");
});

test("what a working took from whoever worked it and what went wrong have receipts of their own, without what is said for the DM", () => {
  const got = receipts(new StreamReader(), toolRows("use_ability", { ability: "Ash Bolt", against: "person:9" }, {
    ability: "Ash Bolt", kind: "damage",
    roll: { who: "Ken", ability: "wisdom", roll: 1, total: 3, against: "Hob", their_total: 12, success: false, fumble: "natural 1" },
    backlash: "a natural 1, and Ash Bolt goes wrong: Hob gets back 8, for nothing; the healing is done: Hob is at 40/40",
    cost: "Ken pays 2 of their health; the blow is dealt: Ken is at 30/40" }));
  assert.deepEqual(got.find((x) => x.kind === "backfire"), { kind: "backfire", text: "Ash Bolt goes wrong: Hob gets back 8, for nothing; Hob is at 40/40", hurts: false });
  assert.deepEqual(got.find((x) => x.kind === "paid"), { kind: "paid", text: "Ken pays 2 of their health; Ken is at 30/40", hurts: true });
  const quiet = receipts(new StreamReader(), toolRows("use_ability", { ability: "Ash Bolt" }, { ability: "Ash Bolt", cost: "spends one token of ash: 3 left" }));
  assert.deepEqual(quiet.find((x) => x.kind === "paid"), { kind: "paid", text: "spends one token of ash: 3 left", hurts: false });
  const hurt = receipts(new StreamReader(), toolRows("roll", { against: "player" }, { who: "Hob", roll: 1, total: 3, against: "Ken", their_total: 9, success: false, used: "Hex", fumble: "natural 1",
    backlash: "a natural 1, and Hex goes wrong: Hob takes 9; the blow is dealt: Hob is at 20/40" }));
  assert.equal((hurt.find((x) => x.kind === "backfire") as any).hurts, true);
});

test("a foe's blow that missed and went wrong is still a miss", () => {
  const got = receipts(new StreamReader(), toolRows("roll", { ability: "strength", against: "person:9" }, {
    who: "Ken", ability: "strength", roll: 8, total: 10, against: "Hob", their_total: 15, success: false,
    foes_strike: [ "Hob (person:9) with Hex: 4 against your 12: misses; a natural 1, and Hex goes wrong: Hob: -2 to land blows and workings, 2 turns" ] }));
  const blows = (got.find((x) => x.kind === "check") as any).blows;
  assert.equal(blows[0].hit, false);
  assert.equal(blows[0].text, "Hob with Hex: 4 against your 12: misses");
  assert.deepEqual(blows[1], { text: "Hex goes wrong: Hob: -2 to land blows and workings, 2 turns", hit: false, wrong: true });
});

test("a last breath is told whatever the call, and knows whose it was", () => {
  const r = new StreamReader();
  receipts(r, toolRows("create_character", {}, { name: "Ken", class: "Mage" }));
  const mine = receipts(r, toolRows("hurt", { amount: 40 }, { who: "Ken", hp: "1/40", last_breath: "Ken's dented locket shatters, and what would have killed them leaves them at 1" }));
  assert.equal((mine.find((x) => x.kind === "spared") as any).you, true);
  const theirs = receipts(r, toolRows("hurt", { amount: 40 }, { who: "Hob", hp: "1/40", last_breath: "Hob's locket shatters, and what would have killed them leaves them at 1" }));
  assert.equal((theirs.find((x) => x.kind === "spared") as any).you, false);
});

test("a run's foes' turns as data are told from that, in place of their lines; lines alone are told as before", () => {
  const r = new StreamReader("Ken");
  const line = "Hob (person:9) with a cudgel: 14 against your 12: hits for 3 (5 less 2 guard) (you are at 7/10)";
  const turn = { by: "person:9", who: "Hob", at: "person:1", whom: "Ken", you: true, with: "a cudgel", total: 14, against: 12, landed: true, damage: 3, guard: 2, hp: [7, 10] };
  const told = r.receipts("then", {}, { struck_first: [line], events: [turn] });
  assert.deepEqual(told.map((x) => x.kind), ["turn"]);
  assert.deepEqual(told[0], { kind: "turn", ...turn });
  const old = r.receipts("then", {}, { struck_first: [line] });
  assert.deepEqual(old.map((x) => x.kind), ["blows"], "an older server's answer");
});

test("a turn lost to a stun is told after the foe's turn that laid it", () => {
  const r = new StreamReader("Ken");
  const turn = { by: "person:9", who: "Hob", you: true, with: "Daze", working: true, verb_kind: "control", landed: true, laid: "Ken loses their next turn" };
  const told = r.receipts("then", {}, { events: [turn], turn: { round: 3, lost_turn: "Ken was stunned, and that round went by before this move" } });
  assert.deepEqual(told.map((x) => x.kind), ["turn", "blows"]);
  const old = r.receipts("then", {}, { struck_first: ["Hob (person:9) with Daze: 14 against your 12: Ken loses their next turn"], turn: { round: 3, lost_turn: "went by" } });
  assert.deepEqual(old.map((x) => x.kind), ["blows", "blows"], "an older server's lines keep their order");
});

test("a foe going at a round's end and again at the next's start is told with the new round between its turns", () => {
  const r = new StreamReader("Ken");
  const hit = (round: number) => ({ by: "person:9", who: "Hob", you: true, with: "a cudgel", landed: true, damage: 2, round });
  const turn = { round: 4, new: true, order: "Hob (person:9) 17 (gone), Ken 9" };
  assert.deepEqual(r.receipts("then", {}, { events: [hit(3), hit(4)], turn }).map((x) => x.kind), ["turn", "round", "turn"]);
  assert.deepEqual(r.receipts("then", {}, { events: [hit(3)], turn }).map((x) => x.kind), ["turn", "round"], "nobody ahead in the new round");
  assert.deepEqual(r.receipts("then", {}, { events: [hit(4)], turn }).map((x) => x.kind), ["round", "turn"]);
});

test("a run's heal given back shows as a heal after its dice; nothing gained, nothing shown", () => {
  const r = new StreamReader("Ken");
  const out = r.receipts("use_ability", {}, { ability: "Mend Flesh", kind: "heal", uses_left: 4, damage: 5, damage_dice: "1d6", damage_rolls: [5], damage_sides: [6], healed: "5 (8/21)" });
  assert.deepEqual(out.map((x) => x.kind), ["power", "dice", "hurt"]);
  assert.deepEqual(out[2], { kind: "hurt", who: "Ken", you: true, amount: -5, hp: "8/21", down: false, turnsOnYou: false });
  assert.deepEqual(r.receipts("use_ability", {}, { ability: "Mend Flesh", kind: "heal", damage: 5 }).map((x) => x.kind), ["power", "dice"]);
});

test("a foe's turn a stun took is said in its place, not played as a turn", () => {
  const r = new StreamReader("Ken");
  const out = r.receipts("then", {}, {
    turn: { round: 2, new: true, order: "Hob (person:9) 12 (gone), Ken 5", up: "Ken" },
    events: [{ by: "person:8", who: "Ida", round: 1, lost_turn: "Ida is stunned, and their turn goes by" },
             { by: "person:9", who: "Hob", round: 2, at: "person:1", whom: "Ken", you: true, with: "a club", roll: 14, total: 14, their_score: "dexterity", against: 9, landed: false, hp: [20, 30] }],
  });
  assert.deepEqual(out.map((x) => x.kind), ["blows", "round", "turn"]);
  assert.deepEqual(out[0], { kind: "blows", blows: [{ text: "Ida is stunned, and their turn goes by", hit: true }] });
});
