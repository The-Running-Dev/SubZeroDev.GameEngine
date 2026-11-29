<#
.SYNOPSIS
Runs the replay regression oracle's cross-version comparison (07-replay.md §8), the release
workflow's Replay stage (S143).

.DESCRIPTION
Runs *this* tree's engine against the fixture/outcome pairs the baseline release committed:
the "did this change alter a game that already exists" question, distinct from the engine's
own test run, which only compares a build against its own commit's corpus (07-replay.md §1).

The candidate is -Tag: the pushed tag when publishing, the manifest's version when validating.
The baseline is the newest 'v*' tag at or below it in version order whose version the package
registry reports as published, chosen by `verify-release.mjs replay-baseline`: a tag whose
release failed is never a baseline, and a validation run of an already-released version
compares against that release, which is what the next release will do. Tags passed over are
printed and written to the summary. `verify-release.mjs replay-corpus` then reads the
baseline's pairs byte for byte and checks the candidate's own copies against them: a pair the
candidate changed or dropped fails here unless src/engine/fixtures/replay-acknowledgements.json
names it against this baseline.

The stage fails closed. A registry that cannot be asked (exit 2), no published baseline tag, a
baseline with no fixture directory or no pairs, an unreadable baseline file, a replay that
diverges, or a suite that compared fewer pairs than the corpus holds: each is a non-zero exit. There is no parameter that skips any of them; before S143
the first three exited 0, so a gate that compared nothing passed (90-decisions.md, S143).

Needs the engine's dependencies installed, every tag fetched, and a registry credential
(NODE_AUTH_TOKEN, GITHUB_TOKEN or GH_TOKEN). Run it from anywhere:

  $env:GH_TOKEN = gh auth token
  pwsh -NoProfile -File ./build/Test-ReplayOracle.ps1 -Tag v0.16.0

-Published states the published versions instead of asking the registry, as a comma-separated
list. The release Negatives stage passes it to select the temporary baselines it builds; the
Replay step never does. It chooses a baseline and skips nothing: whichever it selects must still
hold pairs and replay.
#>
[CmdletBinding()]
param (
    [Parameter(Mandatory)]
    [string] $Tag,

    [string] $Published
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$enginePath = Join-Path $repoRoot 'src/engine'
$suitePath = Join-Path $enginePath 'src/campaigns'
$guard = 'scripts/verify-release.mjs'
$caseSuffix = ': matches its committed Outcome'

function Add-Summary {
    param ([Parameter(Mandatory)] [string] $Text)
    if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value $Text -NoNewline }
}

