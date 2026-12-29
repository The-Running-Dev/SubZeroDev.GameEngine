/**
 * Simulation kind — Tier 1/2 content validation (10-simulation-kind.md §14; W52).
 *
 * Contract: `10-simulation-kind.md` §14.
 *
 * **Covers every collection `SimulationCampaign` (`campaign.ts`, W52) now carries** — the
 * full §7.2–§7.10 content surface, replacing the two-collection scope (`goals` alone) this
 * file had before W52. Every check runs independently and collects into one report —
 * nothing short-circuits, matching `kinds/story-graph/validate.ts`'s own style.
 *
 * **Scoped exactly like `source.ts`'s own authoring surface, not every `LocKey` this kind's
 * content can carry.** `validateLocKeys` below checks the same top-level identity/label
 * fields `source.ts` converts to `AuthoredText` — a handful of deeply-nested fields
 * (`Requirement.messageKey`, `TerminationRule.messageKey`, `EventChoice.labelKey`,
 * `EventOutcome.messages[].key`) have no authoring path onto `strings` yet either (`source.ts`
 * leaves them plain `LocKey`), so checking them here would validate a promise this unit's own
 * authoring surface doesn't keep. Revisit both together.
 *
 * **Cross-reference checks cover exactly what §14 names, not every plausible one.**
 * `OpportunityDefinition.targetId`'s `"business"` `kind` now resolves against
 * `content.businesses` (§7.12, W101) — every `OpportunityKind` maps onto a real type.
 * `Reward.target`/`value`
 * are untyped (`content.ts`'s own "provisional, not resolved here" callout on `Reward`), so
 * Tier 2's "no Reward ... ever references" clause is read as "no `Reward` of the matching
 * `counter`/`flag` type" for the achievement check below, not as a general reference scan
 * over every `Reward.target` — the same reason `Reward`'s payload isn't narrowed elsewhere.
 */

import type { Campaign } from "../../core/registry/types.js";
import type { LocKey } from "../../core/localization/types.js";
import type { ValidationError, ValidationResult, ValidationWarning } from "../../core/validation/types.js";
import type { Condition } from "../../core/condition/types.js";
import type { ActionType } from "./plan.js";
import { simulationContent, type EmploymentRules, type RaiseRules, type SimulationCampaign, type SimulationFixedTimeAction } from "./campaign.js";
import type { EvictionStage, NeedKey } from "./actor.js";
import type { Modifier } from "./state.js";
import type { PerformanceFactor, Reward, Requirement } from "./content.js";
import { derivedValueResolver } from "./derived.js";
import { SIMULATION_REASON_CODES } from "./reasons.js";
import { AGENT_STRATEGIES } from "./agentStrategies.js";
import { COLLECTION_FIELDS } from "./collectionFields.js";
import { ceilingFits } from "./performance.js";
import { count } from "../shape.js";

function error(code: string, path: string): ValidationError {
  return { code, messageKey: `simulation.reason.${code}`, path };
}

function warning(code: string, path: string): ValidationWarning {
  return { code, messageKey: `simulation.reason.${code}`, path };
}

function missingStringKey(path: LocKey): ValidationError {
  return { code: "missing_string_key", messageKey: "core.reason.missing_string_key", path };
}

function readOnlyField(path: string): ValidationError {
  return { code: "read_only_field", messageKey: "core.reason.read_only_field", path };
}

// ---------------------------------------------------------------------------
// Shared helpers — duplicate ids, LocKeys, Modifier addressing
// ---------------------------------------------------------------------------

/** No two entries of one content collection share an `id` — §14's Tier 1 rule, applied
 *  independently per collection (each call site names its own `code`/`path` family). */
function duplicateIds(items: readonly { id: string }[]): string[] {
  const dupes: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) dupes.push(item.id);
    seen.add(item.id);
  }
  return dupes;
}

/** The addressable stored fields a `Modifier` may target — §6.1's base/derived split, plus
 *  `calendar.committedTimeUnits` (`modifiers.ts`'s `time_commit` exception). Anything else —
 *  one of §6.1's four read-only formula paths, or a name this kind's addressing scheme has
 *  no field for — is `read_only_field`. */
const WRITABLE_TARGET_PREFIXES = ["player.needs.", "player.attributes.", "player.skills.", "player.reputation."];

function isWritableModifierTarget(target: string): boolean {
  return target === "calendar.committedTimeUnits"
    || WRITABLE_TARGET_PREFIXES.some((prefix) => target.startsWith(prefix));
}

/** Every `Modifier` a content definition carries targets a writable stored field. Reused
 *  across `startingEffects`, `ItemDefinition.effects`, `TraitDefinition.effects`, and every
 *  `DifficultyDefinition` modifier list. */
function validateModifiers(modifiers: readonly Modifier[]): ValidationError[] {
  const errors: ValidationError[] = [];
  for (const modifier of modifiers) {
    if (derivedValueResolver.isReadOnly(modifier.target) || !isWritableModifierTarget(modifier.target)) {
      errors.push(readOnlyField(modifier.target));
    }
  }
  return errors;
}

/** §7.1: an id used as a collection's natural key (`world.npcs.<id>`,
 *  `player.education.enrollments.<courseId>`, `world.jobMarket.openings.<jobId>`,
 *  `player.career.pendingApplications.<jobId>`) may not be all-digits — indistinguishable
 *  from the rejected numeric-index form otherwise. Applies to `NPCDefinition.id`,
 *  `CourseDefinition.id`, and (W53) `JobDefinition.id` — every content id this campaign
 *  shape declares that is ever used as a natural key (`campaign.ts`'s own §7.1 addressing
 *  table; `resolvers.ts`'s `search_for_work`/`apply_for_job`). */
function validateNaturalKeyIds(ids: readonly string[]): ValidationError[] {
  return ids.filter((id) => /^\d+$/.test(id)).map((id) => error("numeric_natural_key", id));
}

// ---------------------------------------------------------------------------
// Tier 1 — duplicate ids
// ---------------------------------------------------------------------------

function validateDuplicateIds(content: SimulationCampaign): ValidationError[] {
  return [
    ...duplicateIds(content.jobs).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.courses).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.housing).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.items).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.events).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.npcs).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.goals).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.scenarios).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.difficulties).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.opportunities).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.achievements).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.headlines).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.employers).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.locations).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.backgrounds).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.traits).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.skills).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.projects).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.businesses).map((id) => error("duplicate_id", id)),
    ...duplicateIds(content.eventChains ?? []).map((id) => error("duplicate_id", id)),
    // RivalConfig.agentId (§7.8, W101) — unique within its own scenario's `rivals` array,
    // not across the whole campaign (AgentState.id only needs to be unique within the one
    // WorldState.agents array it populates).
    ...content.scenarios.flatMap((s) => duplicateIds((s.rivals ?? []).map((r) => ({ id: r.agentId }))))
      .map((id) => error("duplicate_id", id)),
  ];
}

