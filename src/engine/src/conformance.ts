/**
 * The host-conformance surface, published as `@the-running-dev/game-engine/conformance`
 * (20-contract §7.5): checks a host runs against its own adapter, in its own test suite.
 *
 * Named re-exports only, so the pinned export list in `authoring.test.ts` can read them.
 */

export { checkSessionPersistence } from "./conformance/persistence.js";
export type { PersistenceCheck, PersistenceCheckFailure } from "./conformance/persistence.js";
