// Public surface defined for W41: `plans/40-w41-engine-consumer-boundary.md`.

export {
  createEngine,
  isValidGameStateShape,
} from "./core/kernel/engine.js";

export {
  buildCampaign,
  buildContentRegistry,
} from "./core/registry/build.js";

export { buildValidatedContentRegistry, buildValidatedPackRegistry } from "./core/validation/tiered.js";
// Content packs (11 §3, §5a, §6). Exported because the composition these serve is
// host-side: `10-design.md` §5.5 puts resolving one registry per distinct assignment
// combination — `applyExperimentGates` then `resolvePacks` — *above* the session seam,
// so a host that cannot name them cannot do the job the design assigns it.
export {
  applyExperimentGates,
  computeResolutionId,
  resolveBucketKey,
  resolveExperimentAssignments,
  resolvePacks,
} from "./core/registry/packs.js";
// The reference content archive and channel (16 §4.3) — host-side, like the packs above.
export { canonicalDigest, createContentArchive, epochDigest } from "./core/registry/archive.js";
export type {
  ContentArchive,
  ContentChannel,
  ContentScope,
  EpochForm,
  EpochPublication,
  EpochRef,
  RestoreResult,
  StoredEpoch,
} from "./core/registry/archive.js";
export { createInMemorySessionStore, createSessionLayer, upsertAchievements, upsertTerminals } from "./core/session/store.js";
export { createInMemoryProfileStore } from "./core/session/profile-store.js";
export { TextClient } from "./clients/text/client.js";
export { defaultIdSource, defaultClock, defaultRecordIdSource } from "./core/composition/defaults.js";
export { createCountingIds } from "./core/determinism/counting-ids.js";
export { nullEmitter, createRecordingEmitter, jsonlEmitter } from "./core/observability/emitter.js";
export { resolveLocKey } from "./core/localization/resolve.js";
export { storyGraphKind } from "./kinds/story-graph/kind.js";
export { simulationKind } from "./kinds/simulation/kind.js";
export { worldGraphKind } from "./kinds/world-graph/kind.js";
export { buildWorldGraphCampaign } from "./kinds/world-graph/source.js";
export { buildWorldGraphMvpCampaign, WORLD_GRAPH_MVP_CAMPAIGN_ID } from "./campaigns/world-graph-mvp.js";
// No narrative campaign is exported here. Adventures.Content owns the source and publication
// of published campaigns; a runtime host fetches portable JSON from that feed and hydrates it
// with `fromPortable` below (W74c; contract §19). `bulgaria-bureaucracy` stays in
// `campaigns/` as frozen regression evidence (W74a) and is deliberately reachable from
// nowhere on this surface — `authoring.test.ts` fails if either claim stops holding.
export { ENGINE_VERSION } from "./version.js";

// Portable campaign format (graduated from the spike — plans/spike-notes.md). A real
// contract export: `SubZeroDev.ServiceContract`'s content contract projects its schema
// straight from `PortableCampaign`/`PortableManifest` below. `toPortable` remains
// author-time-only through the `./authoring` subpath. Runtime hosts use both digest helpers:
// one verifies each fetched campaign and the other identifies the resulting verified set.
export { fromPortable } from "./portable/format.js";
export { digestManifestResolution, digestPortableCampaign } from "./portable/digest.js";
export type {
  PortableCampaign,
  PortableCampaignAttachment,
  PortableCampaignBody,
  PortableCatalog,
  PortableManifest,
  PortableManifestEntry,
  PortableMigration,
  PortableStoryGraphInclude,
} from "./portable/format.js";

