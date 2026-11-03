import { test } from "node:test";
import assert from "node:assert/strict";
import type { LevelPick } from "../src/core/protocol.ts";
import { clickAbility, clickScore, dropScore } from "../src/renderer/picks.ts";

const one = { picks: 1, raises: 1 };
const two = { picks: 2, raises: 2 };
const a = (id: string): LevelPick => ({ ability: id });
const s = (name: string): LevelPick => ({ score: name });

test("an ability clicked is chosen, and clicked again goes back", () => {
  const on = clickAbility([], "bolt", one);
  assert.deepEqual(on, [a("bolt")]);
  assert.deepEqual(clickAbility(on, "bolt", one), []);
});

test("with no room left, another ability takes the place of the one chosen", () => {
  assert.deepEqual(clickAbility([a("bolt")], "ward", one), [a("ward")]);
});

test("a score clicked takes a point, and clicked again gives it back", () => {
  const on = clickScore([], "strength", true, one);
  assert.deepEqual(on, [s("strength")]);
  assert.deepEqual(clickScore(on, "strength", true, one), []);
});

test("another score takes the point from the one raised", () => {
  assert.deepEqual(clickScore([s("strength")], "wisdom", true, one), [s("wisdom")]);
});

test("a score and an ability give way to each other", () => {
  assert.deepEqual(clickScore([a("bolt")], "wisdom", true, one), [s("wisdom")]);
  assert.deepEqual(clickAbility([s("wisdom")], "bolt", one), [a("bolt")]);
});

test("a score already at its height takes nothing, and leaves what was chosen", () => {
  const chosen = [a("bolt")];
  assert.equal(clickScore(chosen, "strength", false, one), chosen);
});

test("with two to give, a score takes both, then goes back to where it stood", () => {
  const once = clickScore([], "strength", true, two);
  const twice = clickScore(once, "strength", true, two);
  assert.deepEqual(twice, [s("strength"), s("strength")]);
  assert.deepEqual(clickScore(twice, "strength", true, two), []);
});

test("with two to give, the oldest choice is the one to give way", () => {
  assert.deepEqual(clickAbility([a("bolt"), a("ward")], "mend", two), [a("ward"), a("mend")]);
  assert.deepEqual(clickScore([s("strength"), s("wisdom")], "charisma", true, two), [s("wisdom"), s("charisma")]);
});

test("only a point gives way to a point when the points are spent and a choice is left", () => {
  assert.deepEqual(clickScore([s("strength")], "wisdom", true, { picks: 2, raises: 1 }), [s("wisdom")]);
  assert.deepEqual(clickScore([a("bolt"), s("strength")], "wisdom", true, { picks: 2, raises: 1 }), [a("bolt"), s("wisdom")]);
});

test("the right button takes back one point, not all of them", () => {
  assert.deepEqual(dropScore([s("strength"), s("strength")], "strength"), [s("strength")]);
  const none: LevelPick[] = [];
  assert.equal(dropScore(none, "strength"), none);
});
