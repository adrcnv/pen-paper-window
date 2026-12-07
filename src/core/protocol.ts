// The shapes every part of the client agrees on. Nothing here knows about
// Electron, Node, the DOM or Claude: a backend turns the DM's stream into
// GameEvents, the world server answers with a Board and painted runs, and a
// front end draws them.

// How someone stands toward the player, as the world records it; "you" is
// the player's own words.
export type Stance = "hostile" | "guarded" | "neutral" | "warm" | "trusting" | "you";
export type Entity = "person" | "place" | "thing" | "you";

// A stretch of narration: plain text, a name (e), emphasis (i), strong
// words (b), and the stance of whoever speaks it inside a quote (q); on a
// person's name, who they are at a glance (w: "elven woman").
export interface Run {
  t: string;
  q?: Stance;
  e?: Entity;
  w?: string;
  i?: true;
  b?: true;
}
export type Paragraph = Run[];

// What kind of place the player stands in, for the backdrop: the server
// reads it from the world; a front end only draws one of that kind.
export interface Setting {
  scene: string; // tavern, temple, forge, workshop, shop, hall, keep, cell, cottage, barn, cave, mine, crypt, ruin, town, harbour, deck, land
  terrain?: string; // mountains, pines, woods, moor, downs, marsh, coast, valley, sea
  open?: boolean; // the sky is open above
  seed?: number; // the place, to vary the drawing by
  size?: string; // the settlement's: hamlet, village, town, city
}

// How fine a thing is; nothing for the common run of things.
export type Rarity = "uncommon" | "rare" | "very rare" | "relic";

export interface Status {
  time?: string;
  phase?: string; // morning, day, evening, night
  day?: number;
  minute_of_day?: number;
  weather?: string;
  season?: string;
  sky?: string; // storm, snow, rain, fog, overcast, fair, clear
  where?: string[];
  hp?: string; // "14/20"
  coins?: number;
  fight?: number; // how many are fighting the player where they stand, while a fight is on
  turn?: { round: number; order: { name: string; roll: number; gear?: number; gone?: boolean; up?: boolean; you?: boolean }[] }; // the fight's round, in initiative order; gear: what they wear and hold added to the roll
  lives?: { left: number; of: number }; // a death before the last turns the world back
  setting?: Setting;
  quiet_until?: number; // the world beyond the player's sight rests for the day, until this time (seconds)
  // Free play's turns left, those it began with and today's (none for a
  // supporter's); at none, when more come (a guest's come by keeping the run).
  turns?: { left: number; guest?: boolean; until?: number };
}

export interface ScenePerson {
  name: string;
  gender?: string;
  glance?: string; // who they are at a glance: "elven woman", "human man"; none for a beast
  trade?: string;
  stance?: Stance;
  held?: string; // held by the law: where, and what they wait on
  looks?: Looks;
}

// What the player can tell of someone by looking them over, as near as
// their Intelligence judges it (the server reads it; it holds for a day).
export interface Looks {
  seems: string; // how they measure against the player
  hurt: string; // unhurt, scratched, bloodied, badly hurt, near death
  eye: string; // how sure the read is: sure, keen, fair, rough, poor
  calling?: string; // to a sharp mind
  wields?: { name: string; fights?: string };
  wears?: string[];
  scores?: { name: string; lo: number; hi: number }[]; // the true score lies in lo..hi
}

export interface Scene {
  place?: string;
  town?: string;
  description?: string;
  state?: Record<string, unknown>;
  open?: string;
  people: ScenePerson[];
  things: { name: string; has_writing?: boolean; rarity?: Rarity; fights?: string }[];
  wares: { name: string; price: string; rarity?: Rarity; fights?: string }[];
  ways: { name: string; kept_by?: string }[];
  beyond: { name: string; way: string; towards?: string }[]; // towards: north, north-east, and so on
  chart?: ChartPlace; // a server from before the chart sends none
  road?: { between: string[]; water?: boolean; spot?: boolean }; // on a road between two towns, or a spot by it
  board?: { text: string; holds: number; done?: boolean }[]; // the town's bills, where the player stands at its board
  pull?: string; // where a locket they wear pulls
  known_on_you?: string[]; // what they wear that folk here know was taken from someone
}

