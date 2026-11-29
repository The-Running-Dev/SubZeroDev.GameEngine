<#
.SYNOPSIS
The release workflow's stages (.github/workflows/release-engine-package.yml), one per -Stage.

.DESCRIPTION
The workflow runs the same stages in `publish` and `validate` mode, so the guards that gate a
publication are the guards a validation run exercises (W108.5). The guard logic itself lives in
src/engine/scripts/verify-release.mjs, where it is unit tested; these stages only sequence it.

Values move between steps as workflow step outputs, passed here as environment variables:

  Mode             EVENT_NAME, GIT_REF, INPUT_TAG       -> writes mode, tag to GITHUB_OUTPUT
  Registry         NODE_AUTH_TOKEN                      -> exit 2 is "could not be evaluated"
  RegistryOutcome  REGISTRY_OUTCOME, MODE               -> job summary line
  Pack             (none)                               -> writes tarball to GITHUB_OUTPUT
  Archive          TARBALL [, DIGEST]                   -> writes digest to GITHUB_OUTPUT, or re-checks DIGEST
  Replay           TAG, NODE_AUTH_TOKEN                 -> fails unless the candidate replays the newest published release's corpus
  Consumer         TARBALL                              -> consumer smoke against that archive
  Negatives        TARBALL, DIGEST, TAG                 -> each guard must reject its case
  Publish          TARBALL, DIGEST, NODE_AUTH_TOKEN     -> npm publish of the inspected archive
  Report           MODE, TAG, TARBALL, DIGEST           -> job summary

