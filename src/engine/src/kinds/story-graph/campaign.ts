/**
 * Story-graph kind — the campaign content envelope.
 *
 * Contract: `03-story-graph-kind.md` §1, §1.1.
 *
 * The runtime `content` inside the core's `Campaign` envelope (`registry/types.ts`) —
 * `id`/`version`/`kind`/`titleKey` live on `Campaign` itself, not here (the
 * envelope-duplication rule `CLAUDE.md` tracks).
 */

import type { LocKey } from "../../core/localization/types.js";
import type { ValidationError } from "../../core/validation/types.js";
import type { VariableSchema } from "./variables.js";
import type { Choice, Node } from "./nodes.js";
import type { AchievementDefinition } from "./achievements.js";

export interface StoryGraphCampaign {
  descriptionKey: LocKey;
  variables: VariableSchema;
  nodes: Record<string, Node>;
  startNodeId: string;
  achievements: AchievementDefinition[];

  /** Present iff this campaign may be included (03 §1.1). */
  module?: ModuleInterface;
}

/** Opt-in: a campaign without it fails `include_not_module` when included (03 §1.1). */
export interface ModuleInterface {
  /** Where an include enters; default `startNodeId`. */
  entryNodeId?: string;
  /** Declared variables a host may write on entry. */
  inputs: string[];
  /** Declared variables a host may read on exit. */
  outputs: string[];
}

/** `CampaignInclude.binding` (04 §10.4) for a story-graph module. */
export interface StoryGraphIncludeBinding {
  /** Module `endingId` → host node id; every one mapped. */
  exits: Record<string, string>;
  /** Module input → host variable, copied in on entry. */
  inputs?: Record<string, string>;
  /** Module output → host variable, copied out on exit. */
  outputs?: Record<string, string>;
}

/** `CampaignAttachment.payload` (04 §10.4): one new choice on a host choice node, whose
 *  `goto` is implied — the include's entry. */
export interface StoryGraphAttachment {
  hostNodeId: string;
  choice: Omit<Choice, "goto" | "effects">;
}

/** The core registry validates this opaque boundary before gameplay reaches a kind. */
export function storyGraphContent(value: unknown): StoryGraphCampaign {
  return value as StoryGraphCampaign;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

const STORY_GRAPH_FIELDS = ["variables", "nodes", "achievements", "startNodeId"] as const;

function invalidContent(path: string): ValidationError {
  return { code: "invalid_story_graph_content", messageKey: "story-graph.reason.invalid_story_graph_content", path };
}

/**
 * The top-level shape every other check assumes (03 §11, Tier 1) — the content is a plain
 * object, `variables` and `nodes` are plain objects, `achievements` is an array and
 * `startNodeId` a string. Paths are rooted at `content`; nested shapes below these containers
 * are the validators' own, caught as one root error if they would throw (S142). An object
 * carrying none of the four fields is not story-graph content at all, so it is one root error
 * rather than four field errors.
 */
export function storyGraphShapeErrors(value: unknown): ValidationError[] {
  if (!isPlainObject(value)) return [invalidContent("content")];
  if (STORY_GRAPH_FIELDS.every((field) => value[field] === undefined)) return [invalidContent("content")];
  const errors: ValidationError[] = [];
  if (!isPlainObject(value.variables)) errors.push(invalidContent("content.variables"));
  if (!isPlainObject(value.nodes)) errors.push(invalidContent("content.nodes"));
  if (!Array.isArray(value.achievements)) errors.push(invalidContent("content.achievements"));
  if (typeof value.startNodeId !== "string") errors.push(invalidContent("content.startNodeId"));
  return errors;
}