// ---------------------------------------------------------------------------
// Tier 1 — cross-references (§14's named list, exactly)
// ---------------------------------------------------------------------------

function validateReferences(content: SimulationCampaign): ValidationError[] {
  const errors: ValidationError[] = [];
  const jobIds = new Set(content.jobs.map((j) => j.id));
  const courseIds = new Set(content.courses.map((c) => c.id));
  const housingIds = new Set(content.housing.map((h) => h.id));
  const itemIds = new Set(content.items.map((i) => i.id));
  const npcIds = new Set(content.npcs.map((n) => n.id));
  const goalIds = new Set(content.goals.map((g) => g.id));
  const locationIds = new Set(content.locations.map((l) => l.id));
  const backgroundIds = new Set(content.backgrounds.map((b) => b.id));
  const businessIds = new Set(content.businesses.map((b) => b.id));

  // PromotionPath.toJobId → JobDefinition
  for (const job of content.jobs) {
    for (const path of job.promotionPaths) {
      if (!jobIds.has(path.toJobId)) errors.push(error("dangling_reference", path.toJobId));
    }
  }

  // ScenarioDefinition's own five reference fields
  for (const scenario of content.scenarios) {
    for (const id of scenario.startingBackgroundIds) {
      if (!backgroundIds.has(id)) errors.push(error("dangling_reference", id));
    }
    if (!housingIds.has(scenario.startingHousingId)) {
      errors.push(error("dangling_reference", scenario.startingHousingId));
    }
    if (!locationIds.has(scenario.startingLocationId)) {
      errors.push(error("dangling_reference", scenario.startingLocationId));
    }
    for (const id of scenario.goalIds) {
      if (!goalIds.has(id)) errors.push(error("dangling_reference", id));
    }
    for (const entry of scenario.startingInventory) {
      if (!itemIds.has(entry.definitionId)) errors.push(error("dangling_reference", entry.definitionId));
    }
    // RivalConfig.startingBackgroundId (§7.8, W101) → BackgroundDefinition — the same
    // reference the player's own startingBackgroundIds check makes, above.
    for (const rival of scenario.rivals ?? []) {
      if (!backgroundIds.has(rival.startingBackgroundId)) {
        errors.push(error("dangling_reference", rival.startingBackgroundId));
      }
      if (!(rival.strategyId in AGENT_STRATEGIES)) {
        errors.push(error("unknown_rival_strategy", rival.strategyId));
      }
    }
  }

  // EmployerDefinition.jobIds / .npcIds → JobDefinition / NPCDefinition
  for (const employer of content.employers) {
    for (const id of employer.jobIds) {
      if (!jobIds.has(id)) errors.push(error("dangling_reference", id));
    }
    for (const id of employer.npcIds) {
      if (!npcIds.has(id)) errors.push(error("dangling_reference", id));
    }
  }

  // LocationDefinition.connections → LocationDefinition (the adjacency graph)
  for (const location of content.locations) {
    for (const id of location.connections) {
      if (!locationIds.has(id)) errors.push(error("dangling_reference", id));
    }
  }

  // OpportunityDefinition.targetId → whichever type its own `kind` names.
  for (const opportunity of content.opportunities) {
    let resolves: boolean;
    switch (opportunity.kind) {
      case "job_offer":
      case "promotion":
        resolves = jobIds.has(opportunity.targetId);
        break;
      case "course_place":
        resolves = courseIds.has(opportunity.targetId);
        break;
      case "housing":
        resolves = housingIds.has(opportunity.targetId);
        break;
      case "social":
        resolves = npcIds.has(opportunity.targetId);
        break;
      case "business":
        resolves = businessIds.has(opportunity.targetId);
        break;
    }
    if (!resolves) errors.push(error("dangling_reference", opportunity.targetId));
  }

  // EventDefinition.chainId → EventChainDefinition (§7.13, W102) — the check that makes
  // `scope` reliably present for every chain that can actually fire, which §2.2's seeding
  // rule depends on.
  const chainIds = new Set((content.eventChains ?? []).map((c) => c.id));
  for (const event of content.events) {
    if (event.chainId !== undefined && !chainIds.has(event.chainId)) {
      errors.push(error("dangling_reference", event.chainId));
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Tier 1 — every top-level LocKey field this campaign shape's authoring surface produces
// ---------------------------------------------------------------------------

function validateLocKeys(content: SimulationCampaign, strings: ReadonlyMap<LocKey, string>): ValidationError[] {
  const errors: ValidationError[] = [];
  const check = (key: LocKey): void => {
    if (!strings.has(key)) errors.push(missingStringKey(key));
  };

  check(content.descriptionKey);
  check(content.sceneTemplateKey);
  check(content.actionLabelKeys.planAdd);
  check(content.actionLabelKeys.planRemove);
  check(content.actionLabelKeys.planClear);
  check(content.actionLabelKeys.endWeek);

  for (const job of content.jobs) { check(job.titleKey); check(job.descriptionKey); }
  for (const course of content.courses) { check(course.nameKey); check(course.descriptionKey); }
  for (const housing of content.housing) { check(housing.nameKey); check(housing.descriptionKey); }
  for (const item of content.items) { check(item.nameKey); check(item.descriptionKey); }
  for (const event of content.events) { check(event.titleKey); check(event.descriptionKey); }
  for (const npc of content.npcs) {
    check(npc.nameKey);
    check(npc.descriptionKey);
    for (const memory of npc.startingMemories ?? []) check(memory.descriptionKey);
  }
  for (const goal of content.goals) { check(goal.labelKey); check(goal.descriptionKey); }
  for (const scenario of content.scenarios) { check(scenario.nameKey); check(scenario.descriptionKey); }
  for (const difficulty of content.difficulties) { check(difficulty.labelKey); }
  for (const opportunity of content.opportunities) { check(opportunity.nameKey); check(opportunity.descriptionKey); }
  for (const achievement of content.achievements) { check(achievement.nameKey); check(achievement.descriptionKey); }
  for (const headline of content.headlines) { check(headline.textKey); }
  for (const employer of content.employers) { check(employer.nameKey); }
  for (const location of content.locations) { check(location.nameKey); check(location.descriptionKey); }
  for (const background of content.backgrounds) { check(background.nameKey); check(background.descriptionKey); }
  for (const trait of content.traits) { check(trait.nameKey); check(trait.descriptionKey); }
  for (const skill of content.skills) { check(skill.nameKey); }
  for (const project of content.projects) { check(project.nameKey); check(project.descriptionKey); }
  for (const business of content.businesses) { check(business.nameKey); check(business.descriptionKey); }
  for (const scenario of content.scenarios) {
    for (const rival of scenario.rivals ?? []) check(rival.displayNameKey);
  }

  for (const effect of content.startingEffects ?? []) check(effect.descriptionKey);

  return errors;
}

// ---------------------------------------------------------------------------
// Tier 1 — Modifier addressing, across every content collection that carries one
// ---------------------------------------------------------------------------

function validateAllModifiers(content: SimulationCampaign): ValidationError[] {
  const errors: ValidationError[] = [];
  for (const effect of content.startingEffects ?? []) errors.push(...validateModifiers(effect.modifiers));
  for (const item of content.items) errors.push(...validateModifiers(item.effects));
  for (const trait of content.traits) errors.push(...validateModifiers(trait.effects));
  for (const difficulty of content.difficulties) {
    errors.push(...validateModifiers(difficulty.economyModifiers));
    errors.push(...validateModifiers(difficulty.needDriftModifiers));
    errors.push(...validateModifiers(difficulty.rivalStartingAdvantages));
  }
  for (const scenario of content.scenarios) {
    for (const rival of scenario.rivals ?? []) errors.push(...validateModifiers(rival.initialConditions ?? []));
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Tier 1 — natural-key ids may not be all-digits
// ---------------------------------------------------------------------------

function validateNaturalKeys(content: SimulationCampaign): ValidationError[] {
  return [
    ...validateNaturalKeyIds(content.npcs.map((n) => n.id)),
    ...validateNaturalKeyIds(content.courses.map((c) => c.id)),
    // W53's resolvers.ts addresses JobOpening/JobApplication by job id
    // (world.jobMarket.openings.<jobId>.*, player.career.pendingApplications.<jobId>.*) —
    // the same natural-key addressing npcs/courses already require this check for.
    ...validateNaturalKeyIds(content.jobs.map((j) => j.id)),
  ];
}

// ---------------------------------------------------------------------------
// Tier 1 — attendance-tracking window (§7.11, §14)
// ---------------------------------------------------------------------------

/** `SimulationCampaign.attendanceTracking.windowWeeks` (§7.11), when present, must be a
 *  positive integer — zero, negative, and non-integer values are rejected (§14). */
function validateAttendanceTracking(content: SimulationCampaign): ValidationError[] {
  const config = content.attendanceTracking;
  if (config === undefined) return [];
  if (!Number.isInteger(config.windowWeeks) || config.windowWeeks <= 0) {
    return [error("invalid_attendance_window", "attendanceTracking.windowWeeks")];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Tier 1 — campaign physics (§7.14, §14)
// ---------------------------------------------------------------------------

/** `NeedKey`'s members, keyed exhaustively so a need added to or removed from `NeedState` fails
 *  typecheck until this closed union follows. */
const NEED_KEYS: Readonly<Record<NeedKey, true>> = { health: true, energy: true, happiness: true, stress: true, satiety: true };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/** `SimulationFixedTimeAction`'s members, keyed exhaustively for the same reason as
 *  `NEED_KEYS`: a fixed-price action added to or removed from the union fails typecheck until
 *  this follows. */
const FIXED_TIME_ACTIONS: Readonly<Record<SimulationFixedTimeAction, true>> = {
  search_for_work: true, apply_for_job: true, negotiate_job_terms: true, work_overtime: true,
  study: true, move_housing: true, borrow_money: true, repay_debt: true, deposit_savings: true, withdraw_savings: true,
  invest: true, shop: true, repair_item: true, sell_item: true, socialize: true, exercise: true,
  start_project: true, start_business: true, eat: true, rest: true, enroll_course: true,
  attend_class: true, withdraw_course: true, pay_bills: true, accept_opportunity: true,
  decline_opportunity: true, operate_business: true,
};

type TuningRecordField = "needDriftPerWeek" | "actionTimeCosts" | "eatNeedDeltas" | "restNeedDeltas" | "exerciseNeedDeltas";

/** The §7.14 record fields, each with its closed key union and its value rule. Need deltas are
 *  signed; an action's time cost cannot be negative. */
const RECORD_RULES: readonly (readonly [TuningRecordField, Readonly<Record<string, true>>, ScalarRule])[] = [
  ["needDriftPerWeek", NEED_KEYS, "integer"],
  ["actionTimeCosts", FIXED_TIME_ACTIONS, "nonnegative_integer"],
  ["eatNeedDeltas", NEED_KEYS, "integer"],
  ["restNeedDeltas", NEED_KEYS, "integer"],
  ["exerciseNeedDeltas", NEED_KEYS, "integer"],
];

/** The §7.14 record fields, when present. One error per offending key: a key outside the
 *  field's closed union is `unknown_tuning_key` and its value is not also checked; a value
 *  that breaks the field's rule is `invalid_tuning_value`. A non-object field is one
 *  `invalid_tuning_value` at the field. Absence is never an error. */
function validateTuningRecords(content: SimulationCampaign): ValidationError[] {
  const errors: ValidationError[] = [];
  for (const [field, keys, rule] of RECORD_RULES) {
    const record: unknown = content[field];
    if (record === undefined) continue;
    if (!isPlainObject(record)) {
      errors.push(error("invalid_tuning_value", field));
      continue;
    }
    for (const key of Object.keys(record)) {
      const path = `${field}.${key}`;
      if (!Object.prototype.hasOwnProperty.call(keys, key)) {
        errors.push(error("unknown_tuning_key", path));
      } else if (!satisfies(record[key], rule)) {
        errors.push(error("invalid_tuning_value", path));
      }
    }
  }
  return errors;
}

/** The six `EvictionStage` members in canonical order, keyed exhaustively so a stage added to
 *  or removed from the union fails typecheck until this follows. Its order is the ladder's. */
const CANONICAL_EVICTION_STAGES: readonly EvictionStage[] = ["none", "warning", "penalty", "formal_notice", "hearing_scheduled", "evicted"];
const EVICTION_STAGE_CHECK: Readonly<Record<EvictionStage, true>> = {
  none: true, warning: true, penalty: true, formal_notice: true, hearing_scheduled: true, evicted: true,
};

/** `evictionStages` (§7.14), when present. One `invalid_eviction_stages` at the field,
 *  whatever the number of defects: not an array, an unknown member, a repeat, canonical order
 *  broken, not starting at `none`, or not ending at `evicted`. */
function validateEvictionStages(content: SimulationCampaign): ValidationError[] {
  const stages: unknown = content.evictionStages;
  if (stages === undefined) return [];
  const bad = [error("invalid_eviction_stages", "evictionStages")];
  if (!Array.isArray(stages)) return bad;
  let previous = -1;
  for (const stage of stages as unknown[]) {
    if (typeof stage !== "string" || !Object.prototype.hasOwnProperty.call(EVICTION_STAGE_CHECK, stage)) return bad;
    const position = CANONICAL_EVICTION_STAGES.indexOf(stage as EvictionStage);
    // Strictly increasing rules out both a repeat and an order break in one comparison.
    if (position <= previous) return bad;
    previous = position;
  }
  if (stages[0] !== "none" || stages[stages.length - 1] !== "evicted") return bad;
  return [];
}

type ScalarRule = "positive_integer" | "nonnegative_integer" | "integer" | "unit_interval";

const SCALAR_RULES: readonly (readonly [keyof SimulationCampaign, ScalarRule])[] = [
  ["weeklyTimeUnits", "positive_integer"],
  ["lateFeeBasisPoints", "nonnegative_integer"],
  ["performanceDriftRate", "unit_interval"],
  ["performanceWorkBonus", "integer"],
  ["strangenessPerEvent", "integer"],
  ["socializeAffinityGain", "integer"],
  ["socializeTrustGain", "integer"],
  ["applicationResolveWeeks", "positive_integer"],
  ["negotiateRaiseBasisPoints", "nonnegative_integer"],
  ["studyUnitsPerSession", "positive_integer"],
  ["projectProgressPerSession", "positive_integer"],
];

function satisfies(value: unknown, rule: ScalarRule): boolean {
  switch (rule) {
    case "positive_integer": return Number.isInteger(value) && (value as number) > 0;
    case "nonnegative_integer": return Number.isInteger(value) && (value as number) >= 0;
    case "integer": return Number.isInteger(value);
    case "unit_interval": return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
  }
}

/** The §7.14 scalar fields of W118 and W119, when present: one `invalid_tuning_value` per offending
 *  field, at the field. Absence is never an error; `null` is a supplied non-number. */
function validateWeekScalars(content: SimulationCampaign): ValidationError[] {
  const errors: ValidationError[] = [];
  for (const [field, rule] of SCALAR_RULES) {
    const value: unknown = content[field];
    if (value !== undefined && !satisfies(value, rule)) errors.push(error("invalid_tuning_value", field));
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Tier 1 — the opt-in week rules of §7.15 and §7.16 (S212)
// ---------------------------------------------------------------------------

/** Each switch with the values it accepts. Absent is always legal. */
const SWITCHES: readonly (readonly [keyof SimulationCampaign, string])[] = [
  ["eventEffects", "once"],
  ["rentShortfall", "overdraw"],
  ["rentShortfall", "arrears"],
  ["checks", "roll"],
  ["rewards", "all"],
  ["planValidation", "strict"],
  ["housingEffects", "weekly"],
  ["traitEffects", "apply"],
  ["rivalRules", "full"],
  ["locationUnlocks", "enforced"],
  ["corrections", "apply"],
  ["performanceRules", "factors"],
];

const EMPLOYMENT_RULES: Readonly<Record<keyof EmploymentRules, true>> = {
  commitsTime: true, payRequiresAttendance: true, allowJobChange: true, enforceTermination: true,
};

const RAISE_RULES: Readonly<Record<keyof RaiseRules, true>> = {
  waitWeeks: true, ceilingBasisPoints: true, charismaPercent: true, performancePercent: true,
};

/** §7.21 — a factor the engine can score: nothing for `housing`, whose quality has no formula, and
 *  never `luck`, which the view would give away. */
function factorCounts(factor: unknown): boolean {
  if (!isPlainObject(factor) || !satisfies(factor.weight, "integer") || factor.weight === 0) return false;
  const { source, key } = factor;
  if (typeof key !== "string" || key === "") return false;
  switch (source) {
    case "attendance": return key === "attendanceRatio";
    case "attribute": return ATTRIBUTES.has(key) && key !== "luck";
    case "need": return Object.prototype.hasOwnProperty.call(NEED_KEYS, key);
    case "skill": case "relationship": case "item": return true;
    default: return false;
  }
}

function factorExists({ source, key }: PerformanceFactor, content: SimulationCampaign): boolean {
  const named = source === "item" ? content.items : source === "relationship" ? content.npcs
    // Declaring skills is optional; a campaign that declares any is held to its list.
    : source === "skill" && content.skills.length > 0 ? content.skills : undefined;
  return named === undefined || (named as readonly { id: string }[]).some((entry) => entry.id === key);
}

const LOCATION_GATED: ReadonlySet<unknown> = new Set(["eat", "rest"]);

/** A need-delta record: the closed need keys, integer values. */
function needDeltaErrors(record: unknown, path: string): ValidationError[] {
  if (!isPlainObject(record)) return [error("invalid_tuning_value", path)];
  return Object.keys(record).flatMap((key) => {
    if (!Object.prototype.hasOwnProperty.call(NEED_KEYS, key)) return [error("unknown_tuning_key", `${path}.${key}`)];
    return satisfies(record[key], "integer") ? [] : [error("invalid_tuning_value", `${path}.${key}`)];
  });
}

/** An advantage works on scores of 0–100. Past this several of them can multiply out of all range. */
const MOST_ADVANTAGE = 1_000_000;

/** One error per offending field, under the codes the other tuning fields use. */
function validateWeekRules(content: SimulationCampaign): ValidationError[] {
  const errors: ValidationError[] = [];
  const bad = (path: string): void => { errors.push(error("invalid_tuning_value", path)); };

  for (const field of new Set(SWITCHES.map(([name]) => name))) {
    const value: unknown = content[field];
    if (value !== undefined && !SWITCHES.some(([name, accepted]) => name === field && accepted === value)) bad(field);
  }

  const difficulty: unknown = content.difficultyId;
  if (difficulty !== undefined && !content.difficulties.some((d) => d.id === difficulty)) {
    errors.push(error("dangling_reference", String(difficulty)));
  }
  if (content.rivalRules === "full") {
    for (const { id, rivalStartingAdvantages } of content.difficulties) {
      rivalStartingAdvantages.forEach(({ value }: { value: unknown }, index) => {
        if (typeof value !== "number" || !(Math.abs(value) <= MOST_ADVANTAGE)) bad(`difficulties.${id}.rivalStartingAdvantages.${index}.value`);
      });
    }
  }
  for (const scenario of content.scenarios) {
    for (const rival of scenario.rivals ?? []) {
      const depth: unknown = rival.planningDepth;
      if (depth !== undefined && (!count(depth) || depth === 0)) bad(`scenarios.${scenario.id}.rivals.${rival.agentId}.planningDepth`);
    }
  }

  const rules: unknown = content.employmentRules;
  if (rules !== undefined) {
    if (!isPlainObject(rules)) bad("employmentRules");
    else {
      for (const [key, value] of Object.entries(rules)) {
        if (!Object.prototype.hasOwnProperty.call(EMPLOYMENT_RULES, key)) errors.push(error("unknown_tuning_key", `employmentRules.${key}`));
        else if (typeof value !== "boolean") bad(`employmentRules.${key}`);
      }
    }
  }

  const free: unknown = content.minimumFreeTimeUnits;
  if (free !== undefined && !satisfies(free, "nonnegative_integer")) bad("minimumFreeTimeUnits");

  const interest: unknown = content.debtInterestBasisPointsPerWeek;
  if (interest !== undefined && !satisfies(interest, "nonnegative_integer")) bad("debtInterestBasisPointsPerWeek");

  const raises: unknown = content.raises;
  if (raises !== undefined) {
    if (!isPlainObject(raises)) bad("raises");
    else {
      for (const key of Object.keys(raises)) {
        if (!Object.prototype.hasOwnProperty.call(RAISE_RULES, key)) errors.push(error("unknown_tuning_key", `raises.${key}`));
      }
      if (!count(raises.waitWeeks) || raises.waitWeeks === 0) bad("raises.waitWeeks");
      for (const key of ["ceilingBasisPoints", "charismaPercent", "performancePercent"] as const) {
        if (!count(raises[key])) bad(`raises.${key}`);
      }
      // The ceiling and each raise are worked out exactly from these.
      const step: unknown = content.negotiateRaiseBasisPoints;
      if (step !== undefined && !count(step)) bad("negotiateRaiseBasisPoints");
      for (const job of content.jobs) {
        const wage: unknown = job.compensation?.baseWeeklyPayCents;
        if (!count(wage)) bad(`jobs.${job.id}.compensation.baseWeeklyPayCents`);
        else if (count(raises.ceilingBasisPoints) && !ceilingFits(wage, raises.ceilingBasisPoints)) bad("raises.ceilingBasisPoints");
      }
    }
  }

  if (content.performanceRules === "factors") {
    for (const job of content.jobs) {
      const path = `jobs.${job.id}.performance`;
      const { factors, minimumAcceptable, warningsBeforeTermination } = job.performance;
      if (typeof minimumAcceptable !== "number" || !Number.isFinite(minimumAcceptable)) bad(`${path}.minimumAcceptable`);
      if (warningsBeforeTermination !== undefined && !count(warningsBeforeTermination)) bad(`${path}.warningsBeforeTermination`);
      if (content.employmentRules?.enforceTermination === true) {
        // The engine's own line says only that there was a warning, never what for.
        job.terminationRules.forEach((rule, index) => {
          if (rule.warningMessageKey === undefined) bad(`jobs.${job.id}.terminationRules.${index}.warningMessageKey`);
        });
      }
      if (!Array.isArray(factors)) { bad(`${path}.factors`); continue; }
      // The mean adds up `weight` × 100 for each, and has to stay exact.
      const sizes = factors.reduce((sum: number, f: unknown) => sum + (isPlainObject(f) && typeof f.weight === "number" ? Math.abs(f.weight) : 0), 0);
      if (!Number.isSafeInteger(Math.ceil(sizes) * 100)) bad(`${path}.factors`);
      factors.forEach((factor: unknown, index) => {
        if (!factorCounts(factor)) bad(`${path}.factors.${index}`);
        else if (!factorExists(factor as PerformanceFactor, content)) errors.push(error("dangling_reference", (factor as PerformanceFactor).key));
      });
    }
  }

  const borrowing: unknown = content.borrowing;
  if (borrowing !== undefined) {
    if (!isPlainObject(borrowing)) bad("borrowing");
    else {
      for (const key of Object.keys(borrowing)) {
        if (key !== "payWeeks" && key !== "percentOfPay" && key !== "baseCents") errors.push(error("unknown_tuning_key", `borrowing.${key}`));
      }
      if (!count(borrowing.payWeeks) || borrowing.payWeeks === 0) bad("borrowing.payWeeks");
      if (!count(borrowing.percentOfPay)) bad("borrowing.percentOfPay");
      if (borrowing.baseCents !== undefined && !count(borrowing.baseCents)) bad("borrowing.baseCents");
      // The limit is a share of wages, so under it each must be an amount the wage record can hold.
      for (const job of content.jobs) {
        const wage: unknown = job.compensation?.baseWeeklyPayCents;
        if (!count(wage)) bad(`jobs.${job.id}.compensation.baseWeeklyPayCents`);
      }
    }
  }

  const gated: unknown = content.locationGatedActions;
  if (gated !== undefined && (!Array.isArray(gated) || !gated.every((entry) => LOCATION_GATED.has(entry)))) bad("locationGatedActions");

  const thresholds: unknown = content.needThresholds;
  if (thresholds !== undefined) {
    if (!Array.isArray(thresholds)) bad("needThresholds");
    else {
      thresholds.forEach((entry: unknown, i) => {
        const path = `needThresholds.${i}`;
        if (!isPlainObject(entry)) return bad(path);
        if (!Object.prototype.hasOwnProperty.call(NEED_KEYS, entry.need as string)) errors.push(error("unknown_tuning_key", `${path}.need`));
        // Exactly one bound: none never fires and two leave the direction open.
        const bounds = [entry.atOrBelow, entry.atOrAbove].filter((bound) => bound !== undefined);
        if (bounds.length !== 1 || !satisfies(bounds[0], "integer")) bad(path);
        if (entry.needDeltas !== undefined) errors.push(...needDeltaErrors(entry.needDeltas, `${path}.needDeltas`));
        if (entry.committedTimeUnits !== undefined && !satisfies(entry.committedTimeUnits, "nonnegative_integer")) bad(`${path}.committedTimeUnits`);
      });
    }
  }

  for (const item of content.items) {
    const rule: unknown = item.consumable;
    if (rule === undefined) continue;
    const path = `items.${item.id}.consumable`;
    if (!isPlainObject(rule) || typeof rule.group !== "string" || rule.group === "") bad(path);
    else errors.push(...needDeltaErrors(rule.needDeltas, `${path}.needDeltas`));
  }

  for (const job of content.jobs) {
    const check: unknown = job.hiringCheck;
    if (check !== undefined && (!isPlainObject(check) || !satisfies(check.difficulty, "integer"))) bad(`jobs.${job.id}.hiringCheck`);
  }

  return errors;
}

const ATTRIBUTES: ReadonlySet<string> = new Set(["intelligence", "discipline", "charisma", "creativity", "resilience", "wisdom", "luck"]);
const CREDENTIAL_LEVELS: ReadonlySet<unknown> = new Set(["school", "certificate", "diploma", "degree", "postgraduate"]);

/** Under `rewards: "all"` every reward is applied, so each must be one that can be: a payload of
 *  its type's shape, naming content that exists. A malformed one would do nothing, silently. */
function validateRewards(content: SimulationCampaign): ValidationError[] {
  if (content.rewards !== "all") return [];
  const ids = (list: readonly { id: string }[]): ReadonlySet<string> => new Set(list.map((entry) => entry.id));
  const known: Partial<Record<Reward["type"], ReadonlySet<string>>> = {
    item: ids(content.items), credential: ids(content.courses), unlock_course: ids(content.courses),
    unlock_location: ids(content.locations), opportunity: ids(content.opportunities),
    relationship: ids(content.npcs), attribute: ATTRIBUTES,
  };
  const integer = (value: unknown): boolean => Number.isInteger(value);
  // A bare key, not the path a condition reads it by: `player.skills.x` would open a new skill.
  const key = (target: string): boolean => target !== "" && !target.includes(".");
  const skills = ids(content.skills);
  return allRewards(content).flatMap((reward) => {
    const target = typeof reward.target === "string" ? reward.target : "";
    const value: unknown = reward.value;
    const named = known[reward.type];
    if (named && !named.has(target)) return [error("dangling_reference", target || reward.type)];
    // Declaring skills is optional; a campaign that declares any is held to its list.
    if (reward.type === "skill" && key(target) && skills.size > 0 && !skills.has(target)) return [error("dangling_reference", target)];
    if (reward.type === "modifier") {
      const modifier = value as Partial<Modifier> | undefined;
      const shaped = isPlainObject(value) && typeof modifier!.target === "string" && typeof modifier!.value === "number"
        && Number.isInteger(modifier!.value)
        && (modifier!.durationWeeks === undefined || (integer(modifier!.durationWeeks) && modifier!.durationWeeks > 0))
        && ["add", "subtract", "multiply", "set"].includes(modifier!.operation as string);
      return shaped ? validateModifiers([modifier as Modifier]) : [error("invalid_tuning_value", "rewards.modifier")];
    }
    const valid = ({
      // `keepCents` is the part of a loss an event's answer never gives back (§7.6).
      money: () => integer(value) && (reward.parameters?.["keepCents"] === undefined || content.corrections !== "apply"
        || (integer(reward.parameters["keepCents"]) && (reward.parameters["keepCents"] as number) >= 0)),
      skill: () => key(target) && integer(value) && (value as number) >= 0 && (value as number) <= 100,
      attribute: () => integer(value),
      reputation: () => key(target) && integer(value),
      relationship: () => integer(value),
      item: () => value === undefined || (integer(value) && (value as number) > 0),
      // Absent takes the course's own level, which must then be one.
      credential: () => CREDENTIAL_LEVELS.has(value ?? content.courses.find((c) => c.id === target)?.awardsCredential),
      flag: () => target !== "" && (value === undefined || typeof value === "boolean"),
      counter: () => target !== "" && (value === undefined || integer(value)),
      unlock_location: () => true,
      unlock_course: () => true,
      opportunity: () => true,
    })[reward.type];
    return valid() ? [] : [error("invalid_tuning_value", `rewards.${reward.type}${target ? `.${target}` : ""}`)];
  });
}

// ---------------------------------------------------------------------------
// Tier 1 — collection names an `exists`/`count` condition addresses (§8.2, W111)
// ---------------------------------------------------------------------------

/** §8.2's closed collection table plus issue #494's earned credentials path — the only legal
 * `exists`/`count` collection names, read off the field table so the eight names live once. */
const KNOWN_COLLECTIONS = new Set<string>(Object.keys(COLLECTION_FIELDS));

/** Every `collection` name an `exists`/`count` node names, walking the same tree shape as
 *  `collectFieldPaths` — plus recursing into `where` too, since a nested `exists`/`count`
 *  inside it names a collection of its own. */
function collectCollectionNames(condition: Condition): string[] {
  if ("field" in condition) return [];
  if ("all" in condition) return condition.all.flatMap(collectCollectionNames);
  if ("any" in condition) return condition.any.flatMap(collectCollectionNames);
  if ("not" in condition) return collectCollectionNames(condition.not);
  if ("exists" in condition) {
    return [condition.exists.collection, ...collectCollectionNames(condition.exists.where)];
  }
  return [condition.count.collection, ...collectCollectionNames(condition.count.where)];
}

function conditionsFromRequirements(requirements: readonly Requirement[]): Condition[] {
  return requirements.map((r) => r.condition);
}

/** Every `Condition` this campaign shape can carry, across the whole §7 content surface —
 *  what `validateCollectionNames` below must walk so an unlisted collection name is caught
 *  wherever it's authored, not only in the few places a goal or achievement happens to use. */
function allConditions(content: SimulationCampaign): Condition[] {
  const conditions: Condition[] = [];

  for (const job of content.jobs) {
    conditions.push(...conditionsFromRequirements(job.requirements));
    for (const path of job.promotionPaths) conditions.push(...conditionsFromRequirements(path.requirements));
    for (const rule of job.terminationRules) conditions.push(rule.condition);
  }
  for (const course of content.courses) conditions.push(...conditionsFromRequirements(course.requirements));
  for (const housing of content.housing) conditions.push(...conditionsFromRequirements(housing.requirements));
  for (const item of content.items) conditions.push(...conditionsFromRequirements(item.requirements));

  for (const event of content.events) {
    conditions.push(event.conditions);
    for (const choice of event.choices ?? []) {
      conditions.push(...conditionsFromRequirements(choice.requirements ?? []));
      for (const outcome of choice.outcomes) {
        if (outcome.condition !== undefined) conditions.push(outcome.condition);
      }
    }
  }

  for (const goal of content.goals) {
    conditions.push(goal.conditions);
    if (goal.failureConditions !== undefined) conditions.push(goal.failureConditions);
  }

  for (const opportunity of content.opportunities) {
    if (opportunity.conditions !== undefined) conditions.push(opportunity.conditions);
    conditions.push(...conditionsFromRequirements(opportunity.requirements ?? []));
  }

  for (const project of content.projects) conditions.push(...conditionsFromRequirements(project.requirements));
  for (const business of content.businesses) conditions.push(...conditionsFromRequirements(business.requirements));

  for (const achievement of content.achievements) conditions.push(achievement.condition);

  for (const headline of content.headlines) {
    if (headline.conditions !== undefined) conditions.push(headline.conditions);
  }

  for (const location of content.locations) {
    if (location.unlockedBy !== undefined) conditions.push(location.unlockedBy);
  }

  return conditions;
}

/** An `exists`/`count` naming a collection outside §8.2's closed table — a scalar path, an
 *  unlisted array, a typo — fails here at load time, never at first evaluation
 *  (`conditions.ts`'s `resolveCollection` throws too, but only as defence in depth). */
function validateCollectionNames(content: SimulationCampaign): ValidationError[] {
  return allConditions(content)
    .flatMap(collectCollectionNames)
    .filter((name) => !KNOWN_COLLECTIONS.has(name))
    .map((name) => error("unknown_collection", name));
}

// ---------------------------------------------------------------------------
// Tier 1 — `where` fields a collection's item type declares (§8.2, W116)
// ---------------------------------------------------------------------------

/** The only operators an optional property may sit under: an absent field reaches the frozen
 *  evaluator's `compare` as `undefined`, where these four answer without throwing (04 §18). */
const OPTIONAL_FIELD_OPERATORS: ReadonlySet<string> = new Set(["equals", "not_equals", "in", "not_in"]);

/** Every `where` `field` leaf under `condition`, checked against `collection`'s item type —
 *  `undefined` while still at the top level, where a `field` is a state path and nothing is
 *  checked. A nested `exists`/`count` re-roots to its own collection, so its `where` is never
 *  held to the enclosing item's type (§8.2, *Nesting*). An unknown collection name checks
 *  nothing beneath it: `unknown_collection` already reports that. */
function collectWhereFieldErrors(condition: Condition, collection: string | undefined): ValidationError[] {
  if ("field" in condition) {
    if (collection === undefined) return [];
    const fields = COLLECTION_FIELDS[collection];
    if (fields === undefined) return [];
    const path = `${collection}.${condition.field}`;
    const kind = Object.hasOwn(fields, condition.field) ? fields[condition.field] : undefined;
    if (kind === undefined || kind === "composite") return [error("unknown_collection_field", path)];
    if (kind === "optional" && !OPTIONAL_FIELD_OPERATORS.has(condition.operator)) {
      return [error("optional_field_operator", path)];
    }
    return [];
  }
  if ("all" in condition) return condition.all.flatMap((c) => collectWhereFieldErrors(c, collection));
  if ("any" in condition) return condition.any.flatMap((c) => collectWhereFieldErrors(c, collection));
  if ("not" in condition) return collectWhereFieldErrors(condition.not, collection);
  if ("exists" in condition) return collectWhereFieldErrors(condition.exists.where, condition.exists.collection);
  return collectWhereFieldErrors(condition.count.where, condition.count.collection);
}

/** A `where` `field` its collection's item type does not declare as a single-segment scalar —
 *  or an optional one under an operator that would throw during play — fails here at load. */
function validateWhereFields(content: SimulationCampaign): ValidationError[] {
  return allConditions(content).flatMap((condition) => collectWhereFieldErrors(condition, undefined));
}

// ---------------------------------------------------------------------------
// Tier 2 — unreachable content
// ---------------------------------------------------------------------------

/** A `GoalDefinition` no `ScenarioDefinition.goalIds` ever names. */
function validateUnreachableGoals(content: SimulationCampaign): ValidationWarning[] {
  const referenced = new Set(content.scenarios.flatMap((s) => s.goalIds));
  return content.goals
    .filter((g) => !referenced.has(g.id))
    .map((g) => warning("unreachable_content", g.id));
}

/** A `JobDefinition` no `EmployerDefinition`, `PromotionPath`, or job-kind `Opportunity`
 *  ever references. */
function validateUnreachableJobs(content: SimulationCampaign): ValidationWarning[] {
  const referenced = new Set<string>();
  for (const employer of content.employers) for (const id of employer.jobIds) referenced.add(id);
  for (const job of content.jobs) for (const path of job.promotionPaths) referenced.add(path.toJobId);
  for (const opportunity of content.opportunities) {
    if (opportunity.kind === "job_offer" || opportunity.kind === "promotion") referenced.add(opportunity.targetId);
  }
  return content.jobs
    .filter((j) => !referenced.has(j.id))
    .map((j) => warning("unreachable_content", j.id));
}

/** A `HousingDefinition` no scenario's starting state and no housing-kind `Opportunity` ever
 *  references, where no reachable location permits `move_housing`: like `shop`, that action takes
 *  any definition by id, so one such location makes every home reachable. */
function validateUnreachableHousing(content: SimulationCampaign): ValidationWarning[] {
  const referenced = new Set<string>();
  for (const scenario of content.scenarios) referenced.add(scenario.startingHousingId);
  for (const opportunity of content.opportunities) {
    if (opportunity.kind === "housing") referenced.add(opportunity.targetId);
  }
  if (permittedSomewhereReachable(content, "move_housing")) return [];
  return content.housing
    .filter((h) => !referenced.has(h.id))
    .map((h) => warning("unreachable_content", h.id));
}

/** Every `LocationDefinition.id` reachable from some scenario's `startingLocationId`, by the
 *  static `connections` adjacency graph (§7.9), leaving only a location that permits `travel`, as
 *  the resolver requires — structural reachability, the only kind a
 *  load-time check can evaluate; a location's own `unlockedBy` needs runtime state this pass
 *  never has. */
function reachableLocationIds(content: SimulationCampaign): Set<string> {
  const byId = new Map(content.locations.map((l) => [l.id, l] as const));
  const visited = new Set<string>();
  const queue = content.scenarios.map((s) => s.startingLocationId);
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const location = byId.get(id);
    if (!location?.actionTypes.includes("travel")) continue;
    for (const next of location.connections) {
      if (!visited.has(next)) queue.push(next);
    }
  }
  return visited;
}

function permittedSomewhereReachable(content: SimulationCampaign, actionType: ActionType): boolean {
  const reachable = reachableLocationIds(content);
  return content.locations.some((l) => reachable.has(l.id) && l.actionTypes.includes(actionType));
}

/** An `ItemDefinition` no scenario's starting inventory or granted reward ever references, and no reachable
 *  location's `actionTypes` permits `shop` (W94.3) — `shop` (`resolvers.ts`) buys any
 *  `ItemDefinition` by id from a location that allows it, unconstrained by a per-location
 *  stock list, so one reachable shop-capable location makes every item reachable, not just
 *  the one a test happens to name. */
function validateUnreachableItems(content: SimulationCampaign): ValidationWarning[] {
  const referenced = new Set(content.scenarios.flatMap((s) => s.startingInventory.map((i) => i.definitionId)));
  // §7.16 — only `rewards: "all"` grants an item reward.
  if (content.rewards === "all") for (const reward of allRewards(content)) if (reward.type === "item") referenced.add(reward.target ?? "");
  if (permittedSomewhereReachable(content, "shop")) return [];
  return content.items
    .filter((i) => !referenced.has(i.id))
    .map((i) => warning("unreachable_content", i.id));
}

/** A declared `EventChainDefinition` no `EventDefinition.chainId` ever references (§7.13). */
function validateUnreachableEventChains(content: SimulationCampaign): ValidationWarning[] {
  const referenced = new Set(content.events.map((e) => e.chainId).filter((id): id is string => id !== undefined));
  return (content.eventChains ?? [])
    .filter((c) => !referenced.has(c.id))
    .map((c) => warning("unreachable_content", c.id));
}

// ---------------------------------------------------------------------------
// Tier 2 — an achievement condition referencing an unwritten counter/flag
// ---------------------------------------------------------------------------

/** Every `field` path a `Condition` tree names, walking `all`/`any`/`not`/`exists.where`/
 *  `count.where` recursively. */
function collectFieldPaths(condition: Condition): string[] {
  if ("field" in condition) return [condition.field];
  if ("all" in condition) return condition.all.flatMap(collectFieldPaths);
  if ("any" in condition) return condition.any.flatMap(collectFieldPaths);
  if ("not" in condition) return collectFieldPaths(condition.not);
  if ("exists" in condition) return collectFieldPaths(condition.exists.where);
  return collectFieldPaths(condition.count.where);
}

function allRewards(content: SimulationCampaign): Reward[] {
  const rewards: Reward[] = [];
  for (const course of content.courses) rewards.push(...course.rewards);
  for (const project of content.projects) rewards.push(...(project.rewards ?? []));
  for (const goal of content.goals) rewards.push(...(goal.rewards ?? []));
  for (const opportunity of content.opportunities) rewards.push(...(opportunity.acceptRewards ?? []));
  for (const event of content.events) {
    const outcomes = [
      ...(event.automaticOutcome ? [event.automaticOutcome] : []),
      ...(event.choices ?? []).flatMap((c) => c.outcomes.map((o) => o.outcome)),
    ];
    for (const outcome of outcomes) rewards.push(...(outcome.rewards ?? []));
  }
  return rewards;
}

/** A `AchievementDefinition.condition` referencing `player.counters.<key>` or
 *  `player.flags.<key>` for a key no `"counter"`/`"flag"`-type `Reward` in the campaign ever
 *  grants — satisfiable only by chance, not by design.
 *
 *  `player.counters` also gets an entry per reason code through `advance.ts`'s automatic
 *  `foldCounters` (§6.2) — every `SIMULATION_REASON_CODES` value is therefore a granted
 *  counter key too, independent of any campaign `Reward`, or this check flags an achievement
 *  like `player.counters.action_rest >= 1` as unsatisfiable when it is reachable by design. */
function validateUnsatisfiableAchievements(content: SimulationCampaign): ValidationWarning[] {
  const grantedCounters = new Set<string>(SIMULATION_REASON_CODES);
  const grantedFlags = new Set<string>();
  for (const reward of allRewards(content)) {
    if (reward.target === undefined) continue;
    if (reward.type === "counter") grantedCounters.add(reward.target);
    if (reward.type === "flag") grantedFlags.add(reward.target);
  }

  const warnings: ValidationWarning[] = [];
  for (const achievement of content.achievements) {
    for (const path of collectFieldPaths(achievement.condition)) {
      if (path.startsWith("player.counters.") && !grantedCounters.has(path.slice("player.counters.".length))) {
        warnings.push(warning("unsatisfiable_achievement", achievement.id));
      } else if (path.startsWith("player.flags.") && !grantedFlags.has(path.slice("player.flags.".length))) {
        warnings.push(warning("unsatisfiable_achievement", achievement.id));
      }
    }
  }
  return warnings;
}

// ---------------------------------------------------------------------------

/** `Kind<SimulationKindState>.validateCampaign`. */
export function validateCampaign(campaign: Campaign, strings: ReadonlyMap<LocKey, string>): ValidationResult {
  // Shape first (§14): nothing below runs on content that is not a simulation campaign, and a
  // validator that would throw on a malformed entry reports the root code instead (S142).
  if (campaign.kindId !== "simulation") return { ok: false, errors: [error("invalid_kind", "kindId")], warnings: [] };
  const shape = simulationShapeErrors(campaign.content);
  if (shape.length > 0) return { ok: false, errors: shape, warnings: [] };
  try {
    return validateContent(simulationContent(campaign.content), strings);
  } catch {
    return { ok: false, errors: [error("invalid_simulation_content", "content")], warnings: [] };
  }
}

/** `SimulationCampaign`'s required definition arrays, in declaration order — the top-level
 *  containers every validator below iterates. */
const DEFINITION_ARRAYS = [
  "jobs", "courses", "housing", "items", "events", "npcs", "goals", "scenarios", "difficulties",
  "opportunities", "achievements", "headlines", "employers", "locations", "backgrounds", "traits",
  "skills", "projects", "businesses",
] as const satisfies readonly (keyof SimulationCampaign)[];

/** The top-level shape (§14, Tier 1): a plain object whose every required definition array is
 *  an array. Nested shapes are the validators' own, caught as one root error (S142). An object
 *  carrying none of the arrays is not simulation content at all: one root error, not 19. */
function simulationShapeErrors(value: unknown): ValidationError[] {
  if (!isPlainObject(value)) return [error("invalid_simulation_content", "content")];
  if (DEFINITION_ARRAYS.every((field) => value[field] === undefined)) return [error("invalid_simulation_content", "content")];
  return DEFINITION_ARRAYS.filter((field) => !Array.isArray(value[field])).map((field) =>
    error("invalid_simulation_content", `content.${field}`),
  );
}

function validateContent(content: SimulationCampaign, strings: ReadonlyMap<LocKey, string>): ValidationResult {
  const errors: ValidationError[] = [
    ...validateDuplicateIds(content),
    ...validateReferences(content),
    ...validateLocKeys(content, strings),
    ...validateAllModifiers(content),
    ...validateNaturalKeys(content),
    ...validateAttendanceTracking(content),
    ...validateTuningRecords(content),
    ...validateWeekScalars(content),
    ...validateEvictionStages(content),
    ...validateWeekRules(content),
    ...validateRewards(content),
    ...validateCollectionNames(content),
    ...validateWhereFields(content),
  ];

  const warnings: ValidationWarning[] = [
    ...validateUnreachableGoals(content),
    ...validateUnreachableJobs(content),
    ...validateUnreachableHousing(content),
    ...validateUnreachableItems(content),
    ...validateUnreachableEventChains(content),
    ...validateUnsatisfiableAchievements(content),
  ];

  return { ok: errors.length === 0, errors, warnings };
}
