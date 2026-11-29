<#
.SYNOPSIS
Runs the 0.11 release-candidate compatibility sweep (W104) from a clean checkout.

.DESCRIPTION
Composes, into one documented command, the checks that together decide whether
the current tree can call itself a compatibility candidate against a prior
release tag (W104.7):

  1. typecheck, lint, and the full test suite from src/engine -- includes the
     W96.2/W104.1 regression-evidence manifest (regressionManifest.test.ts and
     scripts/w104-manifest.test.ts), which fails the moment a named suite, fixture,
     host, built-in campaign/version, or packed-consumer file goes missing; the v0.10.0
     compatibility baseline comparison (W104.2, scripts/capture-compat-baseline.test.ts);
     and the representative-save load-through-SessionStore proof (W104.3,
     scripts/capture-save-fixtures.test.ts). This is also W104.5's in-repository evidence
     for the text client and MCP server: `lint` re-runs the client-boundary rule
     (eslint.config.js) that fails if either imports a kind instead of calling only
     `SessionStore`, and `test` re-runs their full API-coverage suites
     (src/clients/text/client.test.ts, src/mcp/server.test.ts) against a real store built
     from the same source this sweep packs below. Neither is a published export (only `.`
     and `./authoring` are), so there is no separate "against the packed archive" step for
     them the way there is for consumer-smoke. W104.5's other three named consumers --
     the static host (SubZeroDev.Platform's game-service workload), Adventures, and the
     service-contract generator -- live in repositories this sweep does not contain, so
     it cannot verify them automatically (the same cross-repo limit #391 recorded for
     W103.7). They were verified manually against this engine's packed 0.10.0 tarball
     (commit e52e7a1) on 2026-09-07: SubZeroDev.ServiceContract's full suite (59 tests),
     SubZeroDev.Platform's game-service suite including its dependency-direction surface
     guard (197 tests, 1 pre-existing skip) with its durable/Postgres profile, and
     SubZeroDev.Adventures' lint/typecheck/test/test:browser/test:build (274 tests) with
     its engine submodule bumped to the same commit -- all green, evidence recorded on
     issue #392. That check is a point-in-time proof, not a standing gate; it needs
     re-running the next time any of the three repositories re-vendors this engine.
  2. The replay regression oracle (07-replay.md), run locally against the
     baseline tag's own committed fixtures and outcomes -- the same
     REPLAY_BASELINE_DIR mechanism build/Test-ReplayOracle.ps1 (the
     Replay stage of .github/workflows/release-engine-package.yml, S143) runs
     before Pack on every release tag push and validation run.
     Running it here proves W104.4 (byte-identical replay) without waiting
     for a tag.
  3. npm pack, with the same tarball-content assertions build/Test-EnginePackage.ps1
     (ci.yml's engine job) makes (no src/, no tsconfig, no test artifacts, dist/ present) --
     W104.6's clean-pack half.
  4. The packed-tarball consumer smoke (consumer-smoke/), installed with no
     workspace resolution back into src/engine -- W104.6's install/compile/run
     half, exercising the public and ./authoring entry points together.

This script does not replace ci.yml's engine job or the release workflow's Replay stage; it
reproduces their combined
result on demand, from any machine, without needing a release tag pushed
first -- exactly the gap W104 exists to close before 0.11 is cut.

.PARAMETER BaselineTag
The prior release tag to compare replay fixtures against. Defaults to the
most recent 'v*' tag reachable from HEAD. build/Test-ReplayOracle.ps1 no longer resolves
this way: since S143 it takes the newest 'v*' tag at or below its -Tag candidate in version
order whose version the package registry reports as published, so the two can pick different
baselines.

.PARAMETER SkipConsumerSmoke
Skip the packed-tarball consumer-smoke step. For a fast local re-run of the
engine-only checks; CI always runs the full sweep.
#>
[CmdletBinding()]
param (
    [Parameter()]
    [ValidateNotNullOrEmpty()]
    [string] $BaselineTag,

    [Parameter()]
    [switch] $SkipConsumerSmoke
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

function Find-RepositoryRoot {
    param ([Parameter(Mandatory)] [string] $StartPath)
    $current = Resolve-Path -LiteralPath $StartPath | Select-Object -ExpandProperty Path
    while ($true) {
        if (Test-Path -LiteralPath (Join-Path $current '.git')) { return $current }
        $parent = Split-Path -Path $current -Parent
        if ([string]::IsNullOrEmpty($parent) -or $parent -eq $current) {
            throw "Could not find a repository root (.git) above '$StartPath'."
        }
        $current = $parent
    }
}

$repoRoot = Find-RepositoryRoot -StartPath $PSScriptRoot
$enginePath = Join-Path $repoRoot 'src/engine'
$consumerSmokePath = Join-Path $repoRoot 'consumer-smoke'

function Invoke-Step {
    param (
        [Parameter(Mandatory)] [string] $Name,
        [Parameter(Mandatory)] [scriptblock] $Script
    )
    Write-Host "==> $Name" -ForegroundColor Cyan
    & $Script
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) {
        throw "Compatibility sweep failed at step: $Name (exit $LASTEXITCODE)"
    }
}

if (-not $BaselineTag) {
    $tags = git -C $repoRoot tag --list 'v*' --sort=-v:refname
    if (-not $tags) {
        throw "No 'v*' tags found — nothing to compare the replay corpus against yet."
    }
    $BaselineTag = ($tags -split "`n")[0]
}
Write-Host "Compatibility sweep baseline tag: $BaselineTag" -ForegroundColor Yellow

Push-Location $enginePath
try {
    Invoke-Step 'Install dependencies' { npm ci }
    Invoke-Step 'Typecheck' { npm run typecheck }
    Invoke-Step 'Lint' { npm run lint }
    Invoke-Step 'Test (includes W104.1 regression-evidence manifest)' { npm test }

    Invoke-Step "Replay oracle vs $BaselineTag (W104.4)" {
        $baselineDir = Join-Path ([System.IO.Path]::GetTempPath()) "replay-baseline-$BaselineTag"
        if (Test-Path $baselineDir) { Remove-Item $baselineDir -Recurse -Force }
        New-Item -ItemType Directory -Path $baselineDir | Out-Null

        $paths = git -C $repoRoot ls-tree -r --name-only $BaselineTag -- src/engine/fixtures/replay |
            Where-Object { $_ -match '\.(fixture|outcome)\.json$' }
        foreach ($path in $paths) {
            $name = Split-Path -Path $path -Leaf
            git -C $repoRoot show "${BaselineTag}:${path}" | Out-File -FilePath (Join-Path $baselineDir $name) -Encoding utf8
        }
        if (-not (Get-ChildItem -Path $baselineDir -Filter '*.fixture.json' -ErrorAction SilentlyContinue)) {
            Write-Host "$BaselineTag predates the replay corpus — nothing to compare yet." -ForegroundColor Yellow
            return
        }

        $env:REPLAY_BASELINE_DIR = $baselineDir
        try {
            npx vitest run `
                src/campaigns/bulgaria-bureaucracy.replay.test.ts `
                src/campaigns/stable-life.replay.test.ts `
                src/campaigns/world-graph-mvp.replay.test.ts
        } finally {
            Remove-Item Env:\REPLAY_BASELINE_DIR
        }
    }

    $tarballPath = $null
    Invoke-Step 'Pack package (W104.6)' {
        $tarballName = (npm pack --silent | Select-Object -Last 1).Trim()
        $script:tarballPath = Join-Path $enginePath $tarballName
    }

    # The four archive assertions, and the digest, come from the shared release guard
    # (src/engine/scripts/verify-release.mjs, W108.5) rather than from `tar -tzf`. MSYS tar on
    # Windows reads a `D:\...` argument as an scp host and fails on an archive it never opened,
    # so this step could not run on a Windows checkout at all -- W107 asserted the four by hand
    # instead, which is not the same thing as the gate running. The guard parses the tar headers
    # in Node, so one implementation now covers this sweep, the release workflow and a local run.
    Invoke-Step 'Inspect tarball contents and record its digest (W104.6)' {
        $guard = Join-Path $enginePath 'scripts/verify-release.mjs'
        node $guard archive --archive $tarballPath
        if ($LASTEXITCODE -ne 0) { throw "the archive guard rejected $tarballPath (exit $LASTEXITCODE)" }
    }

    if (-not $SkipConsumerSmoke) {
        Push-Location $consumerSmokePath
        try {
            if (Test-Path 'node_modules') { Remove-Item 'node_modules' -Recurse -Force }
            if (Test-Path 'dist') { Remove-Item 'dist' -Recurse -Force }
            $env:ENGINE_TARBALL = $tarballPath
            try {
                Invoke-Step 'Consumer smoke: install (W104.6)' { npm ci }
                Invoke-Step 'Consumer smoke: install engine tarball (W104.6)' { npm run install:engine }
                Invoke-Step 'Consumer smoke: build + run (W104.6)' { npm run build; npm run smoke }
            } finally {
                Remove-Item Env:\ENGINE_TARBALL
            }
        } finally {
            Pop-Location
        }
    } else {
        Write-Host "Skipping consumer smoke (-SkipConsumerSmoke)." -ForegroundColor Yellow
    }
} finally {
    Pop-Location
}

Write-Host "Compatibility sweep passed against baseline $BaselineTag." -ForegroundColor Green
