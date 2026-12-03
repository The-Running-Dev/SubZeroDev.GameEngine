---
sidebar_label: Story-Graph Kind
---

# Story-Graph Kind — Content Model

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

**Document status:** Revision 1 — first build deliverable

**Kind:** `story-graph`

**Implementation language:** TypeScript (shared core with the simulation kind)

> **Scope of this document**
>
> The concrete content types for the flagship kind: the campaign, its typed variables,
> nodes, choices, requirements, consequences, endings, and achievements — plus the
> runtime state, how a turn resolves, and the projection. Ends with a worked example of
> the MVP's Bureaucracy arc.
>
> - The architecture this obeys: [`02-architecture.md`](02-architecture.md)
> - Reused verbatim from the core: the `Condition` tree, `LocKey` and `ReasonCode` are
>   **defined** in [`04-core.md`](04-core.md). `RngState` is the exception — 04 §8 states the
>   contract and deliberately does not restate the algorithm, which lives in
>   `src/engine/src/core/determinism/` ([Engine Package](/docs/guide/engine-package)) and
>   originated in `games/04-engine-specification.md` §3
> - The game this builds: `games/bulgaria-adventure.md`
> - What ships first: [`MVP.md`](MVP.md)

This kind reuses the core wherever it can. Types marked *(core)* are defined
in the engine specification and not re-derived here.

---

## 1. The Campaign

A story-graph campaign is **data** (§1 of the architecture). It declares everything the
engine needs to run it; the engine never recompiles to load one.

```typescript
interface StoryGraphCampaign {
  // The RUNTIME form: LocKeys only. Authors write `StoryGraphCampaignSource`, whose
  // player-facing fields are `AuthoredText`; a pure builder lifts the strings out and
  // produces this plus a string table (04 §10.1). §12 below is written in source form.
  //
  // This is the `content` inside the core's `Campaign` envelope (04 §10.1).
  // Envelope-owned identity — id, kindId, version, titleKey — lives on `Campaign`,
  // NOT here, so it cannot drift (the same rule as kindState, §8.1).
  descriptionKey: LocKey;

  variables: VariableSchema;    // §2 — every variable, typed, declared up front
  nodes: Record<string, Node>;  // §3 — keyed by node id
  startNodeId: string;

  achievements: AchievementDefinition[];   // §7

  module?: ModuleInterface;     // §1.1 — present iff this campaign may be included
}
```

`id`, `version`, `kind`, and `titleKey` are **not** fields here — they belong to the
core `Campaign` envelope (04 §10.1), which wraps this content. Authors still write
strings inline in the authoring form; the build lifts them into the
registry's shared `strings` map (04 §10.1), so no per-campaign string table travels at
runtime.

Load-time validation (§11) checks that `startNodeId` exists, every `goto` resolves,
every variable referenced is declared, and every `LocKey` is present.

### 1.1 Modules, Includes and Attachments

This kind implements `Kind.composeContent` (04 §3, §10.4). A story-graph campaign can be
included in another — a side quest, a shared errand, a third-party pack's detour — and stays
an ordinary, playable campaign while it is.

```typescript
/** Opt-in: a campaign without it fails `include_not_module` when included. */
interface ModuleInterface {
  entryNodeId?: string;   // where an include enters; default `startNodeId`
  inputs: string[];       // declared variables a host may write on entry
  outputs: string[];      // declared variables a host may read on exit
}

/** `CampaignInclude.binding` (04 §10.4) for a story-graph module. */
interface StoryGraphIncludeBinding {
  exits: Record<string, string>;     // module endingId → host node id; every one mapped
  inputs?: Record<string, string>;   // module input → host variable, copied in on entry
  outputs?: Record<string, string>;  // module output → host variable, copied out on exit
}

/** `CampaignAttachment.payload` (04 §10.4): a pack reaches the module through one new
 *  choice on a host choice node. Its `goto` is implied — the include's entry. */
interface StoryGraphAttachment {
  hostNodeId: string;
  choice: Omit<Choice, "goto" | "effects">;
}
```

**A module's exits are its endings.** Each distinct `endingId` among the module's ending nodes
is a named exit, and the binding must map every one (`exit_unmapped`). There is no separate
exit list to drift from the endings that exist.

**What composition writes into the host**, for an include under alias `a`:

- **Ids.** Every module node, variable and achievement id `x` becomes `a::x` (04 §17,
  *Composed ids*), and every reference inside the module is rewritten to match — `goto`s,
  `Condition` fields (`var.`, `visited.`, `achieved.`), consequence targets. Module variables
  join the host's `variables` with their declared types and initial values.
- **The entry.** One `auto` node, id `a` — the alias itself — whose effects are one `copy`
  (§5) per bound input, host → module, and whose `goto` is `a::<entryNodeId>`. A host reaches
  the module by `goto: "a"`; no authored reference ever contains `:`. The node's `textKey` is
  the entry node's, and is never rendered, because an `auto` node is a pass-through.
- **The exits.** Each module ending node `a::e` becomes an `auto` node whose effects are one
  `copy` per bound output, module → host, and whose `goto` is the host node its `endingId`
  maps to. A host ending is a valid target. **A module never ends the host run on its own.**
- **Attachments.** Each attachment appends its choice, with `goto` set to the include's entry
  node, to the end of the named host choice node's `choices`, in the order §10.4 fixes. The
  node must be a `ChoiceNode` (`attachment_node_not_choice`), and the choice id must be new on
  that node (`attachment_choice_collision`).

Because the entry and every exit are pass-through nodes, entering and leaving a module each
cost one `turn` and count one visit (§8.2) — `visited.a` is the number of times the host
entered the module. The entry's `copy` runs on every entry, so re-entering a module re-reads
its inputs and leaves every unbound module variable as the last visit left it.

**What composition does not touch.** `LocKey`s stay unprefixed and shared with the module's
standalone form; the host validates against the module's strings (04 §11). Interpolation in
module text resolves `{name}` within the node's own alias scope — `{x}` in node `a::n` reads
`a::x` — so module text needs no rewrite and cannot reach a host variable. The module's
`descriptionKey` and `startNodeId` are unused. `turn` is the host's: a module that reads it
reads the host's transition count.

**Achievements are the host's.** A module achievement `a::x` unlocks into the host's
`unlockedAchievements` and is recorded against the host campaign (§7), not the module's
standalone campaign, because the session is in the host. A module whose content reads the
`ending` field cannot be included (`include_not_module`): a module's endings never become the
host's, so the read could never be what its author meant.

---

## 2. Variable Schema — Fully Typed (N6)

Every variable a campaign uses is declared here with a type and an initial value.
Reading or writing an undeclared variable is a **load-time error**. Writing a value of
the wrong type is a load-time error. This is the discipline decided in the
architecture's §3.2 — the loose bag is banned.

```typescript
type VarType = "bool" | "int" | "enum";

interface VariableDecl {
  type: VarType;
  initial: boolean | number | string;

  values?: string[];        // enum only — the allowed values
  min?: number;             // int only — clamp floor
  max?: number;             // int only — clamp ceiling

  visible?: boolean;        // surfaced to the player as a stat (§9)
  labelKey?: LocKey;        // required when visible
}

type VariableSchema = Record<string, VariableDecl>;

type VarValue = boolean | number | string;
```