// The place the player is in as a front end draws it, from the root down:
// what the way here has shown, with what leads on from each.
export interface ChartPlace {
  name: string;
  kind?: string; // what sort of place, to draw it by: as Setting's scene
  size?: string; // a settlement's: hamlet, village, town, city
  kept_by?: string;
  here?: true;
  way?: true; // on the way from the root to where the player stands
  how?: string; // in a place to explore, how the way into it goes
  one_way?: true; // a drop: no way back up
  unseen?: true; // a room nobody has stood in: what lies past it is not known
  exit?: true; // a way out to daylight
  under?: ChartPlace[];
}

export interface Sheet {
  name: string;
  class?: string;
  level: number;
  hp?: string;
  coins?: number;
  xp: number;
  next_xp: number;
  abilities: { name: string; score: number; mod: number }[];
  powers: Power[];
  worn?: { name: string; rarity?: Rarity; does: string }[]; // what the jewellery they wear does
  guard?: number; // what all they wear takes off a landed blow
  harm_to_come?: number; // what is still to fall on them by itself
  under?: string[]; // what is at work on them, and for how long
  initiative?: number; // what they add to the initiative roll, Dexterity and gear
  // what guard and initiative are made of: each part, and what does not count with why (a newer server)
  guard_parts?: { what: string; n: number; not?: string }[];
  initiative_parts?: { what: string; n: number; not?: string }[];
  // left: arrows still to loose; fights: its harm or guard; equipped: where it is worn or held; ref: it can be worn or held
  // item: it, to use in the window; can: what may be done with it there (a newer server)
  carrying: { name: string; has_writing?: boolean; rarity?: Rarity; left?: number; fights?: string; equipped?: string; ref?: string; item?: string; can?: ItemDoes[] }[];
}

// One of the character's abilities, under the name the world gave it, with
// what it does in play.
export interface Power {
  name: string;
  uses: string; // "3/4": left of per rest
  what?: string;
  kind?: string; // damage, heal, buff, debuff, control, utility
  range?: string; // self, close, near, far
  area?: string;
  dice?: string;
  per_level?: string; // the dice it grows by
  every?: number; // levels between growths
  now?: string; // its dice at the character's level, grown
  runs_on?: string; // the ability score it runs on
  met_with?: string; // the score whoever it is aimed at resists it with
  armour_no_help?: boolean; // what they wear takes nothing off it
  status?: string; // what it leaves on them that the engine holds to: stun, poison
  does?: string; // what it does, in words, with its numbers
  price?: string[]; // what it takes from whoever works it, and what comes of it going wrong: a line each
}

export interface KnownPerson {
  name: string;
  glance?: string;
  trade?: string;
  stance: Stance;
  at?: string;
  status?: string;
}

export interface Deal {
  owed_by?: string;
  owed_to?: string;
  kind?: string;
  terms?: string;
  coins?: number;
  status?: string;
  due?: string;
  overdue?: boolean;
}

export interface JournalEntry {
  when?: string;
  paragraphs: Paragraph[];
}

// The realm as data to draw a map from (GET /client/atlas). Heights and
// sea level are thousandths; positions are in map units, 0..size.
export interface AtlasTown {
  name: string;
  x: number;
  y: number;
  size?: string; // hamlet, village, town, city
  kingdom?: number; // index into Atlas.kingdoms
  basis?: string; // what the town lives by
  terrain?: string;
  you?: boolean;
  site?: boolean; // no town: a place the player has been, marked but not named
}

export interface Atlas {
  size: number;
  cells: number; // a side of the grid
  terrain: string; // one letter a cell, row by row: ~ sea, c coast, v valley, m marsh, f floodplain, g grass, o moor, t/T forest, n crags, ^ mountain
  height: number[];
  sea_level: number;
  rivers: [number, number][][];
  lakes: [number, number][];
  towns: AtlasTown[];
  kingdoms: string[];
}

// How the world began, part by part.
export interface CreationPart {
  part: string;
  text: string;
}

