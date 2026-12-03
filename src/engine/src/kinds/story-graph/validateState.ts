/**
 * Story-graph kind — `Kind.validateState` (03 §8.1; 04 §4).
 *
 * The core checks `kindState` for presence only. This is the kind's half: every field of
 * `StoryGraphKindState` present with its type, plus the two references into the campaign
 * that the rest of the kind indexes without a guard — `currentNodeId` must name a node, and
 * every declared variable must be present with its declared type (`visibleVariables` throws
 * otherwise). A variable the schema does not declare is tolerated: it is unread, and a
 * removed declaration is a content change, not corruption (`90-decisions.md`, *Content
 * epochs*).
 */

import type { Campaign } from "../../core/registry/types.js";
import { storyGraphContent } from "./campaign.js";
import type { VarType } from "./variables.js";

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isCount(v: unknown): boolean {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

function hasType(value: unknown, type: VarType): boolean {
  switch (type) {
    case "bool":
      return typeof value === "boolean";
    case "int":
      return typeof value === "number" && Number.isInteger(value);
    case "enum":
      return typeof value === "string";
  }
}

function isLastResult(v: unknown, currentTicket: number): boolean {
  if (!isPlainObject(v)) return false;
  const { ticket, values } = v;
  if (!isCount(ticket) || (ticket as number) > currentTicket) return false;
  return isPlainObject(values) && Object.values(values).every((value) => ["string", "number", "boolean"].includes(typeof value));
}

export function validateStoryGraphState(kindState: unknown, campaign: Campaign): boolean {
  if (!isPlainObject(kindState)) return false;
  const content = storyGraphContent(campaign.content);

  const { currentNodeId, variables, turn, visitedCounts, unlockedAchievements, endingId, ticket, lastResult } = kindState;
  if (typeof currentNodeId !== "string" || !Object.hasOwn(content.nodes, currentNodeId)) return false;
  if (!isCount(turn)) return false;
  if (!isPlainObject(visitedCounts) || !Object.values(visitedCounts).every(isCount)) return false;
  if (!Array.isArray(unlockedAchievements) || !unlockedAchievements.every((id) => typeof id === "string")) return false;
  if (endingId !== undefined && typeof endingId !== "string") return false;
  // S184: absent before the game first waits on a host result.
  if (ticket !== undefined && !isCount(ticket)) return false;
  // S185: absent until the first accepted report, whose ticket the current one never trails.
  if (lastResult !== undefined && !isLastResult(lastResult, typeof ticket === "number" ? ticket : 0)) return false;

  if (!isPlainObject(variables)) return false;
  for (const [name, decl] of Object.entries(content.variables)) {
    if (!Object.hasOwn(variables, name) || !hasType(variables[name], decl.type)) return false;
  }
  return true;
}