> **⚑ Judgement call — no `string` free-type.** The architecture listed `string` as a
> variable type. Free strings are a determinism and validation hazard (unbounded, no
> load-time check on values) and no story-graph mechanic needs them — narrative text is
> `LocKey`s, not variables. `enum` covers "one of a fixed set." Dropped `string` for
> the MVP; add it back only if a campaign genuinely needs free text in state.

**Player statistics are not a separate system.** A variable marked `visible: true` is a
stat — it appears in the projection (§9) and the client's stats panel. That is the
whole of the "Player Stats" requirement.

**Relationships and money are ordinary variables.** A campaign that tracks the
landlord's opinion declares `int` `landlord_affinity`; one that tracks cash declares
`int` `money`. The story-graph kind imposes no relationship or currency model
(architecture §6.3).

---

## 3. Nodes — The Single Content Type (N7)

A node is a scene: display text, plus what happens after it. The "what happens" is a
discriminated union — the only content type in this kind.

```typescript
type Node = ChoiceNode | RandomNode | AutoNode | BranchNode | EndingNode;

interface NodeBase {
  id: string;
  textKey: LocKey;              // may interpolate visible variables — see §3.1
}

interface ChoiceNode extends NodeBase {
  kind: "choice";
  choices: Choice[];           // the player picks one
  awaits?: ResultAwait;        // a host result this node also waits on (S184, §4)
}

interface ResultAwait {
  result: string;              // the result id the host reports — ResultReport.resultId (04 §3)
  values: ParamDecls;          // §4's declarations; at least one (empty_result_values)
  effects?: Consequence[];     // may set_param from `values` (§5)
  goto: string;
}

interface RandomNode extends NodeBase {
  kind: "random";              // engine picks, seeded — the only place RNG enters
  transitions: RandomTransition[];
}

interface AutoNode extends NodeBase {
  kind: "auto";                // no player input; one transition, taken immediately
  effects?: Consequence[];
  goto: string;
}

interface BranchArm {
  when: Condition;             // §6 — the same conditions a choice's showWhen reads
  effects?: Consequence[];
  goto: string;
}

interface BranchNode extends NodeBase {
  kind: "branch";              // no player input, no roll; the state picks the arm (S179)
  branches: BranchArm[];       // checked in order; the first whose `when` holds is taken
  otherwise: { effects?: Consequence[]; goto: string };  // taken when no arm holds
}

interface EndingNode extends NodeBase {
  kind: "ending";              // terminal — the game ends here
  endingId: string;
  outcome?: "win" | "loss" | "neutral";   // default "neutral"
}
```

Random, auto and branch nodes are **pass-through**: the player never sits on one. After any
transition the engine *settles* — resolving auto/branch/random nodes in turn — until it lands
on a choice or an ending (§8). So "a random event" is a `random` node the engine
resolves and moves past; "an event not reached by a choice" is an `auto`/choice node a
`goto` sends you to; and "if the last wave fell, win" is a `branch` node — a decision the
current state makes, with no player and no roll. A branch is a pure function of the state:
it draws no RNG, so adding one to a campaign moves no other node's roll.

### 3.1 Text Interpolation

A node's `textKey` string may reference **visible** variables: `"Your bank account
contains {money}."` The engine substitutes the current value at render time from the
visible-variable set (§9). Referencing a non-visible or undeclared variable in text is
a load-time error — a hidden variable must not leak through prose.

---

## 4. Choices and Transitions

```typescript
interface Choice {
  id: string;
  labelKey: LocKey;

  showWhen?: Condition;        // omit the choice entirely if unmet (secret paths)
  requirements?: Condition;    // show but disable, with a reason, if unmet
  requirementFailKey?: LocKey;

  params?: ParamDecls;         // values the player supplies with this choice (below)

  effects?: Consequence[];     // §5 — typed operations, applied on selection
  goto: string;                // target node id — required, validated
}

type IntBound = number | { var: string };   // a constant, or a declared visible int's current value

type ParamDecl =
  | { type: "int"; min: IntBound; max: IntBound }
  | { type: "bool" }
  | { type: "enum"; values: string[] };

type ParamDecls = Record<string, ParamDecl>;

interface RandomTransition {
  weight: number;              // relative; positive integer — seeded weightedPick (04 §8)
  effects?: Consequence[];
  goto: string;
}
```

Two gates, deliberately distinct:

- **`showWhen`** decides whether the choice *appears at all*. Use it for secrets — an
  option that shouldn't exist until the player has the key. Default: always shown.
- **`requirements`** decides whether a *shown* choice is *selectable*. If unmet, the
  client renders it disabled with `requirementFailKey` as the reason — the Transparent
  Consequences principle. This is the common case.

A `goto` may target the choice's own node — that is how the Bureaucracy loop works
(§12). Cycles are legal here and are a Tier 2 warning, not an error (architecture §9).

**`params` — declared, bounded values the player supplies with the choice (S178).** A choice
that declares none takes none, which is every choice before S178. Each declared name is one
value of one type: a whole number between `min` and `max` inclusive, a boolean, or one of an
enum's `values`. An integer bound is a constant or `{ var }`, which reads that variable's
current value when the choice is submitted — never cached, so a bound moves with its variable.
A bound variable must be a declared, **visible** `int`: the view shows every resolved bound
(§9), and refusals would reveal it to a client probing values anyway. A variable bound that has
moved past the other bound leaves an empty range, and every value is then refused. Supplied
values are checked before anything else happens (§8.2 step 0), and a choice's effects write one
only through `set_param` (§5). The declaration types and the check are one rule, which S184's
host-reported results reuse.

**`awaits` — a result only the host can report (S184).** A choice node may also wait on an
encounter the host application ran outside the engine — a fight, a wave, a minigame. `result`
names it, and `values` declares what the host reports, with exactly §4's `ParamDecls`: the same
types, the same `{ var }` bounds read when the report arrives, the same check. The host learns
what is awaited, with the current ticket and every bound resolved, from `Engine.pendingResult`
(04 §4), and answers through `Engine.reportResult`; the result's `effects` may `set_param` from
the reported values, and its `goto` is taken like a choice's. The node's player choices stay
available alongside it — a wait is not a lock — and whichever arrives first moves the game on.
A client is told which result is awaited (§9) but has no way to send one: `reportResult` is not
on the client-facing store (04 §7.4), and no `AvailableAction` names it.

---

## 5. Consequences — Typed Effects

A choice or transition mutates state only through typed operations on **declared**
variables. There is no arbitrary path write — the audit-record discipline from the
simulation kind's §10.4, carried over.

```typescript
type Consequence =
  | { op: "set"; var: string; value: VarValue }
  | { op: "increment"; var: string; by: number }   // int only
  | { op: "decrement"; var: string; by: number }    // int only
  | { op: "copy"; var: string; from: string }       // var ← from's current value
  | { op: "set_param"; var: string; param: string }; // var ← a declared parameter's value
```

Validation checks: `var` is declared; the op suits its type (`increment`/`decrement`
require `int`; `set` value matches the declared type / enum values). `int` writes clamp
to the variable's `min`/`max` after applying. Clamping happens once, after all of a
transition's consequences apply — the same rule as the simulation kind's needs (§3.3
there), so a `+5` then `-5` nets to zero rather than clipping.