// What anyone in the world knows of it (GET /client/lore): how it began, its
// callings and what each can do, its realms and their customs, and the days
// kept. Nobody's mind is in it.
export interface Lore {
  world: string;
  creation?: CreationPart[];
  peoples?: { name: string; looks: string; leans?: string }[];
  callings?: { name: string; what?: string; runs_on?: string; hardiness?: number; common?: boolean;
               abilities: { name: string; what?: string; from_level?: number; kind?: string }[] }[];
  realms?: { name: string; folk?: string; ruler?: string; seat?: string; customs: string[]; towns: string[] }[];
  days?: { holy: { name: string; keeps?: string }[]; holy_every?: number; fairs: { name: string; keeps: string }[];
           next_here?: { name: string; kind: string; line: string; town: string } };
}

// Everything shown beside the story, read once after each turn. Before the
// player has a character only `world`, `creation` and `error` are set.
export interface Board {
  world: string;
  error?: string;
  make_character?: boolean; // a world with nobody in it yet: the player makes their character here
  creation?: CreationPart[];
  you?: string;
  status?: Status;
  scene?: Scene;
  sheet?: Sheet;
  people?: KnownPerson[];
  deals?: Deal[];
  journal?: JournalEntry[];
  level_up?: number; // a new level's choices waiting: how many
  run_over?: RunOver; // the character's last life is spent
  guest?: { kept_for_hours: number; keep?: boolean }; // a guest's run, kept that long without play; keep: there is a site to keep it on
}

// The run's end: who died, how, and the ways this world allows to begin again.
export interface RunOver {
  name: string;
  died?: string;
  gone?: true; // went into another world, not dead
  ways: ("start" | "on")[];
}

export interface Begun {
  begun?: string;
  board?: Board;
  error?: string;
}

export interface Blow {
  text: string;
  hit: boolean;
  wrong?: boolean; // the working went wrong on whoever worked it
}

// Before there is a character, what the player chooses from (GET
// /client/character): the world's peoples, its callings, how many first
// abilities to pick, the points to spread, the dice if rolled, a few names
// of the land. The server keeps every rule; the window only offers its
// choices.
export interface CallingOption {
  id: string;
  name: string;
  what: string;
  leans_on?: string; // the score its work leans on
  hardiness?: number; // its hit die
  carries?: string[]; // what it sets out with, by the world's names
  first: { id: string; name: string; what: string; price?: string[]; kind?: string; range?: string; uses?: number; dice?: string; per_level?: string; every?: number; met_with?: string; armour_no_help?: boolean; status?: string }[];
}
// How the six may be spread from points: a pool, the least, the most, and
// each score's own most where a people leans.
export interface Spread {
  points: number;
  min: number;
  max: number;
  caps?: Record<string, number>;
}
// One of the world's peoples: how they look, what they add to rolled
// scores (never past `roll_most`), what they allow spread, names of theirs.
export interface PeopleOption {
  id: string;
  name: string;
  plural: string;
  looks: string;
  leans: string[];
  away: string[];
  pluses: Record<string, number>;
  roll_most?: number;
  spread: Spread;
  names?: Record<string, string[]>;
}
export interface Rolled {
  abilities: Record<string, number>;
  may_reroll_one?: boolean;
  error?: string;
}
// A supporter's character in another of their runs, who may be brought
// into this world instead of one made here.
export interface Bringable {
  run: string;
  name: string;
  calling?: string;
  level: number;
  glance?: string; // "merrow woman"
  began: number; // when their run began (seconds)
}

export interface CharacterOptions {
  callings: CallingOption[];
  bring?: Bringable[]; // a member's characters in their other runs, to bring
  bring_members?: Bringable[]; // the same, for an account that isn't a member's: shown, brought by members only
  peoples?: PeopleOption[]; // a server from before peoples sends none
  picks: number;
  spread: Spread; // a human's
  dice?: string; // what each score is rolled on
  rolled?: Rolled;
  names?: Record<string, string[]>;
  error?: string;
}
export interface CharacterChoice {
  name: string;
  gender: "male" | "female";
  people?: string;
  calling: string;
  abilities: string[];
  stats?: Record<string, number>; // spread from points, in place of the roll
}
// What a new level offers (GET /client/level): its abilities and the
// scores that can still rise, up to `top`.
export interface LevelAbility {
  id: string;
  name: string;
  price?: string[]; // what it asks of whoever works it, and what comes of it going wrong
  what?: string;
  kind?: string;
  range?: string;
  uses?: number;
  dice?: string;
  per_level?: string; // the dice it grows by
  every?: number; // levels between growths
  from?: number; // the level it is learned from
  runs_on?: string;
  met_with?: string;
  armour_no_help?: boolean;
  status?: string;
  does?: string;
}
export interface LevelOptions {
  level: number;
  class?: string;
  picks: number;
  abilities: LevelAbility[];
  raises?: number; // points on scores this level offers (one every third level, in place of an ability)
  scores: { name: string; score: number; top: number }[];
  error?: string;
}
export type LevelPick = { ability: string } | { score: string };
export interface Chosen {
  sheet?: Sheet;
  tell?: string; // what the DM is told of the player's choice
  error?: string;
}

