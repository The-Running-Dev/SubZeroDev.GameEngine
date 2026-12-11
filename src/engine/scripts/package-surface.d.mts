// Types for package-surface.mjs, so scripts/package-surface.test.ts typechecks against it.

export declare const BIN_NAME: string;
export declare const BIN_TARGET: string;
export declare const SHEBANG: string;
export declare const TOOLS_EXPORT: string;
export declare const SCHEMA_ENTRY: string;
export declare const LIBRARY_EXPORTS: readonly string[];

export declare function walkImports(
  files: ReadonlyMap<string, Buffer>,
  entry: string,
): { modules: Set<string>; bare: Set<string>; broken: string[] };

export declare function packageSurfaceProblems(
  entries: readonly { name: string; type: string; data: Buffer }[],
  repository: { tools: Buffer; pin: { sha256: string } },
): string[];