**`copy`** writes one declared variable from another. Consequences apply in order, so `from`
is read as earlier consequences in the same list left it, before the clamp. `from` must be
declared (`undeclared_variable`) and assignable to `var` (`invalid_consequence_value`): the
same `VarType`, and for an `enum`, every one of `from`'s values among `var`'s. An `int` copy
clamps to `var`'s range like any other `int` write. It audits like any write — one coalesced
`consequence_applied` for `var` (§8.3); `from` is read, not touched. It exists for module
bindings (§1.1), which compose into exactly these, and is open to authors for the same job
inside one campaign.

**`set_param`** writes the value the player supplied for one of the choice's declared
`params` (§4), or the host reported for one of an `awaits` block's `values`. It is legal only in
a choice's own effects or an `awaits` block's — an auto node, random transition or branch arm
declares no parameters — and the parameter must be declared on that choice or that `awaits`
(`undeclared_param`). Every value the parameter admits must be one `var` can store
(`invalid_consequence_value`): an `int` into an `int`, a `bool` into a `bool`, and an `enum`
into an `enum` holding every one of its values. The value was checked against its declaration
before any effect applied, and an `int` write then clamps to `var`'s static range like any
other. It audits like `set`.

> **Turn advance is automatic, not a consequence.** The **kind** increments the built-in
> `turn` by 1 on every transition, including settle pass-throughs (§8.2). It cannot be
> the core's job: `turn` lives inside `kindState`, which the core treats as opaque
> (`unknown`, [`04-core.md`](04-core.md) §2). A campaign wanting a time *skip* declares
> its own `int` and advances it — the built-in `turn` stays a faithful transition count.

> **Achievements have no `unlock` consequence.** They are conditions (§7), evaluated
> after every turn. To fire one at a narrative moment, set a variable there and let the
> achievement's condition read it. One mechanism, uniform with the simulation kind.
> *(⚑ If authors find this verbose, a direct `unlock` op can be added later — noted,
> not built.)*

---

## 6. Requirements and Conditions

Requirements reuse the core's **`Condition` tree verbatim** — `all` / `any` /
`not` / comparisons / `exists` / `count`
(`games/04-engine-specification.md` §13.1). That
operator set is **frozen** ([`04-core.md`](04-core.md) §18) — this kind adds no
operators, only a field namespace. A condition's `field` resolves against this kind's
state:

```text
var.<name>            a declared variable's current value
turn                  the built-in transition counter
visited.<nodeId>      how many times a node has become current — counts every entry,
                      including the start node and settle pass-throughs (0 if never; §8.2)
achieved.<id>         whether an achievement is unlocked (bool)
ending                the endingId once ended (else absent)
```

Every `field` is checked at load time against the schema and node set (§11). This is
the *only* stringly-typed surface left in the kind, so it is the one that gets rigorous
path validation — exactly as the simulation kind found (§4.3 there).

Example — the "certificate expired again" gate:

```yaml
requirements:
  all:
    - { field: var.documents_collected, operator: equals, value: true }
    - { field: var.certificate_fresh,   operator: equals, value: true }
```

---

## 7. Achievements

Ported from the simulation kind, scoped to conditions over this kind's state.

```typescript
interface AchievementDefinition {
  id: string;
  nameKey: LocKey;             // "It Builds Character", not "First Ending"
  descriptionKey: LocKey;
  condition: Condition;        // over var.* / achieved.* / ending
  hidden: boolean;             // if true, not listed until unlocked
}
```

Evaluated after every turn (§8). Each fires **exactly once**, and the unlock lands in
**two places with different jobs**:

- **In-game, authoritative:** `StoryGraphKindState.unlockedAchievements` (§8.1). This is
  deterministic state — it must be, because `achieved.<id>` is a readable condition field
  (§6), so an unlock can gate a later choice. It replays from seed + action log like
  everything else in `kindState`.
- **Cross-session, non-authoritative:** a durable `PlayerProfile` mirror in the core's
  `ProfileStore` ([`04-core.md`](04-core.md) §7.1), upserted by the session store *after*
  a successful action — never by `advance`, which is pure and does no I/O. Nothing in
  resolution ever reads it, so it cannot perturb determinism. A missing or corrupt profile
  degrades to "no achievements," never a broken game; a failed write is a warning that
  does not roll back the game action.

The kind's part of the bargain is small: unlock into `kindState` and emit an
`achievement_unlocked` `StateChange` (04 §12). The store does the rest. Records are keyed
`campaignId + achievementId`, because an achievement id is only unique within its campaign
(04 §17).

---

## 8. Runtime State and the Turn

### 8.1 State

The story-graph kind's state is the **kind-specific subset only** — it is the
`kindState` inside the core's `GameState` envelope
([`04-core.md`](04-core.md) §2). Everything kind-agnostic — `gameId`, `seed`,
`campaignId`, `campaignVersion`, `status`, and the action log — lives on the
envelope, not here. Duplicating them (as an earlier draft of this section did) would put
the same field in two places and drift.

```typescript
interface StoryGraphKindState {
  currentNodeId: string;
  variables: Record<string, VarValue>;
  turn: number;                            // kind-maintained; settle advances it (§8.2)
  visitedCounts: Record<string, number>;   // nodeId → times entered (every entry; §8.2)
  unlockedAchievements: string[];
  endingId?: string;                        // set when an EndingNode is reached
  ticket?: number;                          // entries onto an awaiting node so far (S184); absent = 0
  lastResult?: { ticket: number; values: ActionParams }; // the last report accepted (S185); absent until one
}
```

- **`status`** (`active` / `ended`) is the envelope's, reported by `advance`'s
  `AdvanceResult.status` (04 §3). The kind sets `endingId` here; the core flips
  status to `ended`.
- **The choice log** is the envelope's generic `actionLog` (04 §2): each `LoggedAction`
  carries the `choiceId` as its `actionId`. There is no separate `LoggedChoice`.
- **`turn`** stays here because a "turn" is kind-specific — a node transition in this
  kind, a week in the simulation kind.
- **`ticket`** counts entries onto a node that `awaits` a result (§3), and a host report must
  name the current one (§8.2). It is bumped on **every** such entry — the start node, a
  self-loop, a choice's or a result's own `goto` — so two waits on the same node are told
  apart even when nothing else in state differs. It is absent until the first, so a campaign
  that never awaits serializes exactly as it did before S184. It is kind state rather than the
  envelope's because a wait is this kind's concept; the envelope's `actionLog` already records
  every accepted result (04 §2).
- **`lastResult`** is the receipt for the last report this kind accepted: its ticket and its
  values, copied when the accepting commit writes them (S185). It is what lets a host retry
  safely — a report naming the same ticket is answered from it before any other check (§8.2).
  Only the last is kept: a ticket can be accepted once, and every earlier ticket is already
  `stale_result`. It is absent until the first acceptance, so a state that never received a
  result serializes exactly as it did before S185, and content adoption carries it unchanged.

`variables` and `visitedCounts` are subject to the core's sorted-iteration rule
([`04-core.md`](04-core.md) §8 / games/04 §2.2) — a `Record` iterated in a
state-affecting way is sorted first, or a save/load round trip can diverge.