# Runs one release guard from src/engine; any exit but 0 fails the stage with the guard's own
# exit code, so a rejection (1) and an unevaluated guard (2) stay distinguishable in the log.
function Invoke-ReplayGuard {
    param ([Parameter(Mandatory)] [string[]] $Arguments)
    Push-Location $enginePath
    try {
        $lines = @(& node $guard @Arguments 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    $lines | ForEach-Object { Write-Host $_ }
    if ($code -ne 0) {
        Add-Summary "- Replay stage refused at ``$($Arguments[0])`` (exit $code): $(@($lines | Select-Object -Skip 1) -join ' ')`n"
        exit $code
    }
    $values = @{}
    foreach ($line in $lines) {
        if ($line -match '^([A-Za-z_.][A-Za-z0-9_.-]*)=(.*)$') { $values[$Matches[1]] = $Matches[2] }
    }
    return $values
}

$source = if ($PSBoundParameters.ContainsKey('Published')) {
    @('--published', $Published)
} else {
    @('--package', (Get-Content -LiteralPath (Join-Path $enginePath 'package.json') -Raw | ConvertFrom-Json).name)
}
$resolution = Invoke-ReplayGuard (@('replay-baseline', '--tag', $Tag, '--root', $repoRoot) + $source)
$baseline = $resolution['baseline']
$skipped = $resolution['unpublished_skipped']
Write-Host "Comparing candidate $Tag against $baseline (unpublished tags passed over: $skipped)"

$work = Join-Path ([System.IO.Path]::GetTempPath()) "replay-oracle-$([guid]::NewGuid().ToString('N'))"
$corpusDir = Join-Path $work 'corpus'
$report = Join-Path $work 'vitest.json'
[void] (New-Item -ItemType Directory -Path $work)
try {
    $corpus = Invoke-ReplayGuard @('replay-corpus', '--baseline', $baseline, '--out', $corpusDir, '--root', $repoRoot)
    $compared = [int] $corpus['compared']

    # Discovered, not listed: a kind's replay suite that is never named here still runs. Before
    # S143 three suites were listed by hand and two (bulgaria-stable-life, long-horizon) never ran.
    $suites = @(Get-ChildItem -LiteralPath $suitePath -Filter '*.replay.test.ts' -File | Sort-Object Name)
    if ($suites.Count -eq 0) { throw "No *.replay.test.ts under $suitePath." }

    $env:REPLAY_BASELINE_DIR = $corpusDir
    Push-Location $enginePath
    try {
        npx vitest run @($suites | ForEach-Object { "src/campaigns/$($_.Name)" }) --reporter=default --reporter=json "--outputFile.json=$report"
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
        Remove-Item Env:\REPLAY_BASELINE_DIR -ErrorAction SilentlyContinue
    }
    if ($code -ne 0) {
        Add-Summary "- Replay stage failed: the candidate does not replay the $baseline corpus (vitest exit $code)`n"
        throw "The replay oracle failed against $baseline (exit $code)."
    }
    if (-not (Test-Path -LiteralPath $report -PathType Leaf)) { throw "vitest wrote no JSON report to $report." }

    # A pair is counted only when a suite ran it, passed or (for an `unrunnable` fixture)
    # skipped it by name. A pair no suite claims is a pair nothing compared.
    $results = (Get-Content -LiteralPath $report -Raw | ConvertFrom-Json).testResults
    $rows = foreach ($suite in $suites) {
        $file = @($results | Where-Object { [System.IO.Path]::GetFileName($_.name) -eq $suite.Name })
        $cases = @($file | ForEach-Object { $_.assertionResults } | Where-Object { $_.title.EndsWith($caseSuffix) })
        [pscustomobject]@{
            Suite = $suite.Name
            Passed = @($cases | Where-Object status -eq 'passed').Count
            Skipped = @($cases | Where-Object { $_.status -in 'skipped', 'pending', 'todo' }).Count
        }
    }
    $counted = ($rows | Measure-Object -Property Passed -Sum).Sum + ($rows | Measure-Object -Property Skipped -Sum).Sum
    if ($counted -ne $compared) {
        throw "The replay suites compared $counted pair(s); the $baseline corpus holds $compared. A pair no suite ran was not compared."
    }

    $lines = [System.Collections.Generic.List[string]]::new()
    $lines.Add("`n## Replay`n`n")
    $lines.Add("- Candidate ``$Tag`` against baseline ``$baseline``: $compared of $($corpus['pairs']) baseline pair(s) compared`n")
    $lines.Add("- Unpublished tags passed over: $skipped`n")
    foreach ($row in $rows) {
        $lines.Add("- ``$($row.Suite)``: $($row.Passed) compared$(if ($row.Skipped) { ", $($row.Skipped) skipped as unrunnable" })`n")
    }
    $lines.Add("- Acknowledgements: $($corpus['acknowledgements'])`n")
    foreach ($kind in 'acknowledged_changed', 'acknowledged_dropped') {
        foreach ($name in @($corpus[$kind] -split ',' | Where-Object { $_ })) {
            $lines.Add("- Acknowledged ($($kind.Substring('acknowledged_'.Length))): ``$name`` -- $($corpus["reason.$name"])`n")
        }
    }
    $notInBaseline = @($corpus['not_in_baseline'] -split ',' | Where-Object { $_ } | ForEach-Object { '`' + $_ + '`' })
    $notInBaselineText = if ($notInBaseline.Count) { $notInBaseline -join ', ' } else { 'none' }
    $lines.Add("- Not in baseline: $notInBaselineText`n")
    $text = -join $lines
    Write-Host $text
    Add-Summary $text
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
