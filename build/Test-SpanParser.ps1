<#
.SYNOPSIS
Tests the fact and example span parser of build/ConvertTo-HumanDocumentation.ps1.

.DESCRIPTION
The generator runs its main body when invoked, so this script lifts the parser's functions out
of it by syntax tree and calls them directly against in-memory Markdown. A positive case
asserts the parser accepts a well-formed file and rewrites a stale span; a negative case
asserts it throws, naming file and line, for malformed spans. Exit code 1 on any failed case.
Plain PowerShell: the repository has no test framework for it.
#>
[CmdletBinding()]
param ()

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$generator = Join-Path $PSScriptRoot 'ConvertTo-HumanDocumentation.ps1'

$ast = [Management.Automation.Language.Parser]::ParseFile($generator, [ref] $null, [ref] $null)
$wanted = 'ConvertTo-Lf', 'Get-FenceState', 'Get-FenceMask', 'Assert-BalancedFences', 'Get-ExampleBlock', 'Get-ExampleContentFault', 'Update-FactSpans', 'Update-ExampleSpans'
foreach ($name in $wanted) {
    $function = $ast.Find({ param ($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $name }, $true)
    if ($null -eq $function) {
        throw "build/ConvertTo-HumanDocumentation.ps1 no longer defines $name."
    }
    . ([scriptblock]::Create($function.Extent.Text))
}
$script:ExampleLanguage = @{ '.ts' = 'ts'; '.js' = 'js'; '.mjs' = 'js' }

$facts = [ordered]@{ 'package-version' = '1.2.3' }
$reference = 'first-campaign/main.ts#check'
$region = (Get-ExampleBlock -Reference $reference).Lines
$span = @("<!-- example:$reference -->") + $region + '<!-- /example -->'
$other = 'first-campaign/main.ts#record'
$otherSpan = @("<!-- example:$other -->") + (Get-ExampleBlock -Reference $other).Lines + '<!-- /example -->'

$passed = 0
$failed = 0
function Join-Md { param ([string[]] $Lines) return ($Lines -join "`n") + "`n" }

function Test-Case {
    param (
        [string] $Name,
        [scriptblock] $Run,
        [string] $Throws,
        [scriptblock] $Assert
    )

    $thrown = $null
    $result = $null
    try { $result = & $Run } catch { $thrown = $_.Exception.Message }

    $ok = $true
    $why = ''
    if ($Throws) {
        if ($null -eq $thrown) { $ok = $false; $why = 'did not throw' }
        elseif ($thrown -notmatch 'test\.md:\d+:') { $ok = $false; $why = "threw without file and line: $thrown" }
        elseif ($thrown -notmatch $Throws) { $ok = $false; $why = "threw the wrong error: $thrown" }
    }
    elseif ($null -ne $thrown) { $ok = $false; $why = "threw: $thrown" }
    elseif ($Assert -and -not (& $Assert $result)) { $ok = $false; $why = 'assertion failed' }

    if ($ok) { $script:passed++; Write-Host "  ok   $Name" }
    else { $script:failed++; Write-Host "  FAIL $Name -- $why" }
}

function Invoke-Example {
    param ([string] $Text, [switch] $ReportStale)
    $f = [Collections.Generic.List[string]]::new()
    $out = Update-ExampleSpans -Text $Text -RelativePath 'test.md' -Failures $f -ReportStale:$ReportStale
    [pscustomobject]@{ Text = $out; Failures = $f }
}

function Invoke-Fact {
    param ([string] $Text, [switch] $ReportStale)
    $f = [Collections.Generic.List[string]]::new()
    $out = Update-FactSpans -Text $Text -RelativePath 'test.md' -Facts $facts -Failures $f -ReportStale:$ReportStale
    [pscustomobject]@{ Text = $out; Failures = $f }
}

Write-Host 'Positive cases'
$good = Join-Md (@('# Title', '', 'Prose before.', '') + $span + @('', 'Prose between.', '') + $otherSpan + @('', 'Prose after.'))
Test-Case 'a well-formed file is returned unchanged' { Invoke-Example $good } -Assert { param ($r) $r.Text -ceq $good -and $r.Failures.Count -eq 0 }
Test-Case 'a well-formed file passes -Check' { Invoke-Example $good -ReportStale } -Assert { param ($r) $r.Failures.Count -eq 0 }
$stale = Join-Md (@('Before.') + @("<!-- example:$reference -->", '```ts', 'stale();', '```', '<!-- /example -->') + @('After.'))
Test-Case 'a stale example span is rewritten to its region, prose kept' { Invoke-Example $stale } -Assert { param ($r) $r.Text.Contains('Before.') -and $r.Text.Contains('After.') -and -not $r.Text.Contains('stale();') -and $r.Text.Contains($region[1]) }
Test-Case 'a stale example span is reported by -Check' { Invoke-Example $stale -ReportStale } -Assert { param ($r) $r.Failures.Count -eq 1 -and $r.Failures[0] -match '^test\.md:2: Stale example span' }
$documented = Join-Md @('Syntax:', '', '```md', '<!-- example:nowhere#nothing -->', '<!-- /example -->', '```', '', 'Inline `<!-- example:x#y -->` too.')
Test-Case 'example markers inside fenced and inline code are documentation' { Invoke-Example $documented } -Assert { param ($r) $r.Text -ceq $documented }
$factGood = Join-Md @('Version <!-- fact:package-version -->1.2.3<!-- /fact --> here.')
Test-Case 'a correct fact span is returned unchanged' { Invoke-Fact $factGood -ReportStale } -Assert { param ($r) $r.Text -ceq $factGood -and $r.Failures.Count -eq 0 }
Test-Case 'a stale fact span is rewritten' { Invoke-Fact (Join-Md @('V <!-- fact:package-version -->0.0.0<!-- /fact -->')) } -Assert { param ($r) $r.Text.Contains('1.2.3') }
Test-Case 'a file with no markers and an unclosed fence is left alone' { Invoke-Example (Join-Md @('```ts', 'code')) } -Assert { param ($r) $r.Text.Contains('code') }

Write-Host 'Negative cases'
$noClose = @($span[0]) + $region[0..($region.Count - 2)] + $span[-1]
$twoNoClose = Join-Md (@('Prose A.', '') + $noClose + @('', 'Prose between that must survive.', '') + $otherSpan + @('', 'Prose after.'))
Test-Case 'a deleted closing fence throws (the reported deletion case)' { Invoke-Example $twoNoClose } -Throws 'more than one fenced block'
Test-Case 'the same file also throws under -Check' { Invoke-Example $twoNoClose -ReportStale } -Throws 'more than one fenced block'
Test-Case 'the error names the span start line' { Invoke-Example $twoNoClose } -Throws 'test.md:3: Example span'
$hidden = Join-Md (@('```ts', 'code never closed', '') + $otherSpan)
Test-Case 'a start marker after an unclosed fence throws instead of being skipped' { Invoke-Example $hidden -ReportStale } -Throws 'out of place'
Test-Case 'an unclosed fence throws for fact spans too' { Invoke-Fact (Join-Md @('```ts', 'x', 'V <!-- fact:package-version -->1.2.3<!-- /fact -->')) } -Throws 'never closes'
$docFence = Join-Md (@('Prose A.', '') + $noClose + @('', 'Prose that must survive.', '', '```ts', 'documented();', '```'))
Test-Case 'a deleted closing fence re-balanced by a later documented fence throws' { Invoke-Example $docFence } -Throws 'test.md:3: Example span .* has no'
Test-Case 'a span naming a missing region throws' { Invoke-Example (Join-Md @('<!-- example:first-campaign/main.ts#nope -->', '```ts', '```', '<!-- /example -->')) -ReportStale } -Throws "missing region: 'nope'"
Test-Case 'a span naming a missing file throws' { Invoke-Example (Join-Md @('<!-- example:first-campaign/gone.ts#x -->', '```ts', '```', '<!-- /example -->')) } -Throws 'missing file'
Test-Case 'a span that is not PATH#REGION throws' { Invoke-Example (Join-Md @('<!-- example:justpath -->', '<!-- /example -->')) } -Throws "not 'PATH#REGION'"
Test-Case 'a start marker with no end marker throws' { Invoke-Example (Join-Md @($span[0], '```ts', 'x', '```', 'Prose.')) } -Throws 'no ''<!-- /example -->'''
Test-Case 'a second start before the first end throws (duplicate start)' { Invoke-Example (Join-Md @($span[0], '```ts', 'x', '```', $span[0], '```ts', 'y', '```', $span[-1])) } -Throws 'no ''<!-- /example -->'''
Test-Case 'an end marker with no start throws' { Invoke-Example (Join-Md @('Prose.', '<!-- /example -->')) } -Throws 'out of place'
Test-Case 'a start marker sharing a line with prose throws' { Invoke-Example (Join-Md @("Text <!-- example:$reference -->", '<!-- /example -->')) } -Throws 'out of place'
Test-Case 'an unknown fact span name throws' { Invoke-Fact (Join-Md @('V <!-- fact:nonesuch -->x<!-- /fact -->')) } -Throws "Unknown fact span 'nonesuch'"
Test-Case 'a fact marker with no partner throws' { Invoke-Fact (Join-Md @('V <!-- fact:package-version -->1.2.3')) } -Throws 'no partner'

Write-Host "Span parser: $passed passed, $failed failed ($($wanted.Count) functions lifted)."
if ($failed -gt 0) {
    exit 1
}
