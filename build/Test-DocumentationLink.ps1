<#
.SYNOPSIS
Tests that the documentation gate keeps relative link targets inside the repository (S198).

.DESCRIPTION
build/Test-Documentation.ps1 runs its main body when invoked, so this script lifts the link
check's functions out of it by syntax tree, as build/Test-SpanParser.ps1 does, and calls them
against a temporary fixture. The fixture's root has a sibling file just outside it and a
sibling folder whose name starts with the root's, so the cases need a target that exists on
disk but outside the root. Exit code 1 on any failed case. Plain PowerShell: the repository
has no test framework for it.
#>
[CmdletBinding()]
param ()

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

$gate = Join-Path $PSScriptRoot 'Test-Documentation.ps1'
$ast = [Management.Automation.Language.Parser]::ParseFile($gate, [ref] $null, [ref] $null)
$wanted = 'Get-RelativeDocumentationPath', 'Get-MaskedDocumentationLine', 'ConvertTo-HeadingSlug',
    'Get-DocumentationAnchor', 'Get-CachedDocumentationLines', 'Test-CachedDocumentationPath',
    'Test-DocumentationPathInsideRoot', 'Get-CachedDocumentationAnchor', 'New-DocumentationFinding',
    'Read-MarkdownInlineLink', 'Test-DocumentationLink'
foreach ($name in $wanted) {
    $function = $ast.Find({ param ($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $name }, $true)
    if ($null -eq $function) {
        throw "build/Test-Documentation.ps1 no longer defines $name."
    }
    . ([scriptblock]::Create($function.Extent.Text))
}
$documentationLineCache = @{}

$base = Join-Path ([IO.Path]::GetTempPath()) ("doc-link-" + [guid]::NewGuid().ToString('N'))
$root = Join-Path $base 'repo'
$null = New-Item -ItemType Directory -Path (Join-Path $root 'docs') -Force
$null = New-Item -ItemType Directory -Path (Join-Path $base 'repo-other') -Force
Set-Content -LiteralPath (Join-Path $base 'outside.md') -Value '# Outside'
Set-Content -LiteralPath (Join-Path $base 'repo-other' 'x.md') -Value '# Sibling'
Set-Content -LiteralPath (Join-Path $root 'inside.md') -Value '# Inside'

$passed = 0
$failed = 0

function Test-Case {
    param (
        [string] $Name,
        [string] $Link,
        [string] $Expect
    )

    $page = Join-Path $root 'docs' 'page.md'
    Set-Content -LiteralPath $page -Value "See [it]($Link)."
    $findings = @(Test-DocumentationLink `
            -File (Get-Item -LiteralPath $page) `
            -MaskedLine @([IO.File]::ReadAllLines($page)) `
            -Root $root `
            -Cache @{} `
            -PathCache @{})

    $messages = ($findings | ForEach-Object { "$($_.Rule): $($_.Message)" }) -join '; '
    $ok = if ($Expect) {
        $findings.Count -eq 1 -and $findings[0].Rule -eq 'MarkdownLink' -and $findings[0].Message -match $Expect
    }
    else {
        $findings.Count -eq 0
    }

    if ($ok) { $script:passed++; Write-Host "  ok   $Name" }
    else { $script:failed++; Write-Host "  FAIL $Name -- got: $(if ($messages) { $messages } else { 'no finding' })" }
}

try {
    Write-Host 'Negative cases'
    Test-Case 'an existing target above the root is refused' '../../outside.md' 'resolves outside the repository root'
    Test-Case 'a missing target above the root is refused as outside' '../../nowhere.md' 'resolves outside the repository root'
    Test-Case 'a sibling folder sharing the root''s name prefix is outside' '../../repo-other/x.md' 'resolves outside the repository root'
    Test-Case 'a percent-encoded climb is caught after decoding' '..%2F..%2Foutside.md' 'resolves outside the repository root'
    Test-Case 'a missing target inside the root keeps its own error' '../nope.md' 'does not exist'

    Write-Host 'Positive cases'
    Test-Case 'an ordinary in-repository link passes' '../inside.md' ''
    Test-Case 'a link that leaves and re-enters the root passes' '../../repo/inside.md' ''
    Test-Case 'a same-folder link with an anchor passes' 'page.md#' ''
}
finally {
    Remove-Item -LiteralPath $base -Recurse -Force
}

Write-Host "Documentation link confinement: $passed passed, $failed failed ($($wanted.Count) functions lifted)."
if ($failed -gt 0) {
    exit 1
}