**`validateState` (04 §3) checks this interface against its campaign.** Every field is present
with its type — `turn` and each visit count a non-negative integer, `endingId` absent or a
string, `ticket` absent or a non-negative integer, `lastResult` absent or a plain object whose
`ticket` is a non-negative integer no greater than the current ticket and whose `values` is a
plain object of strings, numbers and booleans — `currentNodeId` names a node the campaign has, and every variable the campaign
declares is present with its declared `VarType`. A variable the campaign does not declare is
tolerated *at load*: nothing reads it, and the save is the record — refusing it strands the
player on a campaign that later dropped a variable.

**`adoptContent` (04 §3) adopts additive change and refuses anything that could strand the
player.** After the target campaign's `migrateState`, it adopts iff `currentNodeId` names a
target node that is a `ChoiceNode` with at least one choice available — `showWhen` true and
requirements met (§4) — against the state with the insertion below applied; every
`visitedCounts` key names a target node and every `unlockedAchievements`
id a target achievement; every variable the state carries that the target declares holds a
value the target's declaration admits — its `VarType`, and for an `enum` one of its `values`, for
an `int` within its `min`/`max`; and no variable the source declared and the state carries is
missing from the target. A target that narrows an `enum` or an `int` range past a carried value
is refused rather than left to fail a later `copy` (`90-decisions.md`, 2026-10-15). It returns
the state with every variable the target declares and the state lacks inserted at its declared
initial value, and everything else — a variable neither campaign declares included — unchanged. Any other case refuses
`content_incompatible`. The node condition exists because adoption runs no settle (§8.2) —
settling is play, which C24 forbids it — so a target that turned the current node into an
ending, auto, branch or random node, or gated away every choice, would leave an active session with
nothing it can submit (red-team F2). Adoption refuses the silent drop that load tolerates because there the
old epoch is still playable and staying pinned costs nothing; an author who means to drop a
variable writes a `migrateState` that drops it ([`16-content-epochs.md`](16-content-epochs.md) §5.5).

### 8.2 The Turn: `submitChoice` → Settle

The story-graph kind has exactly **one player action** — submit a choice — with no plan
and no multi-action week (the model that led the simulation kind to drop `executeAction`,
05 §6).

Throughout, **enter(nodeId)** sets `currentNodeId = nodeId` **and** does
`visitedCounts[nodeId] += 1` — so *every* entry counts, including settle pass-throughs
and the initial start node (§8.1). When the node `awaits` a result, it also does
`ticket += 1` (§8.1).

```text
submitChoice(state, choiceId, params):
  0. check params against the named choice's declarations (§4), before anything is
     emitted or changed. Only a shown choice declares anything — a showWhen-hidden or
     unknown choice declares nothing, so params never tell a hidden path from a missing one:
     a. a key the choice does not declare → unexpected_params (04 §3)
     b. a declared param missing, of the wrong type, not a finite integer, outside its
        bounds as resolved now, or not one of its values → invalid_param
  1. resolve the current node (must be a ChoiceNode) and the named choice
  2. reject if the choice is unavailable: showWhen false, or requirements unmet
     → return ValidationError with the reason (§8.3), no state change, and a
       player-facing `messages` entry built from the same messageKey (§3)
  3. apply the choice's effects (typed consequences, §5), then clamp
  4. the core appends `{ actionId: choiceId }`, with the params if any, to the
     envelope's actionLog
  5. transition: turn += 1, enter(choice.goto)
  6. SETTLE (below)
  7. evaluate achievements; append any newly-satisfied to unlockedAchievements
     and emit a StateChange for each (durable profile writes happen outside
     `advance`, which is pure — §7)
  8. return the new scene (§9), or the ending if status === "ended"
```

**Settle** — the pass-through resolution of non-choice nodes:

```text
settle(state):
  loop (guard: max SETTLE_STEPS, default 64):
    node = current node
    if node.kind == "choice"  → stop; the player acts next
    if node.kind == "ending"  → status = "ended", endingId = node.endingId; stop
    if node.kind == "auto"     → apply effects, clamp; turn += 1; enter(node.goto)
    if node.kind == "branch"   → arm = the first of node.branches whose `when` holds against
                                 the current state, else node.otherwise; apply its effects,
                                 clamp; turn += 1; enter(arm.goto). No RNG is drawn.
    if node.kind == "random"   → weightedPick a transition from the current RNG handle
                                 (the triggering action's stream, or system:"start" at
                                 createGame — 04 §4/§8);
                                 apply its effects, clamp; turn += 1; enter(its goto)
  if the guard trips → engine error (a content cycle of auto/branch/random nodes with no exit;
     Tier 2 validation warns on such cycles, the guard is the runtime backstop)
```

**A host's result** — `Kind.acceptResult` (04 §3), reached only through `Engine.reportResult`:

```text
acceptResult(state, report):
  checks, in this order, each refusing with no state change and nothing emitted:
  0. report.ticket is lastResult.ticket (§8.1), whatever the game's status or the
     report's resultId → already_accepted when report.values has exactly lastResult's
     keys with equal values, else conflicting_result
  1. the game has not ended, the current node awaits a result, and its `result` is
     report.resultId                                  → else no_pending_result (04 §12)
  2. report.ticket is the current ticket (§8.1)       → else stale_result
  3. report.values against the awaits' `values`, as §8.2 step 0 checks params: no key it
     does not declare, every declared value present, typed and in bounds as resolved now
                                                      → else invalid_result
  4. apply the awaits' effects, set_param reading report.values, then clamp, and set
     lastResult to { ticket: report.ticket, values: a copy of report.values }
  5. the core appends `{ result: report }` to the envelope's log (04 §2)
  6. transition: turn += 1, enter(awaits.goto)
  7. SETTLE, then achievements — §8.2 steps 6–8, exactly as a choice
```

The order is the point: a report for a wait the game has moved past is `stale_result` whatever
values it carries, so a host retrying a late report learns it is late, not that its values were
wrong. Any random node the settle reaches draws from the result's own stream,
`system:"result"` at its log position (04 §8), never a player action's.

Step 0 comes first for the same reason (S185): a host that retries a report the engine already
accepted — after a timeout, or a reload mid-request — must learn that, not that the wait is
over, which every later check would say. Equal values mean the retry is safe to drop; different
values for an accepted ticket mean the host disagrees with itself, a host defect. Neither
changes state or logs anything, so the reward is applied once and a session whose host retried
replays to the state of one that did not. `resultId` is not compared: the ticket alone names the
wait, and a retry that changed it is still a report for a settled step.

`createGame` **enters** `startNodeId` (so `visitedCounts[startNodeId]` becomes 1) and
runs `settle` once — drawing any start random transitions from the `system:"start"` RNG
stream (04 §4, §8) — so the first scene the player sees is already a choice or an ending.
`initialState` reports which: it returns an `InitialStateResult` (04 §3) whose `status` is
`"ended"` when the start settled onto an `EndingNode`. That is a **valid** campaign — a
vignette or a test fixture — and validation flags it `no_reachable_choice` at Tier 2 (§11),
not as an error.

### 8.3 Reason Codes

The codes this kind adds to the base set (`Kind.reasonCodes`, 04 §3, §12). Each needs a
localized message or registry validation fails (04 §12). They divide by *when they are
checked*, and the division matters because the two halves reach different audiences:

**Resolution codes — checked at advance time, reported to the player.** These ride out on a
rejected `AdvanceResult.error` during a turn.

| Code | When |
|---|---|
| `not_a_choice_node` | an action arrived while the current node is not a `ChoiceNode` — should be unreachable after settle |
| `unexpected_params` | a `params` key the named choice does not declare (§4) — every key, for a choice declaring none or one hidden or unknown |
| `invalid_param` | a declared parameter missing, of the wrong type, not a finite integer, outside its resolved bounds or not one of its values (§4, §8.2 step 0) |
| `already_accepted` | a host's report names the ticket of the last accepted result, with the same values (§8.2 step 0) — a retry, safe to ignore |
| `conflicting_result` | a host's report names the ticket of the last accepted result with different values (§8.2 step 0) — a host defect |
| `settle_guard_tripped` | `SETTLE_STEPS` exceeded — an auto/branch/random cycle with no exit (§8.2) |

**Validation codes — checked at registry build time, reported to the author.** These are
this kind's own `validateCampaign` findings (§11), and a player never sees one: a campaign
carrying any Tier-1 code among them never reaches a frozen registry at all (04 §11). They
are registered on `Kind.reasonCodes` alongside the resolution codes because the completeness
rule is the same one — every registered code owes a localized message (04 §12).

| Code | Tier | When |
|---|---|---|
| `invalid_story_graph_content` | 1 | `Campaign.content` is not shaped like story-graph content (§11, the shape rule) — at `content`, or at `content.<field>` for one top-level container |
| `invalid_kind` | 1 | `validateCampaign` was handed a campaign whose `kindId` is not `story-graph`, at `kindId` |
| `dangling_reference` | 1 | a `goto`, `transition.goto`, branch arm, `otherwise` or `awaits` `goto`, or `startNodeId` names no such node |
| `undeclared_variable` | 1 | a consequence, condition, interpolation or parameter bound names an undeclared variable |
| `invalid_consequence_value` | 1 | a consequence op, `set` value or `set_param` parameter does not suit the variable's type or range |
| `undeclared_param` | 1 | a `set_param` names a parameter its choice or `awaits` does not declare, or sits in an auto node's, random transition's or branch arm's effects (§5) |
| `invalid_param_declaration` | 1 | a choice's `params` or an `awaits` block's `values` is not an object, or one declaration has an unknown type, a bound that is neither a whole number nor `{ var }` naming a visible `int`, constant bounds with `min` above `max`, or enum `values` that are empty, repeated or not strings (§4) |
| `duplicate_id` | 1 | a node, choice, achievement or variable id is used twice |
| `missing_label_key` | 1 | a `visible: true` variable has no `labelKey` |
| `non_visible_variable_in_text` | 1 | text interpolates a hidden or undeclared variable |
| `invalid_transition_weight` | 1 | a `RandomTransition.weight` is not a positive integer, or a `random` node has no transitions |
| `empty_branch` | 1 | a `branch` node has no arms — it would always take `otherwise`, an `auto` node misnamed (§3), at the node id |
| `empty_result_values` | 1 | an `awaits` block declares no `values` — a result that reports nothing (§3), at `<node>.awaits.values` |
| `unknown_condition_field` | 1 | a `Condition` reads a field this kind does not define (04 §18) |
| `include_not_module` | 1 | an included campaign declares no `module` (§1.1), or its content reads the `ending` field |
| `exit_unmapped` | 1 | an include's `exits` misses one of the module's `endingId`s, or names one it does not have |
| `binding_undeclared` | 1 | a binding names a module variable not in `inputs`/`outputs`, or a host variable that is not declared |
| `binding_type_mismatch` | 1 | a bound pair is not assignable in the binding's direction (§5, `copy`) |
| `attachment_node_not_choice` | 1 | an attachment's `hostNodeId` names a node that is not a `ChoiceNode` |
| `attachment_choice_collision` | 1 | an attachment's choice id already exists on its host node |
| `unreachable_node` | 2 | no path from `startNodeId` reaches it |
| `unreachable_cycle` | 2 | a `choice`/`auto`/`branch`/`random` cycle with no exit to a choice or ending |
| `no_reachable_choice` | 2 | no `ChoiceNode` is reachable from the start — valid but non-interactive (04 §11) |
| `no_reachable_ending` | 2 | no reachable ending |

The six composition codes, `include_not_module` through `attachment_choice_collision`, are
raised by `composeContent` (§1.1), not `validateCampaign` — composition runs first, and
fails the same Tier-1 way (04 §11). Everything else a composed campaign can get wrong is
found by the ordinary checks on the composed result, without a code of its own: an exit target
or attachment `hostNodeId` that names no host node is `dangling_reference`, an alias that
collides with a host node id is `duplicate_id`, and a composed id is checked like any other.

**An audit code — carried on a `StateChange`, reported to nobody in particular.** It is
neither a rejection nor a validation finding, and it is registered here for the same single
reason both halves above are: `StateChange.reason` is typed `ReasonCode` and `visible` gates
client display (04 §12), so a code a client can be handed owes a resolvable message.

| Code | When |
|---|---|
| `consequence_applied` | the coalesced variable-write `StateChange` a resolved consequence emits (§5, 04 §12) — one per touched variable per batch, `visible` mirroring the variable's own declaration |

Its sibling `achievement_unlocked` (§7) is **not** here: it is base vocabulary (04 §12),
because the session store's profile upsert (04 §7.1) switches on it without knowing which
kind emitted it, whereas a consequence is this kind's own concept.

`unknown_condition_field` sits in the validation half because that is where it is *found* —
but it is also the one code here a resolution could in principle raise, if a condition
reached `advance` unvalidated. It cannot, on a frozen registry; the code is single, and which
half it is listed under is a statement about the checked path, not two different codes.

A `LocKey` that fails to resolve reuses the base `missing_string_key` (04 §12) rather than
adding a kind-owned code — it is the identical failure the core's own `titleKey` check
already names.

