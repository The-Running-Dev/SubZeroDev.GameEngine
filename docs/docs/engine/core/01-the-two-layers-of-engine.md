---
title: '1. The Two Layers of "Engine"'
sidebar_label: '1. The Two Layers of "Engine"'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 1. The Two Layers of "Engine"

Two things get called "the engine." They are different, and the split is load-bearing.

- **The pure engine** — a set of pure functions. `f(state, action) → new state`. No
  I/O, no session, no clock. Testable, replayable, deterministic. This is what the Kind
  interface and the reducers live in.
- **The session store** — a thin stateful layer *above* the pure engine that holds
  serialized state blobs by id, so a client can `resume` (architecture §2). It does I/O;
  it holds no game logic.

The platform API (§7) is the session store's surface. Clients talk to it; it calls the
pure engine.

### 1.1 Internal Modules

The core is one public surface but several internal modules, each a single
responsibility. This is code organization, not new API — a peer-review recommendation to
keep the growing core maintainable. The `src/engine/src/core/` layout mirrors it.

| Module | Owns | Section |
|---|---|---|
| `kernel` | the `GameState` envelope, the `Engine`, `submitAction` | §2, §4 |
| `session` | the session store, save/load handles, the profile store | §7, §7.1 |
| `persistence` | canonical serialize/deserialize, `SaveEnvelope`, migration | §10 |
| `projection` | the `project` mechanism, audiences | §9 |
| `validation` | the tiered validator, `ValidationResult` | §11 |
| `registry` | the content registry, campaign resolution | §10.1 |
| `localization` | `LocKey` resolution against string tables | §12, §17 |
| `determinism` | the RNG handle, streams, the harness | §8, §14 |
| `observability` | the `Emitter`, `EngineEvent`, sinks | [`05-observability.md`](../05-observability.md) |
| `composition` | the host roots and the port interfaces | [`06-extensibility.md`](../06-extensibility.md) |

Kinds (`kinds/`) and clients (`clients/`, `mcp/`) sit above; the dependency arrow points
only downward — a core module never imports a kind or client.

---
