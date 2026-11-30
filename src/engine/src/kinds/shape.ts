/**
 * Shape tables for a kind's `validateState` (S145; 04 §3). Internal — not exported from the
 * package root or `/authoring`.
 *
 * A record's checks are written as a table typed against its interface:
 *
 *     const building: Shape<Building> = { id: string, x: integer, ... };
 *
 * `Shape<T>` requires a check for every key of `T` — optional keys included, through `-?` —
 * and rejects a key `T` does not have, so a field added to the state type and not to its table
 * fails the build. Each `Check<T>` is a type predicate, so a table cannot check a
 * string-literal union with a bare `string` check: the predicate would be too wide.
 *
 * A table checks what its interface names and ignores extra keys. Fields typed `unknown` take
 * `unchecked`. Numeric bounds are not implied by the type and are chosen per field — see
 * `integer`, `count` and the kind's own documentation of which fields it bounds and why.
 */

/** A check that, when it passes, proves `value` is a `T`. */
export type Check<T> = (value: unknown) => value is T;

/** One check per field of `T`, every field required. */
export type Shape<T> = { readonly [K in keyof T]-?: Check<T[K]> };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Any string. */
export const string: Check<string> = (value): value is string => typeof value === "string";

/** Any finite number. JSON cannot carry `NaN` or an infinity; a host-built state can. */
export const number: Check<number> = (value): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** A safe integer of either sign. */
export const integer: Check<number> = (value): value is number => Number.isSafeInteger(value);

/** A non-negative safe integer: a tick, a count, an index or an id ordinal. */
export const count: Check<number> = (value): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

export const boolean: Check<boolean> = (value): value is boolean => typeof value === "boolean";

/** A field typed `unknown`: present or not, anything passes. */
export const unchecked: Check<unknown> = (value): value is unknown => {
  void value;
  return true;
};

/** Exactly one of `values` — a string-literal or numeric-literal union, checked by membership. */
export function literal<const V extends readonly (string | number)[]>(...values: V): Check<V[number]> {
  return (value): value is V[number] => (values as readonly unknown[]).includes(value);
}

export function nullable<T>(check: Check<T>): Check<T | null> {
  return (value): value is T | null => value === null || check(value);
}

/** A field the type marks optional: absent, or present and passing `check`. */
export function optional<T>(check: Check<T>): Check<T | undefined> {
  return (value): value is T | undefined => value === undefined || check(value);
}

/**
 * A field the type marks required that a supported older save may still lack — the absence a
 * kind names in its contract, with the save version that lacks it. Narrows as if present, so
 * the kind's own read of the field must already default it (`?? null`, for example). Use it
 * only for a named absence, never to make a field optional.
 */
export function absentInOlderSaves<T>(check: Check<T>): Check<T> {
  return (value): value is T => value === undefined || check(value);
}

export function array<T>(check: Check<T>): Check<readonly T[]> {
  return (value): value is readonly T[] => Array.isArray(value) && value.every((entry) => check(entry));
}

/** A string-keyed record whose every value passes `check`. */
export function record<T>(check: Check<T>): Check<Readonly<Record<string, T>>> {
  return (value): value is Readonly<Record<string, T>> =>
    isPlainObject(value) && Object.values(value).every((entry) => check(entry));
}

/** A plain object passing every check in `shape`. */
export function object<T>(shape: Shape<T>): Check<T> {
  const entries = Object.entries(shape) as [string, Check<unknown>][];
  return (value): value is T =>
    isPlainObject(value) && entries.every(([key, check]) => check(value[key]));
}

/**
 * A union discriminated by `kind`: one table per member, every member required. A value whose
 * `kind` names no member fails.
 */
export function variants<T extends { readonly kind: string }>(
  shapes: { readonly [K in T["kind"]]-?: Shape<Extract<T, { readonly kind: K }>> },
): Check<T> {
  const checks = new Map(
    Object.entries(shapes).map(([kind, shape]) => [kind, object(shape as Shape<unknown>)] as const),
  );
  return (value): value is T => {
    if (!isPlainObject(value) || typeof value.kind !== "string") return false;
    const check = checks.get(value.kind);
    return check !== undefined && check(value);
  };
}