A local validation run needs no GitHub variables: GITHUB_OUTPUT and GITHUB_STEP_SUMMARY are
optional, and the outputs are printed instead.
#>
[CmdletBinding()]
param (
    [Parameter(Mandatory)]
    [ValidateSet('Mode', 'Registry', 'RegistryOutcome', 'Replay', 'Pack', 'Archive', 'Consumer', 'Negatives', 'Publish', 'Report')]
    [string] $Stage
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$enginePath = Join-Path $repoRoot 'src/engine'
$guard = 'scripts/verify-release.mjs'
$oracle = Join-Path $PSScriptRoot 'Test-ReplayOracle.ps1'

function Get-EnvironmentValue {
    param ([Parameter(Mandatory)] [string] $Name)
    $value = [Environment]::GetEnvironmentVariable($Name)
    if ($null -eq $value) { return '' }
    return $value
}

function Add-Output {
    param ([Parameter(Mandatory)] [string] $Line)
    Write-Host $Line
    if ($env:GITHUB_OUTPUT) { Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value $Line }
}

function Add-Summary {
    param ([Parameter(Mandatory)] [string] $Text)
    if ($env:GITHUB_STEP_SUMMARY) { Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Value $Text -NoNewline }
}

# Runs a command from src/engine and returns its exit code, printing what it wrote.
function Invoke-Guard {
    param ([Parameter(Mandatory)] [string[]] $Arguments)
    Push-Location $enginePath
    try {
        $lines = @(& node $guard @Arguments 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    $lines | ForEach-Object { Write-Host $_ }
    return [pscustomobject]@{ Code = $code; Lines = $lines }
}

function Assert-Guard {
    param ([Parameter(Mandatory)] [string[]] $Arguments)
    $result = Invoke-Guard $Arguments
    if ($result.Code -ne 0) { exit $result.Code }
    return $result
}

function Get-Manifest {
    Get-Content -LiteralPath (Join-Path $enginePath 'package.json') -Raw | ConvertFrom-Json
}

function Get-Required {
    param ([Parameter(Mandatory)] [string] $Name)
    $value = Get-EnvironmentValue $Name
    if (-not $value) { throw "Stage $Stage needs the $Name environment variable." }
    return $value
}

switch ($Stage) {
    # A validation run has no tag of its own, so it validates against the tag the current
    # manifest would require. That is the whole point: the candidate is checked before a tag
    # exists, not after one has been pushed.
    'Mode' {
        $tag = Get-EnvironmentValue 'INPUT_TAG'
        if (-not $tag) { $tag = "v$((Get-Manifest).version)" }
        $result = Assert-Guard @('mode', '--event', (Get-EnvironmentValue 'EVENT_NAME'), '--ref', (Get-EnvironmentValue 'GIT_REF'), '--input-tag', $tag)
        foreach ($line in $result.Lines | Where-Object { $_ -match '^(mode|tag)=' }) { Add-Output $line }
    }

    # Exit 2 is "could not be evaluated", which is not a pass. In validation mode the workflow
    # records that and continues; a publish run requires a real answer.
    'Registry' {
        $manifest = Get-Manifest
        [void] (Assert-Guard @('registry', '--package', $manifest.name, '--version', $manifest.version))
    }

    'RegistryOutcome' {
        Add-Summary ("- Registry availability guard: **{0}** (mode ``{1}``)`n" -f (Get-EnvironmentValue 'REGISTRY_OUTCOME'), (Get-EnvironmentValue 'MODE'))
    }

    # The cross-version comparison (07-replay.md §8), run before Pack so a candidate that no
    # longer replays the newest published release's corpus never reaches Publish. It has no bypass: a
    # missing baseline fails here rather than skipping (90-decisions.md, S143).
    'Replay' {
        & pwsh -NoProfile -File $oracle -Tag (Get-Required 'TAG')
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    # `prepack` starts by removing dist, so this is the package that would publish from a clean
    # checkout. The sentinel proves that: a file planted in dist beforehand must not survive
    # into the archive. The tarball path is an output -- every later step must use this
    # archive, never a second pack.
    'Pack' {
        Push-Location $enginePath
        try {
            [void] (New-Item -ItemType Directory -Force -Path 'dist')
            [System.IO.File]::WriteAllText((Join-Path $enginePath 'dist/stale-sentinel.txt'), "stale output from a previous build`n")
            $tarball = "$(npm pack --silent | Select-Object -Last 1)".Trim()
            if ($LASTEXITCODE -ne 0) { throw "'npm pack' failed with exit code $LASTEXITCODE." }
            if (-not $tarball) { throw 'npm pack produced no tarball name.' }
            if (-not (Test-Path -LiteralPath $tarball -PathType Leaf)) { throw "npm pack did not produce $tarball." }
            if (@(tar -tzf $tarball) -match 'stale-sentinel') {
                throw 'the clean build did not remove stale dist output'
            }
            Add-Output "tarball=$tarball"
        } finally {
            Pop-Location
        }
    }

    # Without DIGEST this inspects the archive and records its digest. With DIGEST it
    # re-checks that the archive the consumer smoke used is still the inspected one.
    'Archive' {
        $arguments = @('archive', '--archive', (Get-Required 'TARBALL'))
        $digest = Get-EnvironmentValue 'DIGEST'
        if ($digest) { $arguments += @('--expect', $digest) }
        $result = Assert-Guard $arguments
        if (-not $digest) {
            foreach ($line in $result.Lines | Where-Object { $_ -match '^digest=' }) { Add-Output $line }
        }
    }

    'Consumer' {
        $env:ENGINE_TARBALL = Join-Path $enginePath (Get-Required 'TARBALL')
        try {
            foreach ($arguments in @(@('ci'), @('run', 'install:engine'), @('run', 'build'), @('run', 'smoke'))) {
                npm --prefix (Join-Path $repoRoot 'consumer-smoke') @arguments
                if ($LASTEXITCODE -ne 0) { throw "'npm $($arguments -join ' ')' failed with exit code $LASTEXITCODE." }
            }
        } finally {
            Remove-Item Env:\ENGINE_TARBALL -ErrorAction SilentlyContinue
        }
    }

    # Negative evidence. A guard that has never rejected anything is not known to constrain
    # anything, so a validation run proves each rejection against this very candidate. Each
    # case must exit 1: exiting 0 fails the stage, and so does exit 2 ("could not be
    # evaluated"), which is not evidence that the guard fired.
    'Negatives' {
        $tarball = Get-Required 'TARBALL'
        $digest = Get-Required 'DIGEST'

        function Assert-Rejected {
            param (
                [Parameter(Mandatory)] [string] $Label,
                [Parameter(Mandatory)] [string[]] $Arguments
            )
            $code = (Invoke-Guard $Arguments).Code
            if ($code -eq 0) { throw "NOT REJECTED: $Label" }
            if ($code -ne 1) { throw "WRONG EXIT for ${Label}: expected 1 (rejected), got $code" }
            Add-Summary "- Rejected as expected: $Label`n"
        }

        Assert-Rejected 'a tag that does not match the manifest version' @('tag', '--tag', 'v0.0.0')

        $readme = Join-Path $repoRoot 'README.md'
        [System.IO.File]::AppendAllText($readme, "`n")
        try {
            Assert-Rejected 'a candidate tree with a tracked modification' @('clean', '--root', $repoRoot)
        } finally {
            git -C $repoRoot checkout -- README.md
        }

        $substituted = Join-Path $enginePath 'substituted.tgz'
        Copy-Item -LiteralPath (Join-Path $enginePath $tarball) -Destination $substituted
        try {
            [System.IO.File]::AppendAllText($substituted, "appended`n")
            Assert-Rejected 'an archive modified after its digest was recorded' @('archive', '--archive', $substituted, '--expect', $digest)
        } finally {
            Remove-Item -LiteralPath $substituted -Force
        }

        # The Replay stage's four rejections (S143.8), each run through the whole stage rather
        # than one guard, and each required to fail for its own reason: a rejection for some
        # other cause is not evidence that this case is caught.
        $tag = Get-Required 'TAG'
        $corpus = 'src/engine/fixtures/replay'
        $target = "$corpus/bureaucracy-full-arc.outcome.json"
        $targetPath = Join-Path $repoRoot $target
        $acknowledgementsPath = Join-Path $repoRoot 'src/engine/fixtures/replay-acknowledgements.json'

        function Assert-ReplayRejected {
            param (
                [Parameter(Mandatory)] [string] $Label,
                [Parameter(Mandatory)] [string] $Expect,
                [Parameter(Mandatory)] [string] $Baseline
            )
            $summary = $env:GITHUB_STEP_SUMMARY
            Remove-Item Env:\GITHUB_STEP_SUMMARY -ErrorAction SilentlyContinue
            try {
                $lines = @(& pwsh -NoProfile -File $oracle -Tag $tag -Published $Baseline.Substring(1) 2>&1 | ForEach-Object { "$_" })
                $code = $LASTEXITCODE
            } finally {
                if ($summary) { $env:GITHUB_STEP_SUMMARY = $summary }
            }
            $lines | ForEach-Object { Write-Host $_ }
            if ($code -eq 0) { throw "NOT REJECTED: $Label" }
            if ($code -ne 1) { throw "WRONG EXIT for ${Label}: expected 1 (rejected), got $code" }
            if (-not ($lines -match [regex]::Escape($Expect))) {
                throw "REJECTED FOR ANOTHER REASON: $Label (expected the output to contain '$Expect')"
            }
            Add-Summary "- Rejected as expected: $Label`n"
        }

        # One more accepted action than the recorded outcome holds: a divergence the replay
        # suites must catch, whichever kind the fixture belongs to.
        function Get-AlteredOutcome {
            param ([Parameter(Mandatory)] [string] $Text)
            $evaluator = [System.Text.RegularExpressions.MatchEvaluator] { param ($m) '"acceptedActions": ' + ([int] $m.Groups[1].Value + 1) }
            $altered = [regex]::new('"acceptedActions": (\d+)').Replace($Text, $evaluator, 1)
            if ($altered -eq $Text) { throw "$target has no acceptedActions to alter." }
            return $altered
        }

        # A local tag just below the candidate, which the Replay stage resolves as its baseline
        # when told it is the only published version -- the oracle's `-Published`, which the
        # workflow's Replay step never passes. Its tree is the candidate's own commit with the
        # given paths replaced or removed, so the only differences from the candidate's corpus
        # are the ones each case makes: built from the real baseline, a case would inherit every
        # change and acknowledgement since that release and could fail for another reason.
        # Built with plumbing in a private index, so neither the working tree nor HEAD moves;
        # deleted by the caller.
        function New-NegativeBaseline {
            param (
                [string] $From = 'HEAD',
                [hashtable] $Replace = @{},
                [string[]] $Remove = @()
            )
            if ($tag.Contains('-')) { throw "The replay negatives need a release candidate tag, not the prerelease $tag." }
            $name = "$tag-replay-negative"
            $scratch = Join-Path ([System.IO.Path]::GetTempPath()) "replay-negative-$([guid]::NewGuid().ToString('N'))"
            [void] (New-Item -ItemType Directory -Path $scratch)
            $identity = @{ GIT_AUTHOR_NAME = 'Replay negative'; GIT_AUTHOR_EMAIL = 'replay-negative@example.invalid'; GIT_COMMITTER_NAME = 'Replay negative'; GIT_COMMITTER_EMAIL = 'replay-negative@example.invalid' }
            $saved = @{}
            try {
                $env:GIT_INDEX_FILE = Join-Path $scratch 'index'
                git -C $repoRoot read-tree $From
                if ($LASTEXITCODE -ne 0) { throw "git read-tree $From failed." }
                foreach ($path in $Replace.Keys) {
                    $file = Join-Path $scratch ([guid]::NewGuid().ToString('N'))
                    [System.IO.File]::WriteAllText($file, $Replace[$path])
                    $blob = "$(git -C $repoRoot hash-object -w --no-filters -- $file)".Trim()
                    if ($LASTEXITCODE -ne 0) { throw "git hash-object failed for $path." }
                    git -C $repoRoot update-index --cacheinfo "100644,$blob,$path"
                    if ($LASTEXITCODE -ne 0) { throw "git update-index failed for $path." }
                }
                foreach ($path in $Remove) {
                    git -C $repoRoot update-index --force-remove -- $path
                    if ($LASTEXITCODE -ne 0) { throw "git update-index --force-remove failed for $path." }
                }
                $tree = "$(git -C $repoRoot write-tree)".Trim()
                if ($LASTEXITCODE -ne 0) { throw 'git write-tree failed.' }
                Remove-Item Env:\GIT_INDEX_FILE
                foreach ($key in $identity.Keys) {
                    $saved[$key] = [Environment]::GetEnvironmentVariable($key)
                    [Environment]::SetEnvironmentVariable($key, $identity[$key])
                }
                $commit = "$(git -C $repoRoot commit-tree $tree -p $From -m "Replay negative baseline for $tag")".Trim()
                if ($LASTEXITCODE -ne 0) { throw 'git commit-tree failed.' }
                git -C $repoRoot tag $name $commit
                if ($LASTEXITCODE -ne 0) { throw "git tag $name failed." }
            } finally {
                Remove-Item Env:\GIT_INDEX_FILE -ErrorAction SilentlyContinue
                foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) }
                Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
            }
            $resolved = (Invoke-Guard @('replay-baseline', '--tag', $tag, '--published', $name.Substring(1), '--root', $repoRoot)).Lines -match "^baseline=$([regex]::Escape($name))$"
            if (-not $resolved) {
                git -C $repoRoot tag -d $name | Out-Null
                throw "The replay negative baseline $name is not the one $tag resolves, so the negative would test the wrong baseline."
            }
            return $name
        }

        $targetBytes = [System.IO.File]::ReadAllBytes($targetPath)
        $acknowledgementBytes = [System.IO.File]::ReadAllBytes($acknowledgementsPath)

        # Each case runs with no acknowledgement in force: the file names the negative baseline
        # and approves nothing, whatever the real file approves against the real baseline.
        function Set-NoAcknowledgement {
            param ([Parameter(Mandatory)] [string] $Baseline)
            [System.IO.File]::WriteAllText($acknowledgementsPath, "{ `"baseline`": `"$Baseline`", `"fixtures`": {} }`n")
        }

        # The baseline's outcome and the candidate's copy agree with each other, so the corpus
        # check passes and only the replay can find the divergence.
        $altered = (Get-AlteredOutcome ([System.IO.File]::ReadAllText($targetPath))) + "`n"
        $negative = New-NegativeBaseline -Replace @{ $target = $altered }
        try {
            [System.IO.File]::WriteAllText($targetPath, $altered)
            Set-NoAcknowledgement $negative
            Assert-ReplayRejected 'a baseline whose recorded outcome the candidate does not replay' 'The replay oracle failed against' $negative
        } finally {
            [System.IO.File]::WriteAllBytes($targetPath, $targetBytes)
            [System.IO.File]::WriteAllBytes($acknowledgementsPath, $acknowledgementBytes)
            git -C $repoRoot tag -d $negative | Out-Null
        }

        $outcomes = @(git -C $repoRoot ls-tree -r --name-only HEAD -- "$corpus/" | Where-Object { $_ -like '*.outcome.json' })
        $negative = New-NegativeBaseline -Remove $outcomes
        try {
            Set-NoAcknowledgement $negative
            Assert-ReplayRejected 'a baseline with no fixture/outcome pair' 'no fixture/outcome pair' $negative
        } finally {
            [System.IO.File]::WriteAllBytes($acknowledgementsPath, $acknowledgementBytes)
            git -C $repoRoot tag -d $negative | Out-Null
        }

        $rewritten = Get-AlteredOutcome ([System.IO.File]::ReadAllText($targetPath))
        $negative = New-NegativeBaseline
        try {
            [System.IO.File]::WriteAllText($targetPath, $rewritten)
            Set-NoAcknowledgement $negative
            Assert-ReplayRejected 'a candidate outcome rewritten without acknowledgement' 'without acknowledgement' $negative
            [System.IO.File]::WriteAllText($acknowledgementsPath, "{ `"baseline`": `"v0.0.0`", `"fixtures`": { `"bureaucracy-full-arc`": `"Replay negative.`" } }`n")
            Assert-ReplayRejected 'the same rewrite acknowledged against another baseline' 'so none of them count' $negative
        } finally {
            [System.IO.File]::WriteAllBytes($targetPath, $targetBytes)
            [System.IO.File]::WriteAllBytes($acknowledgementsPath, $acknowledgementBytes)
            git -C $repoRoot tag -d $negative | Out-Null
        }
    }

    # The only stage that publishes, and the workflow reaches it only when `mode` returned
    # `publish` -- which needs a real `refs/tags/v*` push. It re-verifies the digest first and
    # then publishes that exact archive, so the bytes inspected above are the bytes that ship;
    # `npm publish` with no argument would pack a second, unverified time.
    'Publish' {
        $tarball = Get-Required 'TARBALL'
        [void] (Assert-Guard @('archive', '--archive', $tarball, '--expect', (Get-Required 'DIGEST')))
        Push-Location $enginePath
        try {
            [System.IO.File]::WriteAllText((Join-Path $enginePath '.npmrc'), "//npm.pkg.github.com/:_authToken=$(Get-Required 'NODE_AUTH_TOKEN')`n")
            npm publish $tarball
            if ($LASTEXITCODE -ne 0) { throw "'npm publish' failed with exit code $LASTEXITCODE." }
        } finally {
            Pop-Location
        }
    }

    'Report' {
        Add-Summary @"

## Candidate

- Mode: ``$(Get-EnvironmentValue 'MODE')``
- Tag: ``$(Get-EnvironmentValue 'TAG')``
- Commit: ``$(Get-EnvironmentValue 'GITHUB_SHA')``
- Archive: ``$(Get-EnvironmentValue 'TARBALL')``
- Archive sha256: ``$(Get-EnvironmentValue 'DIGEST')``

"@
    }
}
