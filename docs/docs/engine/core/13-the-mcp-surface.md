---
title: '13. The MCP Surface'
sidebar_label: '13. The MCP Surface'
hide_title: true
---

<!-- Generated from design/20-contract.md by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->

## 13. The MCP Surface

The tool table itself — args, returns, one tool per session-store operation — moved to
[`SubZeroDev.ServiceContract`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract)'s
[`mcp-tool-contract.md`](https://github.com/The-Running-Dev/SubZeroDev.ServiceContract/blob/main/mcp-tool-contract.md):
it's a hosting-facing contract, not core engine material, even though `McpTools` (implemented
in `src/engine/src/mcp/server.ts`; see [Engine Package](/docs/guide/engine-package)) wraps this
repo's own session store (§7) with no runtime
dependency, tested end to end against it (`TODO.md` W17). Architecture §10 still holds:
no game logic in the adapter, no AI-specific path.

---
