/** S150.4: a default export that is an adapter, not a factory that makes one. */
import { createMemoryPersistence } from "../../session-bench-persistence.js";

export default createMemoryPersistence();