export interface Made {
  sheet?: { name: string; class?: string; level?: number; hp?: string };
  tell?: string; // what the DM is told of who has come into the world
  error?: string;
}

// What the dice, the purse and the body did during a turn, read from the
// DM's tool results as they arrive.
export type Receipt =
  | { kind: "check"; who: string | null; ability: string; roll: number; mod: number; total: number; against: string;
      success: boolean; critical: boolean; fumble: boolean; why?: string; blows: Blow[];
      edge?: number; turned?: boolean; blow?: boolean; // edge: what the DM weighed the play behind the roll at (0 too); turned: it decided the roll
      score?: string; with?: string; vs?: string; theirScore?: string; beat?: number } // the score rolled on, with what, at whom, the score they met it with and what they made
  | { kind: "dice"; expr: string; rolls: number[]; total: number; why?: string; sides?: number[]; guard?: number } // sides: each die's, beside its face; guard: what came off the total
  | { kind: "hurt"; who: string; you: boolean; amount: number; hp: string; down: boolean; turnsOnYou: boolean }
  | { kind: "coins"; delta: number; party: string; towardDebts: boolean }
  | { kind: "item"; name: string; gained: boolean; party: string }
  | { kind: "xp"; gained: number; why?: string; level?: number }
  | { kind: "power"; name: string; usesLeft?: number; learned: boolean }
  | { kind: "raised"; ability: string; was: number; now: number }
  | { kind: "blows"; blows: Blow[] } // foes who were up struck before the turn taken
  | { kind: "round"; round: number; order: string } // a new round of a fight, its order rolled
  | { kind: "travel"; to: string; minutes: number; heading?: string }
  | { kind: "waylaid" }
  | { kind: "born"; name: string; cls: string }
  | { kind: "abilities"; scores: { name: string; score: number }[]; rerolled?: string; was?: number }
  | { kind: "deal"; terms: string }
  | { kind: "backfire"; text: string; hurts: boolean } // a working gone wrong, on a natural 1 that failed
  | { kind: "paid"; text: string; hurts: boolean } // what a working took from whoever worked it
  | { kind: "spared"; text: string; you: boolean } // what would have killed someone, and a piece shattered instead
  | { kind: "turnedBack"; text: string; left: number } // a death, and the world turned back to the last checkpoint
  | { kind: "died"; name: string } // the last life spent
  | ({ kind: "turn" } & FoeTurn) // a foe's turn in a run, as data (the server's `events`)
  | { kind: "cue"; id: string }; // a front end's own moment in the sequence, by its name

// A turn someone in a run's fight took (Toolbox#note_turn!): who, at whom,
// with what, the roll against what met it, whether it landed, the harm and
// what a guard took, what it laid, and where the one it was at stands after.
export interface FoeTurn {
  by: string;
  round?: number; // the round the turn was in: a foe may go at a round's end and again at the next's start
  who: string;
  lost_turn?: string; // a stun took this turn: said in words, nothing else to it
  at?: string;
  whom?: string;
  you?: boolean;
  with?: string;
  working?: boolean;
  verb_kind?: string;
  roll?: number; // the die thrown, and the score it was thrown on (none bare-handed)
  runs_on?: string;
  total?: number;
  their_score?: string; // the score the one it was at met it with, and what they made of it
  against?: number;
  landed: boolean;
  damage?: number;
  guard?: number;
  laid?: string;
  held?: boolean; // false: it landed and did not hold (warded, or reeling only just now)
  sent_back?: string;
  healed?: boolean;
  hp?: [number, number];
  wrong?: string;
  cost?: string;
}