export type { Engine, ResolutionArchive, AdoptionResult, AdoptDecision } from "./core/kernel/types.js";
export type { EngineHost, SessionHost, SessionLayer } from "./core/composition/types.js";
export type { IdSource, RecordIdSource, Clock, ExperimentSource } from "./core/composition/types.js";
export type { GameState, GameStatus, LoggedEntry, LoggedAction, LoggedContent, LoggedMigration, LoggedResult } from "./core/kernel/types.js";
// A host-reported encounter result (20-contract §3, S184): only `SessionLayer` accepts one.
export type { PendingResult, ResolvedValueDecl, ResultReport } from "./core/kernel/types.js";
export type { Kind, KindContext, KindOutcome, KindRegistry, KindProfileData, ProjectionContext } from "./core/kernel/types.js";
export type { ActionParams, ActionResult, AvailableAction, Scene, SceneBody } from "./core/kernel/types.js";
export type { PlayerView } from "./core/projection/types.js";
export type { Campaign, BuiltCampaign, CampaignProvenance, ContentRegistry, AuthoredText } from "./core/registry/types.js";
export type { ResolutionId } from "./core/registry/types.js";
// Campaign composition (04 §10.4, 11 §3a — W120).
export type {
  CampaignRef,
  CampaignInclude,
  CampaignAttachment,
  ComposedModule,
  ComposedAttachment,
  ResolvedRegistry,
} from "./core/registry/types.js";
export type { ContentPack, ExperimentGate, PackRef } from "./core/registry/packs.js";
export { SESSION_PERSISTENCE_CONFLICT, SessionStoreError } from "./core/session/types.js";
export type { AchievementRecord, TerminalRecord, KindProfileRecord, PlayerProfile, ProfileLoadResult, ProfileSaveResult, ProfileWarning, ProfileWarningCode, CampaignSummary, CampaignCatalog, CampaignProgress, SessionStore, ProfileStore, SaveHandle, SaveSummary, SessionHandle, SessionActionResult, CreateSessionConfig, SessionPersistence, SessionPersistenceConflict, SessionRecordStore, SaveRecordStore, StoredSessionRecord, StoredSaveRecord, SessionInitialization, SessionCheckpoint, SessionStoreErrorCode } from "./core/session/types.js";
export type { ValidationResult, ValidationError, ValidationWarning } from "./core/validation/types.js";
export type { CommandResult, StateChange, ReasonCode } from "./core/kernel/reasons.js";
export type { LocKey } from "./core/localization/types.js";
export type { StringTable } from "./core/localization/types.js";
export type { Condition } from "./core/condition/types.js";
export type { Emitter, EmittedRecord, EmittedRecordSink, EngineEvent } from "./core/observability/types.js";
// What a host capturing sessions compiles against (20-contract §19, S140). The runner that
// judges a fixture stays on `/authoring`.
export type { ActionSubmission, AdoptionSubmission, ReplayFixture, ResultSubmission, Submission } from "./core/replay/types.js";
export type { WorldGraphCampaign, WorldGraphCampaignSource } from "./kinds/world-graph/content.js";
export type { WorldGraphKindState, WorldGraphView } from "./kinds/world-graph/state.js";
export type { WorldGraphOutcome } from "./kinds/world-graph/outcome.js";
export type { SimulationCampaign, BorrowingRules, EmploymentRules, NeedThreshold, RaiseRules } from "./kinds/simulation/campaign.js";
export type { ConsumableRule } from "./kinds/simulation/content.js";
export type { EventChainDefinition } from "./kinds/simulation/content.js";
export type { SimulationKindState, EventChainState, ChainScope } from "./kinds/simulation/state.js";
export type { SimulationView, PublicWorldState, VisibleRival } from "./kinds/simulation/view.js";
export type { BorrowingStanding } from "./kinds/simulation/rules.js";
export type { DismissalLimit, FactorStanding, RaiseStanding, WarningCause } from "./kinds/simulation/performance.js";
export type { SimulationPlanning, PlannedEntry, PlannedOutcome, AnswerPreview, AnswerResult, AnswerEffect, PlanningOption, OfferingPlace, PlanningDestination, JobStanding, TakenPlace, RequirementStanding, CourseStanding, PerformanceStanding, WeekForecast, CashWarning } from "./kinds/simulation/planning.js";
export type { SimulationOutcome } from "./kinds/simulation/outcome.js";
export type { ActionType, GameAction, WeeklyActionPlan } from "./kinds/simulation/plan.js";
export type { SimulationProfileData, SimulationProfileChainRecord } from "./kinds/simulation/profile.js";
export type { SimulationMigration, SimulationMigrationStep, SimulationIdDomain } from "./kinds/simulation/migration.js";
