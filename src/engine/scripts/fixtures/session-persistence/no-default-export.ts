/** S150.4: a module with a factory, but not as its default export. */
import { createMemoryPersistence } from "../../session-bench-persistence.js";

export const createPersistence = createMemoryPersistence;
