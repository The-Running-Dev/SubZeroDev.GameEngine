/**
 * The pinned campaign schema (design 18 §7): ServiceContract's `content-contract/v2/campaign.json`,
 * vendored byte for byte under `schemas/` with its pin record beside it.
 *
 * Compiled once at startup with `Ajv2020`: every error collected, no type coercion, no inserted
 * defaults, no property removal, no remote schema loading. It checks a campaign document exactly
 * as parsed, before `fromPortable` sees it. Nothing here touches the network; the hash in the pin
 * record is what detects drift, and a test recomputes it.
 */

import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject } from "ajv";

/** The vendored schema and its pin record: three levels up from both `src/cli/mcp/` and
 *  `dist/cli/mcp/`. */
export const CAMPAIGN_SCHEMA_URL = new URL("../../../schemas/content-contract/v2/campaign.json", import.meta.url);
export const CAMPAIGN_PIN_URL = new URL("../../../schemas/content-contract/v2/campaign.pin.json", import.meta.url);

/** The most schema errors one file's diagnostic lists. A document that matches no kind fails every
 *  `anyOf` branch, so the full list is long and the first few already say what is wrong. */
const MAX_REPORTED_ERRORS = 10;

export interface CampaignSchemaError {
  readonly message: string;
  /** The failing keyword. Absent on the line that counts the errors left out. */
  readonly code?: string;
  /** The JSON pointer of the value the keyword failed on, `""` for the document. */
  readonly path?: string;
}

export type CampaignSchemaCheck = { readonly ok: true } | { readonly ok: false; readonly errors: readonly CampaignSchemaError[] };

/** Compiles the pinned schema and returns a checker over parsed documents. */
export function compileCampaignSchema(url: URL = CAMPAIGN_SCHEMA_URL): (document: unknown) => CampaignSchemaCheck {
  const ajv = new Ajv2020({ allErrors: true, strict: false, coerceTypes: false, useDefaults: false, removeAdditional: false });
  const validate = ajv.compile(JSON.parse(readFileSync(url, "utf8")) as object);
  return (document) => {
    if (validate(document)) return { ok: true };
    const all: CampaignSchemaError[] = (validate.errors ?? []).map((error: ErrorObject) => ({
      message: `${error.instancePath || "/"} ${error.message ?? error.keyword}`,
      code: error.keyword,
      path: error.instancePath,
    }));
    const listed = all.slice(0, MAX_REPORTED_ERRORS);
    if (all.length > listed.length) listed.push({ message: `… and ${all.length - listed.length} more` });
    return { ok: false, errors: listed };
  };
}