Reused from the base set: `unknown_action` (no such choice id on the current node),
`requirement_unmet` (shown but gated — carries `requirementFailKey` as its message),
`session_ended` (an action against an ended game), and S184's `no_pending_result`,
`stale_result` and `invalid_result` (§8.2, a host's result) — base rather than kind-owned
because `Engine.reportResult` raises two of them itself: `invalid_result` for a malformed
report, before any kind is asked, and `no_pending_result` for a game that is not active, once
the kind has had the chance to answer with a receipt. S185's `already_accepted` and
`conflicting_result` are kind-owned, because only this kind keeps a receipt to compare against.

> **A hidden choice is `unknown_action`, not `action_not_available`.** Submitting a choice
> whose `showWhen` fails returns exactly what a nonexistent choice id returns. The two
> cases are deliberately indistinguishable: a distinct code would let a client probe ids
> and confirm that a secret path exists, which is the one thing `showWhen` is for (§4, §9).

**Determinism.** Every random transition draws from the seeded RNG (core §3).
Given the same seed and the same action log, `settle` makes the same picks — so the
whole game replays byte-for-byte (§10). This is the concrete meaning of "deterministic"
for this kind.

### 8.4 Events

The operational events this kind emits, declared as `Kind.eventNames`
([`04-core.md`](04-core.md) §3) and namespaced `kind.story-graph.*`
([`05-observability.md`](05-observability.md) §9). They are emitted through `ctx.emit`
(04 §3.1), never returned, and never localized — a `StateChange` (§5) is what the *player*
is owed, and these are what a developer or a content author needs instead.

| Name (after `kind.story-graph.`) | Severity | Emitted at | `data` | Status |
|---|---|---|---|---|
| `settle.step` | `trace` | each iteration of the settle loop | `step`, `nodeId`, `nodeKind` | delivered |
| `node.entered` | `debug` | every `enter(nodeId)` — §8.2 | `nodeId`, `nodeKind`, `visitCount` | delivered |
| `random.picked` | `debug` | a `random` node chose a transition | `nodeId`, `goto`, `weight` | delivered |
| `settle.guard_tripped` | `error` | `SETTLE_STEPS` exceeded | `nodeId`; `reason` set | delivered |
| `choice.submitted` | `debug` | §8.2 step 1, on submission — before the id is resolved | `nodeId`, `choiceId` | delivered |
| `choice.rejected` | `info` | §8.2 step 2 | `choiceId`; `reason` set (§8.3) | delivered |
| `requirement.evaluated` | `trace` | §8.2 step 2, once per *evaluated* requirement leaf | `choiceId`, `satisfied` | delivered |
| `consequence.applied` | `debug` | §8.2 step 3, and every settle pass-through's own effects (§8.2's settle procedure) | `variable`, `op`, `clamped` | delivered |
| `achievement.unlocked` | `info` | §8.2 step 7 | `achievementId` | delivered |
| `ending.reached` | `info` | settle landed on an `EndingNode` | `endingId` | delivered |

> **All ten rows are delivered.** `Kind.eventNames` (04 §3) declares what a kind *may*
> emit, and the shipped `storyGraphKind` now declares and emits all ten. Adding an
> eleventh follows the same shape: declare it in `eventNames`, emit it at the step named
> above, and it needs no further redeciding — event names are a published identifier a
> sink filters on (05 §9), fixing the name before the emit site exists costs nothing, and
> this is safe precisely because of 05 §2: dropping every event changes nothing, so a
> not-yet-emitted event was never load-bearing.

Two of these carry most of the value, for the two audiences the events exist to serve:

- **`requirement.evaluated`** is the author's answer to *why was my choice greyed out*.
  It fires per requirement leaf rather than per choice, so a compound condition (§6) reports
  which clause failed — something the single `requirement_unmet` reason code (§8.3)
  deliberately cannot say, because the player is not owed the campaign's internals.

> **The walk short-circuits, and a leaf reports its effective contribution.** `all`/`any`
> stop exactly where `evaluateCondition` (04 §18) stops, so this walk decides the same trees
> the same way `showWhen` and `availableActions` decide them — and that parity is
> load-bearing rather than incidental. A comparison against a type-mismatched operand
> *throws*, so the guard-then-typed-compare idiom (`all: [x is set, x > 3]`) only stays a
> clean `requirement_unmet` rejection while the guard can stop the walk; evaluating every
> leaf eagerly would buy one extra `trace` event and turn that rejection into a thrown engine
> error on a campaign `availableActions` had already greyed out. Under `all`, the
> short-circuit lands on exactly the clause this event exists to name. Note this is the
> opposite of the world-graph's rule in [`12-world-graph-kind.md`](12-world-graph-kind.md)
> §9.1, deliberately: there the leaves are pure and an
> identical trace is the whole point, here they are not.
>
> **`satisfied` carries the parity of the enclosing `not`s**, not the leaf's raw result.
> `not: { achieved.bribed == true }` against a player who holds it is a requirement that
> *failed*; reporting `satisfied: true` because the leaf alone was true tells the author the
> opposite of what happened, and it is the only event that requirement produces. Only the
> reported value is negated — the tree still decides on raw results. Under `not: { all: […] }`
> De Morgan makes per-leaf negation a convention rather than a truth; emitting once for the
> whole `not` subtree would always be truthful but drops the one-event-per-leaf property this
> section leans on, so parity is the deliberate trade.

> **`choice.submitted` fires on submission, before the id has been resolved**, so it carries
> whatever `choiceId` the caller sent — including one naming no choice, or one whose
> `showWhen` fails. That is the point: an unknown or hidden id then shows as a
> `choice.submitted`/`choice.rejected` pair rather than as silence, and silence is the hardest
> thing to debug in a stream. It is a deliberate exception to 05 §8's rule that
> `core.action.rejected` omits an unresolved `actionId` — the core's rule protects a *hosted
> operator's* log from arbitrary caller text, and this event is namespaced to one kind and
> emitted at `debug`, where a host running `nullEmitter` (05 §2) never sees it at all. A host
> that does raise the level and does not want caller-supplied ids should filter this name.
- **`random.picked`** is the developer's answer to *why did this replay diverge*. Paired
  with `node.entered` and `visitCount`, a stream diff localizes a determinism failure to
  one transition, instead of to a `serialize()` byte offset.

> **`visitCount` on `node.entered`, and why it is worth logging.** Every entry counts,
> including settle pass-throughs and the initial start node (§8.2) — a rule that is easy to
> state and easy to get subtly wrong, since the Bureaucracy loop's `office_visits ≥ 3` gate
> (§12) depends on it. Emitting the count at each entry makes an off-by-one visible at the
> step that caused it rather than several turns later, when a gate fails to open.

### 8.5 Terminal Identity

`Kind.outcome` ([`04-core.md`](04-core.md) §3) returns this kind's terminal identity for the
replay oracle ([`07-replay.md`](07-replay.md) §3.3):

```typescript
outcome(state: StoryGraphKindState): { terminal: boolean; terminalId: string | null; endingId: string | null }

terminalCount(campaign: Campaign): number   // distinct `endingId`s across the campaign's EndingNodes
```

`endingId` when the game has settled onto an `EndingNode` (§8.2), `null` while it is still
active. Nothing else — not `turn`, not variable values, not `visitedCounts`.

**`terminalId` is `endingId`**, and the two fields are the same value under two names on
purpose: `terminalId` is the cross-kind floor ([`04-core.md`](04-core.md) §3.2) a host reads
without knowing which kind it holds, and `endingId` is this kind's own name for it, kept so
nothing that already reads it has to change. `terminal` is `status === "ended"`, which for this
kind is exactly "`endingId` is set" — stated as its own field because §3.2 requires the two
facts to stay separable for kinds where they are not the same.

**`terminalCount` counts distinct `endingId`s, not `EndingNode`s.** Two nodes may legitimately
publish one ending — the same conclusion reached by different routes — and a progress denominator
that counted nodes would tell a player there are more endings than the campaign can produce. It
is pure over `campaign.content`: it reads the node map, never state, never a profile. This is
the denominator in `CampaignProgress.total` ([`04-core.md`](04-core.md) §7.3); the numerator is
the profile's, and this kind never sees it.

> **Why so little.** The oracle compares games across engine versions, and anything that a
> content rebalance may legitimately change would report as a regression. An ending id is a
> published id, stable by the same rule that governs every other id (04 §17), so it survives
> a rebalance and a serialization change alike. `turn` and variables do not, which is why
> they are excluded here even though they are more informative in a debugger.