// One of today's worlds, as a signed-in player chooses a new run from: a
// story world (its own creation story and callings) or a classic one (the
// hand-made callings, no story); or one of their own, a supporter's.
export interface WorldCard {
  id: string;
  kind: "story" | "classic" | "own";
  size?: string;
  made_at: number;
  realms?: string[];
  towns?: number;
  callings?: string[];
  opening?: string;
}

// How a supporter's worlds of their own stand, for the launch menu: the one
// being made, if any; the last made or that couldn't be, if lately; how many
// more may be asked for this week, and when the next may once none can.
export interface OwnWorlds {
  making?: { state: "waiting" | "making"; asked_at: number };
  last?: { state: "made" | "failed"; at: number };
  left: number;
  next_at?: number;
}

// What a supporter asks of a world of their own; any of it may be left
// blank, for the making to fill.
export interface OwnWish {
  premise: string;
  callings: { name: string; line: string }[];
  peoples: { name: string; line: string }[];
  size: "small" | "medium" | "large";
}

// A run on the player's account, as the launch menu lists it.
export interface RunEntry {
  run: string;
  world: string;
  created_at: number;
  used_at: number | null;
  character: { name: string; calling: string | null; level: number } | null;
}

// What's new, as the world server tells it at launch (GET /news): the
// operator's items, and a newer window than the one asking, if there is one.
export interface NewsItem {
  id: string;
  title: string;
  text: string;
  link?: string;
}
export interface News {
  news: NewsItem[];
  window?: { version: string; link?: string };
  supporters?: string; // the site's page of what members get, for a window not signed in
}

export type GameEvent =
  | { type: "activity"; text: string }
  | { type: "receipt"; receipt: Receipt }
  | { type: "turn"; input: string; paragraphs: Paragraph[]; board: Board; newDay?: string; resumed?: boolean }
  // The turn ended in another world (the DM made a new one): the shell
  // starts a new conversation with the DM there.
  | { type: "newWorld"; board: Board }
  // Nobody is in the world yet: the player makes their character in the window.
  | { type: "create"; board: Board }
  // A new level's choices wait: the player makes them in the window.
  | { type: "level"; board: Board }
  // The run is over: the player chooses how to begin again.
  | { type: "runOver"; board: Board }
  // No turns are left to play: nothing was said to the DM.
  | { type: "spent"; board: Board }
  | { type: "signIn"; how: string; canSignIn: boolean } // the DM's own program isn't signed in: how to, and whether the window can start it
  | { type: "notice"; text: string } // the player's words not sent, and why
  // The window is closing on a guest's run: keep it on an account first?
  | { type: "quitting"; hours: number }
  | { type: "error"; message: string };

// A dungeon run (no DM): floor after floor of the world's own people, played
// in the window by buttons. The run as the server tells it (GET
// /client/dungeon), with every answer: the window draws it and keeps no
// rule of its own.
export interface RunView {
  floor: number;
  deepest?: number;
  camp?: boolean; // a floor to rest on, with no fight
  keeper?: boolean; // a floor kept by one stronger foe, and a cache after it
  start?: boolean; // the character made, the run not yet begun
  make_character?: boolean;
  me?: RunMe;
  foes?: RunFoe[];
  fallen?: { name: string; ref: string; how: string }[];
  fight?: { round: number; order: string[]; gone: string[] } | null;
  loot?: { ref: string; name: string; rarity?: Rarity; heals?: number; fights?: string }[];
  pedlar?: RunWare[]; // at a camp: what the pedlar sells, each at its price
  can_descend?: boolean;
  over?: boolean;
  abandoned?: boolean; // given up, not fallen
  gone?: boolean; // gone up into the story
  member?: boolean; // the account's a member's: no daily runs to count, and up into the story at any time
  runs_left?: number; // free play's runs left today
}

