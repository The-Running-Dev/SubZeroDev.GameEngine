/**
 * Story-graph kind — declared, bounded parameters (S178).
 *
 * Contract: `03-story-graph-kind.md` §4 (`Choice.params`), §5 (`set_param`), §8.2 step 0,
 * §9 (`choiceParams`), §11.
 *
 * One module owns the declaration and the one rule that checks a supplied value against it,
 * so every caller — a player's choice now, a host's reported result later (S184) — refuses
 * exactly the same values. An integer bound is either a constant or `{ var }`, read from the
 * variables at the moment of checking, never cached: a bound moves with its variable.
 *
 * The check is pure and never throws on what a client sends — a value of any shape is
 * refused, not crashed on. A `{ var }` bound naming a variable that is absent or not a
 * finite integer *does* throw: Tier 1 validation (`validateParamDecls`) has already rejected
 * content that could reach that, so it is the runtime backstop for corrupted state, the same
 * class as every guard in `variables.ts`.
 */

import type { ActionParams } from "../../core/kernel/types.js";
import type { ValidationError } from "../../core/validation/types.js";
import type { VarValue, VariableSchema } from "./variables.js";

/** A constant, or the current value of a declared integer variable. */
export type IntBound = number | { var: string };

export type ParamDecl =
  | { type: "int"; min: IntBound; max: IntBound }
  | { type: "bool" }
  | { type: "enum"; values: string[] };

export type ParamDecls = Record<string, ParamDecl>;

/** A declaration with every bound read — what a client is shown (03 §9). */
export type ResolvedParamDecl =
  | { type: "int"; min: number; max: number }
  | { type: "bool" }
  | { type: "enum"; values: string[] };

function resolveBound(bound: IntBound, variables: Readonly<Record<string, VarValue>>): number {
  if (typeof bound === "number") return bound;
  const value = Object.hasOwn(variables, bound.var) ? variables[bound.var] : undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`story-graph params: bound variable "${bound.var}" is not an integer in state`);
  }
  return value;
}

/**
 * Every declaration with its bounds read from `variables`, in sorted name order. A variable
 * bound may have moved past the other bound; the resolved range is then empty, every value
 * is refused, and the client is shown exactly that.
 */
export function resolveParams(
  decls: Readonly<ParamDecls>,
  variables: Readonly<Record<string, VarValue>>,
): Record<string, ResolvedParamDecl> {
  // `Object.fromEntries` defines own data properties, so a parameter named `__proto__` is
  // an ordinary key rather than a prototype write.
  return Object.fromEntries(
    Object.keys(decls)
      .sort()
      .map((name): [string, ResolvedParamDecl] => {
        const decl = decls[name]!;
        switch (decl.type) {
          case "int":
            return [name, { type: "int", min: resolveBound(decl.min, variables), max: resolveBound(decl.max, variables) }];
          case "bool":
            return [name, { type: "bool" }];
          case "enum":
            return [name, { type: "enum", values: [...decl.values] }];
        }
      }),
  );
}

/** The first supplied key `decls` does not declare, in sorted order, or `undefined`. */
export function undeclaredParam(decls: Readonly<ParamDecls>, values: ActionParams | undefined): string | undefined {
  if (values === undefined) return undefined;
  return Object.keys(values).sort().find((key) => !Object.hasOwn(decls, key));
}

function accepts(decl: ResolvedParamDecl, value: unknown): boolean {
  switch (decl.type) {
    case "int":
      return typeof value === "number" && Number.isInteger(value) && value >= decl.min && value <= decl.max;
    case "bool":
      return typeof value === "boolean";
    case "enum":
      return typeof value === "string" && decl.values.includes(value);
  }
}

/**
 * The first declared parameter, in sorted order, whose supplied value is missing, of the
 * wrong type, not a finite integer, outside its resolved bounds or not one of its values —
 * or `undefined` when every one is acceptable. Undeclared keys are `undeclaredParam`'s.
 */
export function invalidParam(
  decls: Readonly<ParamDecls>,
  values: ActionParams | undefined,
  variables: Readonly<Record<string, VarValue>>,
): string | undefined {
  const resolved = resolveParams(decls, variables);
  return Object.keys(resolved).find((name) => {
    const supplied = values !== undefined && Object.hasOwn(values, name) ? values[name] : undefined;
    return !accepts(resolved[name]!, supplied);
  });
}

// ---------------------------------------------------------------------------
// Tier 1 (03 §11)
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function declarationError(path: string): ValidationError {
  return { code: "invalid_param_declaration", messageKey: "story-graph.reason.invalid_param_declaration", path };
}

/**
 * A `{ var }` bound names a declared, visible `int`. Visible because the view shows the
 * resolved bound and `invalid_param` probing would reveal it anyway: a hidden variable as a
 * bound would hand its value to the client (90-decisions, S178).
 */
function boundError(bound: unknown, schema: VariableSchema, path: string): ValidationError | undefined {
  if (typeof bound === "number") return Number.isInteger(bound) ? undefined : declarationError(path);
  if (!isPlainObject(bound) || typeof bound.var !== "string" || Object.keys(bound).length !== 1) return declarationError(path);
  if (!Object.hasOwn(schema, bound.var)) {
    return { code: "undeclared_variable", messageKey: "story-graph.reason.undeclared_variable", path: bound.var };
  }
  const decl = schema[bound.var]!;
  return decl.type === "int" && decl.visible === true ? undefined : declarationError(path);
}

/**
 * Every structural fault in a `params` block, each pathed `<path>.<name>`: an unknown type,
 * a bound that is neither a whole number nor a `{ var }` naming a visible integer, constant
 * bounds with `min` above `max`, and an enum whose values are empty, repeated or not strings.
 * `params` itself not being an object is one error at `path`.
 */
export function validateParamDecls(params: unknown, schema: VariableSchema, path: string): ValidationError[] {
  if (!isPlainObject(params)) return [declarationError(path)];
  const errors: ValidationError[] = [];
  for (const name of Object.keys(params).sort()) {
    const decl = params[name];
    const at = `${path}.${name}`;
    if (!isPlainObject(decl)) {
      errors.push(declarationError(at));
      continue;
    }
    switch (decl.type) {
      case "bool":
        break;
      case "int": {
        const bounds = [boundError(decl.min, schema, `${at}.min`), boundError(decl.max, schema, `${at}.max`)];
        const found = bounds.filter((e): e is ValidationError => e !== undefined);
        errors.push(...found);
        if (found.length === 0 && typeof decl.min === "number" && typeof decl.max === "number" && decl.min > decl.max) {
          errors.push(declarationError(at));
        }
        break;
      }
      case "enum": {
        const values = decl.values;
        const ok =
          Array.isArray(values) &&
          values.length > 0 &&
          values.every((v) => typeof v === "string") &&
          new Set(values).size === values.length;
        if (!ok) errors.push(declarationError(at));
        break;
      }
      default:
        errors.push(declarationError(at));
    }
  }
  return errors;
}