---

## 9. Projection — What a Client Sees

Clients receive a projection, never raw state (architecture §7). For the story-graph
kind:

`StoryGraphView` is the `kindView` inside the core's `PlayerView`
([`04-core.md`](04-core.md) §9), and it carries **only what the generic surface does not**.
The scene text is `Scene.body`, the choice list is `Scene.actions`, and `gameId`/`status`
are on `Scene` / `PlayerView` already (04 §6, §9) — repeating any of them here would put
one value in two places, the drift this kind has already been bitten by twice
(§8.1, §1).

```typescript
interface StoryGraphView {
  turn: number;
  stats: VisibleStat[];            // visible: true variables, with their labels
  unlockedAchievements: string[];  // unlocked — including hidden ones, from the moment they unlock (§7)
  ending?: { endingId: string; outcome: "win" | "loss" | "neutral" };
  choiceParams?: Record<string, Record<string, ResolvedParamDecl>>; // choice id → its params (below)
  awaitedResult?: string;          // the result id the current node awaits (S184, below)
}

type ResolvedParamDecl =           // a ParamDecl (§4) with every bound read from current state
  | { type: "int"; min: number; max: number }
  | { type: "bool" }
  | { type: "enum"; values: string[] };

interface VisibleStat {
  var: string;                    // the declared variable name
  labelKey: LocKey;               // required by §2 when visible
  value: VarValue;
  min?: number;                   // the declared clamp floor (§2), when the declaration has one
  max?: number;                   // the declared clamp ceiling (§2), when the declaration has one
}
```

**`min` and `max` mirror `VariableDecl` (§2) exactly, including its optionality.** They are
present when the declaration declares them and absent otherwise — which for the shipped
campaigns means every visible stat carries both, since every one is a bounded `int`. A `bool`
or `enum` stat carries neither, because §2 gives it neither.

They are here because without them a client rendering "3 / 12" had to reach into
`Campaign.content` for the bound, and `content` is `unknown` to everything above the kind
([`04-core.md`](04-core.md) §10.1). A downstream host did exactly that, structurally and
defensively. **That is this ledger's failure mode running in the other direction:
`CLAUDE.md`'s envelope-duplication entries track a kind carrying a field something else owns;
this was a projection *omitting* a field, which forces every client past the boundary to
recover it.** Both end with the boundary no longer load-bearing, and the fix for the omission
is the same as for the duplication — put the field in exactly one place, here, and let clients
read it there.

**Copying a declared bound into the view is not duplication.** The declaration in §2 is the
sole authority and nothing writes back to it; the view narrows content for a reader that has no
route to content, which is what a projection is for. The value copied is authored data a
rebalance may change freely — unlike a *terminal* id, it is never compared across engine
versions.

> **The enum analogue is a real gap and is deliberately not closed here.** A visible `enum`
> stat's `values` set is unreachable by the same argument that made `min`/`max` unreachable. No
> campaign declares a visible `enum` — every visible stat in the shipped set is a bounded `int`
> — so adding the field now would ship public surface with no consumer and no test that could
> fail. Registered rather than fixed; the day a campaign declares one, this is the paragraph
> that says what to do.

The choices a player may pick are the core's `AvailableAction[]` (04 §6), produced by
this kind's `availableActions`: `showWhen`-failing choices are **omitted entirely**, and
a shown-but-ungated choice carries `available: false` with `reasonKey` =
`requirementFailKey` (§4). There is no separate story-graph choice type.

**`choiceParams` is where a client learns what to send (S178).** `AvailableAction` carries no
parameter schema, so the view maps the id of each shown choice at the current node that
declares parameters to those declarations, every bound resolved against current state. A
requirement-gated choice is included, so a client can render its inputs disabled; a
`showWhen`-hidden one is not. The field is absent when no shown choice declares any, and at an
ending, so every campaign without parameters projects exactly what it did before. A resolved
bound is a visible variable's value (§4), so this reveals nothing `stats` does not.

**`awaitedResult` names what the game is waiting on, and nothing more (S184).** It is the
current node's `awaits.result`, absent when the node awaits none and at an ending. A client can
say "waiting for the wave to end"; it is never told the ticket or the bounds, which are the
host's through `Engine.pendingResult` (04 §4), because a client has no way to report a result
and no use for them.

**Excluded from the projection:** non-visible variables, `visitedCounts`, the action log,
achievement conditions, and any hidden achievement not yet unlocked. A `showWhen`-hidden
choice is omitted entirely — the client cannot know a secret path exists. This is what
stops a client (or an AI agent over MCP) from seeing state the player shouldn't.

---

## 10. Determinism, Save, Versioning

All three are core mechanisms; the story-graph kind only supplies its state shape.