export interface RunMe {
  name: string;
  level: number;
  hp: [number, number];
  xp: number;
  coins: number;
  calling?: string;
  carrying: RunItem[];
  level_up?: number; // choices a new level brings, waiting
  under?: string[]; // what is at work on them
  at_work?: AtWork[]; // the same, each by what it does
  sheet?: RunSheet;
  strike?: { runs_on: string; met_with: string; lands?: number; dice?: string; arrows?: number }; // what a Strike rolls on, what meets it, what it adds to land, its harm, and arrows left for a bow
  workings: RunWorking[];
}

// Something at work on someone, by what it does: the working it came of,
// its verb and that verb's kind (buff, debuff, control, damage), the verb's
// words with its numbers, and how long yet.
export interface AtWork {
  what: string;
  verb: string;
  kind?: string;
  says: string;
  left?: string;
}

// The run's sheet: the six scores, the guard and initiative each with what
// makes them up, what the jewellery worn does.
export interface RunSheet {
  scores: { name: string; score: number; mod: number }[];
  guard: number;
  guard_parts?: { what: string; n: number; not?: string }[];
  initiative: number;
  initiative_parts?: { what: string; n: number; not?: string }[];
  worn?: { name: string; rarity?: Rarity; does: string }[];
}

// What a working does in play, as the server says it (ClientApi#facts).
export interface WorkingFacts {
  kind?: string;
  dice?: string;
  now?: string;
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
  lands?: number; // what it adds to land, if it is aimed
  adds?: number; // what its score adds to its harm, if it wounds
}

// Something carried, and what may be done with it.
export type ItemDoes = "eat" | "drink" | "wield" | "wear" | "take_off" | "drop" | "buy";
export interface RunItem {
  ref: string;
  name: string;
  rarity?: Rarity;
  equipped?: string; // where it is worn or held
  weapon?: boolean;
  heals?: number;
  fights?: string; // how it harms or guards
  can: ItemDoes[];
}

// Something the pedlar at a camp sells (bought with POST /item, do "buy").
export interface RunWare {
  ref: string;
  name: string;
  rarity?: Rarity;
  heals?: number;
  fights?: string;
  left?: number; // how many in the lot
  price: number;
}

export interface RunWorking extends WorkingFacts {
  name: string;
  verb?: string;
  aimed: boolean; // at a foe; else on the player
  left: number;
  of: number;
  what?: string; // how the world tells it
  from?: boolean; // held in something worn
  stock?: number; // what is left of what it spends (arrows, or the calling's own)
}

export interface RunFoe {
  name: string;
  ref: string;
  level: number;
  calling?: string;
  trade?: string;
  band?: string; // plain or read: how sharply they choose
  chooses_by?: string;
  legend?: boolean;
  hp: [number, number];
  under?: string[];
  at_work?: AtWork[];
  read?: FoeRead;
}

// A foe as the player can tell them, by their Intelligence: how good a read
// it is, their calling and all they can do to a sharp mind, what they hold
// and wear, what they were seen to use.
export interface FoeRead {
  eye?: string;
  calling?: string;
  wields?: { name: string; fights?: string };
  wears?: string[];
  scores?: { name: string; lo: number; hi: number }[];
  workings?: (WorkingFacts & { name: string; seen?: boolean; aimed?: boolean })[];
  knows_all?: boolean;
}

// A move's answer: what happened, as a tool's answer tells it (a blow is a
// roll, a working use_ability, a wait pass_turn), with `then` what the foes
// up next did, and the run as it stands after.
export type RunMove = { do: "blow"; at: string } | { do: "working"; ability: string; at?: string } | { do: "wait" };
export type RunAnswer = Record<string, any> & { error?: string; run?: RunView };

// A run's character gone up into a story of its world (POST /dungeon/leave):
// into a new playthrough on the account (`story.run`), or a guest's story made
// anew in that world; `tell` for the DM's first turn there. Or why not: at a
// pedlar's camp only, unless a member (`membership`, the site's page); an
// account's playthroughs all kept (`full`, with them, to choose one to replace).
export interface LeaveAnswer {
  left?: true;
  story?: { run?: string; world: string };
  tell?: string;
  error?: string;
  full?: boolean;
  runs?: RunEntry[];
  membership?: string;
  confirm?: true; // a guest's story has someone in it, who would be gone for good: asked again with confirm
  replaces?: { name: string; calling: string | null; level: number };
}
