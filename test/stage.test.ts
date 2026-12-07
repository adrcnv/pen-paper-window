import { test } from "node:test";
import assert from "node:assert/strict";
import { gather } from "../src/renderer/stage.ts";
import type { Receipt } from "../src/core/protocol.ts";

const check = (over: Partial<Extract<Receipt, { kind: "check" }>> = {}): Receipt => ({
  kind: "check", who: null, ability: "wisdom", roll: 12, mod: 2, total: 14, against: "Vaelan 11", success: true, critical: false, fumble: false, blows: [],
  score: "wisdom", vs: "Vaelan", theirScore: "wisdom", beat: 11, ...over,
});

test("a working named, its roll, its harm and what it laid are one beat on the stage", () => {
  const rs: Receipt[] = [
    { kind: "power", name: "Mind Spike", usesLeft: 2, learned: false },
    check(),
    { kind: "dice", expr: "1d6", rolls: [4], total: 4, sides: [6] },
    { kind: "blows", blows: [{ text: "Vaelan loses their next turn", hit: true }] },
    { kind: "xp", gained: 10 },
  ];
  const steps = gather(rs);
  assert.equal(steps.length, 2);
  const beat = "beat" in steps[0] ? steps[0].beat : null;
  assert.ok(beat && beat.kind === "mine");
  assert.equal(beat.power, "Mind Spike");
  assert.equal(beat.dice?.total, 4);
  assert.deepEqual(beat.laid, ["Vaelan loses their next turn"]);
  assert.deepEqual(steps[1], { receipt: { kind: "xp", gained: 10 } }, "what is not the fight's goes to the log as it was");
});

test("a working with no roll is a beat of its own; a foe's turn and a new round are beats, the round line kept for the log", () => {
  const steps = gather([
    { kind: "power", name: "Guard", usesLeft: 1, learned: false },
    { kind: "blows", blows: [{ text: "takes 2 more off every blow", hit: false }] },
    { kind: "turn", by: "person:2", who: "Vaelan", landed: true, roll: 15, total: 17, against: 12, damage: 4, you: true, at: "person:1" },
    { kind: "round", round: 3, order: "Vaelan 7 · you 4" },
    { kind: "turn", by: "person:2", who: "Vaelan", landed: false, roll: 3, total: 5, against: 12, you: true, at: "person:1" },
  ]);
  const kinds = steps.map((s) => ("beat" in s ? `beat:${s.beat.kind}` : `log:${s.receipt.kind}`));
  assert.deepEqual(kinds, ["beat:worked", "beat:theirs", "beat:round", "log:round", "beat:theirs"]);
  const worked = "beat" in steps[0] && steps[0].beat.kind === "worked" ? steps[0].beat : null;
  assert.deepEqual(worked?.laid, ["takes 2 more off every blow"]);
});

test("receipts with no fight in them pass through untouched", () => {
  const rs: Receipt[] = [
    { kind: "coins", delta: 5, party: "what the fallen carried", towardDebts: false },
    { kind: "item", name: "a barley loaf", gained: true, party: "the floor" },
    { kind: "blows", blows: [{ text: "Wren lets the turn go by", hit: false }] },
    { kind: "check", who: "Vaelan", ability: "wisdom", roll: 9, mod: 0, total: 9, against: "DC 10", success: false, critical: false, fumble: false, blows: [] },
  ];
  assert.deepEqual(gather(rs), rs.map((receipt) => ({ receipt })), "someone else's roll is the log's, as in the story");
});