- **Save** = the serialized core `GameState` envelope (which carries
  `campaignVersion`, `seed`, `actionLog`, and this kind's `kindState`), in a
  `SaveEnvelope` ([`04-core.md`](04-core.md) §10.2).
- **Determinism harness** — a `{ config, actionLog }` fixture
  ([`04-core.md`](04-core.md) §14) replays to a
  byte-identical `serialize()`, via the golden-file + property tests of §18.4 there.
- **Versioning / migration** — a save records the `campaignVersion` it was made under.
  Loading against a *different* published version runs migration, which must map old
  node ids forward or fail loudly rather than strand the player on a node that no longer
  exists (architecture §8). A migrated save is marked not-replay-compatible.

---

## 11. Validation, Story-Graph-Specific

Tiered as in the architecture §9.

**Tier 1 — load-time, hard fail:**

- **The shape rule, checked before every other rule here.** `Campaign.content` is a plain
  object; `variables` and `nodes` are plain objects, `achievements` is an array and
  `startNodeId` a string. A content root that is not a plain object, or one carrying none of
  the four fields, is one `invalid_story_graph_content` at `content`; a missing or mistyped
  container is one at `content.<field>`. No other check runs on content that fails it, and a
  check that would throw on a malformed entry below the containers reports the same code at
  `content` instead. `composeContent` applies the same rule to the host and to each included
  module before composing, a module's path naming its include's alias. `validateCampaign`
  refuses a campaign of another kind with `invalid_kind` at `kindId`. This is the boundary
  `campaign.content` crosses as `unknown`; past it, the kind reads content through one
  accessor rather than a cast at each site (S142).
- `startNodeId` exists; every `goto`, every random `transition.goto`, and every branch arm's
  and `otherwise`'s `goto` resolves to a real node.
- Every `branch` node has at least one arm (`empty_branch`), and every arm's `when` reads only
  fields this kind defines (`unknown_condition_field`).
- Every variable in a consequence, condition, or text interpolation is declared.
- Every consequence op suits its variable's type; every `set` value is in range / a
  valid enum member.
- Every `LocKey` is present in `strings`.
- No node id, choice id, achievement id, or variable name is duplicated.
- A `visible: true` variable has a `labelKey`; text interpolates only visible variables.
- Every `RandomTransition.weight` is a **positive integer**, and every `random` node has
  at least one transition — `weightedPick` throws otherwise (04 §8), so this is a
  load-time rule, not a runtime crash.
- Every `copy` reads a declared variable assignable to its target (§5).
- Every choice's `params` is well formed, and every `{ var }` bound names a declared visible
  `int` (§4, `invalid_param_declaration`, `undeclared_variable`).
- Every `set_param` names a parameter its own choice declares (`undeclared_param`), and every
  value that parameter admits suits its variable (§5, `invalid_consequence_value`).
- Every `awaits` block declares at least one value (`empty_result_values`), its `values` are
  well formed as a choice's `params` are (`invalid_param_declaration`), its `goto` resolves
  (`dangling_reference`), and its `set_param`s name its own `values` (S184).
- No authored id, alias or `LocKey` contains `:` (04 §17, *Composed ids*).
- A composed campaign passes every check above **as composed** (§1.1): composition runs first
  and fails with its own six codes (§8.3) before any of these runs.

**Tier 2 — load-time, warning:**

- Unreachable nodes — no path from `startNodeId` reaches them (the source's "detect dead
  branches"). An `awaits` block's `goto` is a path, as a choice's is.
- A `choice`/`auto`/`branch`/`random` cycle with no exit to a choice or ending (would trip the
  settle guard at runtime). Tier 2 reads content, not state, so it follows **every** arm of a
  branch and its `otherwise`: a node behind an arm no state satisfies is not reported here.
- A campaign with no reachable ending.
- `no_reachable_choice` — no `ChoiceNode` is reachable from `startNodeId`, so the campaign
  settles straight to an ending and the player never acts (§8.2). Valid but
  non-interactive (04 §11).

**Tier 3 — simulation-time (§18.5 there):** a choice whose `requirements` no reachable
state can satisfy; an ending no path reaches. The search follows only the arm each state it
explores takes, as settle does, so an ending behind an arm no reachable state satisfies is
reported here.
It does not follow an `awaits` block's `goto` (S184): the search has no host to ask for the
reported values, so a node reachable only through a result is reported unreachable here, a
false positive Tier 2 does not share (`90-decisions.md`, the open register).

---

## 12. Worked Example — The MVP Bureaucracy Arc

This is the concrete MVP content ([`MVP.md`](MVP.md)): ~6 nodes, typed variables, a
requirement-gated retry, a loop with visit counts, a seeded random node, and the
"It Builds Character" achievement. Authoring form (the build step derives the string
table — [`04-core.md`](04-core.md) §10.1).

```yaml
id: bulgaria-bureaucracy
version: "0.1.0"
kind: story-graph
title: "Bulgaria — The Bureaucracy Arc"
startNodeId: municipality

variables:
  documents_collected: { type: bool, initial: false }
  certificate_fresh:   { type: bool, initial: true }
  patience:            { type: int,  initial: 10, min: 0, max: 10, visible: true, labelKey: stat.patience }
  office_visits:       { type: int,  initial: 0,  min: 0 }
  builds_character:    { type: bool, initial: false }

achievements:
  - id: it_builds_character
    nameKey: ach.builds_character.name        # "It Builds Character"
    descriptionKey: ach.builds_character.desc
    condition: { field: var.builds_character, operator: equals, value: true }
    hidden: true

nodes:
  municipality:
    kind: choice
    textKey: node.municipality.text            # arrive 08:03; "Closed until 11:30"
    choices:
      - id: wait
        labelKey: choice.wait
        effects: [ { op: decrement, var: patience, by: 2 } ]
        goto: clerk_review
      - id: coffee
        labelKey: choice.coffee                # meet the mayor's cousin
        effects: [ { op: set, var: documents_collected, value: true } ]
        goto: clerk_review

  clerk_review:
    kind: random                               # she smiles... or she doesn't
    textKey: node.clerk_review.text
    transitions:
      - weight: 3
        effects: [ { op: set, var: certificate_fresh, value: false } ]
        goto: expired                          # a certificate is now over three months old
      - weight: 1
        goto: room_14                          # you are sent onward

  expired:
    kind: choice
    textKey: node.expired.text
    choices:
      - id: begin_again
        labelKey: choice.begin_again
        effects: [ { op: decrement, var: patience, by: 3 } ]
        goto: municipality                     # the loop
      - id: question_reality
        labelKey: choice.question_reality
        requirements: { field: var.patience, operator: less_or_equal, value: 3 }
        requirementFailKey: req.too_much_patience
        goto: reward                           # only the truly worn-down may pass

  room_14:
    kind: auto
    textKey: node.room_14.text                 # Room 14 sends you to Room 6
    effects: [ { op: increment, var: office_visits, by: 1 } ]
    goto: room_6

  room_6:
    kind: choice
    textKey: node.room_6.text                  # everything happens in Room 14
    choices:
      - id: continue_cycle
        labelKey: choice.continue_cycle
        effects: [ { op: increment, var: office_visits, by: 1 } ]
        goto: room_14                          # the other loop
      - id: go_home
        labelKey: choice.go_home
        requirements: { field: var.office_visits, operator: greater_or_equal, value: 3 }
        requirementFailKey: req.not_yet_broken
        goto: reward

  reward:
    kind: auto
    textKey: node.reward.text                  # €300 and 28 years of legal responsibility
    effects: [ { op: set, var: builds_character, value: true } ]
    goto: ending_character

  ending_character:
    kind: ending
    textKey: node.ending.text
    endingId: it_builds_character
    outcome: neutral
```

What this exercises, one-to-one against the MVP Definition of Done:

- **Typed variables** (bool/int), visible stat (`patience`), clamping (`min`/`max`).
- **Requirement-gated choices** with reasons (`question_reality`, `go_home`).
- **A loop** via self-referential `goto` and **visit counts** (`office_visits >= 3`).
- **A seeded random node** (`clerk_review`) — reproducible from the seed.
- **An achievement** firing once from a variable set at the reward.
- **Two clients** run this identically; **projection** hides `certificate_fresh`,
  `office_visits`, `builds_character`, the visit counts, and the seed.

---

## 13. Judgement Calls

| § | Call | Revisit when |
|---|---|---|
| §2 | Dropped `string` variable type; `enum` covers fixed sets | A campaign needs free text in state |
| §5 | No `unlock` consequence; achievements are conditions over a set variable | Authoring proves it verbose |
| §5 | Built-in `turn` is a pure transition count; time skips are author variables | A kind-level clock is wanted |
| §8.2 | `SETTLE_STEPS` guard default 64 | Profiling or a legitimately deep auto-chain |
| §3 | Five node kinds (choice/random/auto/branch/ending); `auto` is arguably a one-transition `random`, or a `branch` with only `otherwise` (S179 forbids that, `empty_branch`) | Simplification pass finds `auto` redundant |
| §6/§8.2 | `visited` counts *every* entry (settle pass-throughs + start node), so it works on auto/branch/random nodes | Authors want "times rested here" only |
| §1.1 | A module's exits are its distinct `endingId`s, not a declared list | A module needs two exits from one ending, or an exit that is not an ending |
| §1.1 | Module entry and exits are synthesized `auto` nodes, so each costs a `turn` and a visit | A campaign needs a module crossing to be invisible to `turn` |
| §1.1 | A module reading `ending` is not includable, rather than rewritten | A module needs its own "how did I leave" signal — an output variable already gives it |
| §1.1 | Attachments only append a choice; they cannot edit, remove or reorder host content | A pack needs to replace a host path, not add one |
