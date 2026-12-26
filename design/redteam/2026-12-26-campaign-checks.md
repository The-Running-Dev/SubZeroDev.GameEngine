# Red Team — Campaign Checks (PR 824)

Reviewed commit `d7ee7570`. Supplied by the owner on 2026-12-26; static review, no runtime tests.
Each finding was checked against the code or contract. RT-01 was reproduced with an A↔B include
cycle; RT-03's cost was not measured.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| RT-01 | High | Single-file attribution hides an error only the whole set shows | Defect. Report the combined build's errors |
| RT-02 | High | C33 promised that `mcp` accepts what `check` passes | Defect. `check --data`, and C33 narrowed to what runs |
| RT-03 | High | The per-campaign state cap does not bound a request | Defect. One work budget per request |
| RT-04 | Medium | Command and server differ on a non-object document | Defect. The server takes any JSON value |
| RT-05 | Medium | Schema findings were English only | Defect. `code` and `path` |
| RT-06 | Medium | `ok` with unfinished reachability | Defect. `complete` and `--require-complete` |

## Targeted review of the corrections

Reviewed commit `f6894ddb`. Supplied by the owner on 2026-12-26.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| F01 | Blocking | Exit `0` outranked strict mode's exit `9` | Corrected. `0` is the fallback |
| F02 | Blocking | No `unknown` verdict did not mean the search finished | Corrected. `complete` requires no `bounded` report |
| F03 | Blocking | `code` and `path` matching could pin a shared fault on one file | Corrected. Provenance recorded where raised |
| F04 | Non-blocking | Successor counting left evaluation work unbudgeted | Corrected. Attempted work is charged |
