import type { LevelPick } from "../core/protocol.ts";

// What a click leaves chosen on a new level's screen. Nothing is settled
// until the choices are taken, so a click never hits a wall: with no room
// left, the newest choice takes the place of the oldest, and a choice clicked
// again goes back. Each returns the same list when nothing can change.

export interface LevelBudget {
  picks: number; // how many choices the level gives
  raises: number; // how many of them may be points on scores
}

export function clickAbility(chosen: LevelPick[], id: string, budget: LevelBudget): LevelPick[] {
  if (chosen.some((p) => "ability" in p && p.ability === id)) return chosen.filter((p) => !("ability" in p && p.ability === id));
  const room = chosen.length < budget.picks ? chosen : chosen.slice(1);
  return [...room, { ability: id }];
}

// A point on a score, as many as the budget and its height allow (`room`:
// it can rise further). Past that, a score already raised goes back to where
// it stood; one not yet raised takes its point from the oldest choice.
export function clickScore(chosen: LevelPick[], name: string, room: boolean, budget: LevelBudget): LevelPick[] {
  const scores = chosen.filter((p) => "score" in p);
  const mine = scores.filter((p) => "score" in p && p.score === name);
  if (room && chosen.length < budget.picks && scores.length < budget.raises) return [...chosen, { score: name }];
  if (mine.length) return chosen.filter((p) => !("score" in p && p.score === name));
  if (!room) return chosen;
  const oldest = scores.length >= budget.raises ? scores[0] : chosen[0];
  return [...chosen.filter((p) => p !== oldest), { score: name }];
}

// A point taken back from a score (the right button's shortcut).
export function dropScore(chosen: LevelPick[], name: string): LevelPick[] {
  const at = chosen.findIndex((p) => "score" in p && p.score === name);
  return at < 0 ? chosen : chosen.filter((_, i) => i !== at);
}
