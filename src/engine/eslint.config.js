// @ts-check
import tseslint from "typescript-eslint";

/**
 * Determinism guard (engine spec §2.1). The engine must be bit-reproducible across
 * JavaScript runtimes, so non-deterministic and non-bit-stable APIs are banned in
 * source. Tests may use them.
 */
export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Determinism: use the seeded RNG (core/determinism)." },
        { object: "Math", property: "pow", message: "Determinism: not bit-stable across engines; use integer math." },
        { object: "Math", property: "exp", message: "Determinism: not bit-stable across engines." },
        { object: "Math", property: "log", message: "Determinism: not bit-stable across engines." },
        { object: "Math", property: "sin", message: "Determinism: not bit-stable across engines." },
        { object: "Math", property: "cos", message: "Determinism: not bit-stable across engines." },
        { object: "Math", property: "tan", message: "Determinism: not bit-stable across engines." },
        { object: "Date", property: "now", message: "Determinism: no wall-clock in engine state." }
      ],
      "no-restricted-globals": [
        "error",
        { name: "Date", message: "Determinism: no wall-clock in engine logic; pass time in as data." }
      ],
      // #522: argument-less `localeCompare` collates by the host locale. A call naming its
      // locale (the simulation kind's contracted "en-US-POSIX") is still allowed.
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='localeCompare'][arguments.length<2]",
          message: "Determinism: localeCompare without a locale uses the host's; use a canonical comparator or name the locale."
        }
      ]
    }
  },
  {
    // Dependency arrow (04 §1.1). The core is game-agnostic: a core module never imports
    // a kind, a client, or the MCP adapter. TODO W1 made this a one-time scan; it is a
    // lint rule instead, so it holds on every commit the way the determinism guard does.
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/kinds/*", "**/kinds", "../../kinds/*", "../kinds/*"],
              message: "Dependency arrow (04 §1.1): the core must not import a kind. Kinds depend on the core, never the reverse."
            },
            {
              // Both the bare directory specifier (`../clients`, resolving to an index
              // module) and a nested file within it (`../clients/text/client.js`) need
              // covering — `**/clients/**` alone doesn't match the bare form, since `**`
              // after a trailing slash still expects at least one more path segment.
              group: ["**/clients", "**/clients/**", "**/mcp", "**/mcp/**"],
              message: "Dependency arrow (04 §1.1): the core must not import a client or the MCP adapter."
            }
          ]
        }
      ]
    }
  },
  {
    // Client contract (09-clients.md §2): "a client calls SessionStore and nothing else."
    // A client that imported a kind directly could reach past the projection boundary the
    // same way `09-clients.md` §6 says the surface itself prevents. The MCP server is a
    // client too (09 §7 — "a thin adapter over the same store"), so the same rule covers
    // `src/mcp/**` alongside `src/clients/**`. Same "lint rule instead of a one-time scan"
    // reasoning as the core-boundary rule above. Tests are exempt: a client's own test
    // harness legitimately builds a real store from a real kind and campaign, the same
    // integration-test shape every other kind/campaign test uses.
    files: ["src/clients/**/*.ts", "src/mcp/**/*.ts"],
    ignores: ["src/clients/**/*.test.ts", "src/mcp/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/kinds", "**/kinds/**"],
              message: "Client contract (09-clients.md §2): a client must not import a kind directly — it calls SessionStore and nothing else."
            }
          ]
        }
      ]
    }
  },
  {
    // The published examples (D10 §4) are an outside author's code: they reach the engine
    // only through its two entry points, and otherwise only into their own folder.
    files: ["examples/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!@the-running-dev/game-engine(/authoring)?$|\\./(?!.*\\.\\.))",
              message: "An example imports only @the-running-dev/game-engine, its /authoring subpath, or its own folder."
            }
          ]
        }
      ],
      // no-restricted-imports checks only static import declarations. `await import("x")` and the
      // type position `import("x").T` reach a module without one, so the same allowed set is
      // repeated here for both. A non-literal specifier can be neither checked nor allowed.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "ImportExpression:not([source.type='Literal'][source.value=/^(@the-running-dev\\/game-engine(\\/authoring)?|\\.\\/(?!.*\\.\\.).*)$/])",
          message: "An example imports only @the-running-dev/game-engine, its /authoring subpath, or its own folder, in dynamic import() too."
        },
        {
          selector:
            "TSImportType:not([argument.literal.value=/^(@the-running-dev\\/game-engine(\\/authoring)?|\\.\\/(?!.*\\.\\.).*)$/])",
          message: "An example imports only @the-running-dev/game-engine, its /authoring subpath, or its own folder, in import(\"...\").T too."
        }
      ]
    }
  }
);
