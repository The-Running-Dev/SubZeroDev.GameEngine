<#
.SYNOPSIS
Generates the human-facing engine documentation from the canonical agent-kit design files.

.DESCRIPTION
The canonical documents under design/ contain marked human-document blocks. This script
extracts those blocks into docs/docs/engine/, adds a generated-file notice after front matter
and any leading H1 (so Docusaurus still takes the page title from that heading),
and stamps or verifies the generated developer guide against a digest of the canonical files
that /agentkit:docs reads.

Before that it rewrites the fact and example spans in every authored Markdown file the
documentation gate scans. Design: design/10-design.md, "Spans: facts and examples".

A block whose start marker carries partition="h2" is written as a topic set instead of one
page: an index page that keeps the preamble and every original heading anchor, one topic page
per `##` section, and a topic that is over the 64 KB page budget is split again at its next
heading level. The topic list is also written to docs/docs/engine/topics.md and
docs/sidebar.topics.json. Design: design/10-design.md, "Partitioned blocks".

.PARAMETER Check
Compare generated output and the guide digest without writing files.

.PARAMETER StampGuide
Update the design digest embedded in docs/docs/guide.md after /agentkit:docs regenerates it.
#>
[CmdletBinding()]
param (
    [Parameter()]
    [switch] $Check,

    [Parameter()]
    [switch] $StampGuide
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$designRoot = Join-Path $repositoryRoot 'design'
$humanRoot = Join-Path $repositoryRoot 'docs' 'docs'
$guidePath = Join-Path $humanRoot 'guide.md'
$sidebarTopicsPath = Join-Path $repositoryRoot 'docs' 'sidebar.topics.json'
$utf8NoBom = [Text.UTF8Encoding]::new($false)

# The page budget of design/10-design.md, "The budgets": 64 KB, 1024-based, measured on the
# bytes written.
$pageBudgetBytes = 64 * 1024

$canonicalFiles = @(
    '00-brief.md'
    '10-design.md'
    '20-contract.md'
    '30-slices.md'
    '90-decisions.md'
)

$guideInputFiles = @(
    '00-brief.md'
    '10-design.md'
    '20-contract.md'
)

function ConvertTo-Lf {
    param ([Parameter(Mandatory)][string] $Text)
    return $Text.Replace("`r`n", "`n").Replace("`r", "`n")
}

function Add-GeneratedNotice {
    param (
        [Parameter(Mandatory)][string] $Content,
        [Parameter(Mandatory)][string] $SourceName
    )

    $notice = "<!-- Generated from design/$SourceName by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->"
    $normalized = ConvertTo-Lf -Text $Content

    if ($normalized.StartsWith("---`n", [StringComparison]::Ordinal)) {
        $frontMatterEnd = $normalized.IndexOf("`n---`n", 3, [StringComparison]::Ordinal)
        if ($frontMatterEnd -lt 0) {
            throw "Unclosed front matter in a block from design/$SourceName."
        }

        $insertAt = $frontMatterEnd + 5

        # Docusaurus takes the page title from a leading H1 only when nothing precedes it,
        # so the notice goes after that heading rather than between it and the front matter.
        $heading = [regex]::Match($normalized.Substring($insertAt), '\A\n*# [^\n]*\n')
        if ($heading.Success) {
            $insertAt += $heading.Length
        }

        return $normalized.Substring(0, $insertAt) + "`n$notice`n" + $normalized.Substring($insertAt)
    }

    return "$notice`n`n$normalized"
}

# The capability map and the audience pages are generated from .config/Capabilities.psd1, not
# from a design/ block, so their notice names that file. Both open with front matter, so the
# first-line obsolete scan cannot find them; the audience directory is pruned by directory.
$capabilityNotice = '<!-- Generated from .config/Capabilities.psd1 by build/ConvertTo-HumanDocumentation.ps1. Do not edit directly. -->'
$repositoryUrl = 'https://github.com/The-Running-Dev/SubZeroDev.GameEngine'

function Get-CapabilityOutput {
    param ([Parameter(Mandatory)][string] $Root)

    $data = Import-PowerShellDataFile -LiteralPath (Join-Path $Root '.config/Capabilities.psd1')
    $areas = [ordered]@{
        'core'        = 'Core'
        'story-graph' = 'Story graph'
        'simulation'  = 'Simulation'
        'world-graph' = 'World graph'
        'authoring'   = 'Authoring'
        'hosting'     = 'Hosting'
        'tooling'     = 'Tooling'
    }
    $statusLabels = @{
        planned     = 'Planned'
        implemented = 'Implemented'
        consumer    = 'Exercised by a consumer'
        playtested  = 'Externally playtested'
    }
    $recordCache = @{}

    $sourceLink = {
        param ([string] $Path, [string] $Text)
        $url = "$repositoryUrl/blob/main/$Path"
        if (-not $Text) { $Text = $Path }
        return "[``$Text``]($url)"
    }
    $anchorLink = {
        param ([string] $Target)
        $parts = $Target -split '#', 2
        $label = $parts[0] -replace '^design/', ''
        if ($parts.Count -gt 1) {
            if ($parts[1] -match '^(?<slice>s\d+)--') {
                $label = $Matches['slice'].ToUpperInvariant()
            }
            else {
                $label = "$label#$($parts[1])"
            }
        }
        return "[$label]($repositoryUrl/blob/main/$Target)"
    }

    $rows = [Collections.Generic.List[object]]::new()
    foreach ($row in @($data.Capabilities)) {
        $implemented = @($row.Implemented)
        $consumer = @($row.Consumer)
        $playtested = @($row.Playtested)
        $status = if ($playtested.Count -gt 0) { 'playtested' }
        elseif ($consumer.Count -gt 0) { 'consumer' }
        elseif ($implemented.Count -gt 0) { 'implemented' }
        else { 'planned' }

        $implementedCell = if ($implemented.Count -gt 0) {
            (@($implemented | ForEach-Object { & $sourceLink $_.Path }) -join ', ')
        }
        else { 'none' }

        $consumerCell = if ($consumer.Count -gt 0) {
            $lines = foreach ($citation in $consumer) {
                $resultsPath = Join-Path $Root $citation.Results
                if (-not $recordCache.ContainsKey($resultsPath)) {
                    if (-not (Test-Path -LiteralPath $resultsPath -PathType Leaf)) {
                        throw "Capability '$($row.Id)' cites results file '$($citation.Results)', which does not exist."
                    }
                    $recordCache[$resultsPath] = [IO.File]::ReadAllText($resultsPath) | ConvertFrom-Json
                }
                $record = $recordCache[$resultsPath]
                $entry = @($record.entries | Where-Object { $_.id -ceq $citation.Entry }) | Select-Object -First 1
                if (-not $entry) {
                    throw "Capability '$($row.Id)' cites entry '$($citation.Entry)', which is not in '$($citation.Results)'."
                }
                $shortCommit = $entry.commit.Substring(0, [Math]::Min(8, $entry.commit.Length))
                "``$($entry.id)`` in [v$($record.version)]($repositoryUrl/blob/main/$($citation.Results)), [$($entry.repository)@$shortCommit](https://github.com/$($entry.repository)/commit/$($entry.commit))"
            }
            ($lines -join '; ')
        }
        else { 'none' }

        $playtestedCell = if ($playtested.Count -gt 0) {
            (@($playtested | ForEach-Object { & $sourceLink $_.Record }) -join ', ')
        }
        else { 'none' }

        $plannedCell = if ($row.Planned) { & $anchorLink $row.Planned } else { 'none' }

        $rows.Add([pscustomobject]@{
            Id = $row.Id
            Title = $row.Title
            Area = $row.Area
            Audience = @($row.Audience)
            Status = $status
            StatusLabel = $statusLabels[$status]
            ContractCell = (& $anchorLink $row.Contract)
            PlannedCell = $plannedCell
            ImplementedCell = $implementedCell
            ConsumerCell = $consumerCell
            PlaytestedCell = $playtestedCell
        })
    }

    $pages = [Collections.Generic.List[object]]::new()

    # The map.
    $map = [Text.StringBuilder]::new()
    [void] $map.Append("---`nsidebar_label: Capability Map`n---`n`n# Capability Map`n`n$capabilityNotice`n`n")
    [void] $map.Append("What the engine does, and the strongest evidence each capability has. ")
    [void] $map.Append("A row's status is derived from its citations and never written: *planned*, then *implemented*, ")
    [void] $map.Append("then *exercised by a consumer*, then *externally playtested*; the highest rung with a citation wins. ")
    [void] $map.Append("The documentation gate checks every citation against the tree.`n`n")
    [void] $map.Append("A consumer citation names a specific results file, so a release that did not rerun a consumer leaves its row citing the older version, in plain sight.`n")
    foreach ($area in $areas.Keys) {
        $areaRows = @($rows | Where-Object { $_.Area -ceq $area })
        if ($areaRows.Count -eq 0) { continue }
        [void] $map.Append("`n## $($areas[$area])`n`n")
        # One heading per capability, with an explicit id: Docusaurus's anchor check resolves a
        # heading id, and does not resolve a bare <a id> inside a table cell.
        foreach ($r in $areaRows) {
            [void] $map.Append("### $($r.Title) {#$($r.Id)}`n`n")
            [void] $map.Append("**$($r.StatusLabel)**`n`n")
            [void] $map.Append("- Contract: $($r.ContractCell)`n- Planned: $($r.PlannedCell)`n- Implemented: $($r.ImplementedCell)`n- Consumer: $($r.ConsumerCell)`n- Playtested: $($r.PlaytestedCell)`n`n")
        }
    }
    $pages.Add([pscustomobject]@{ RelativePath = 'capabilities.md'; Content = ($map.ToString().TrimEnd() + "`n") })

    # One page per audience.
    foreach ($key in @('player', 'author', 'implementer', 'history')) {
        $audience = $data.Audiences[$key]
        $page = [Text.StringBuilder]::new()
        [void] $page.Append("---`nsidebar_label: $($audience.Title)`n---`n`n# $($audience.Title)`n`n$capabilityNotice`n`n$($audience.Summary)`n`n")
        [void] $page.Append("## Start here`n`n")
        $number = 1
        foreach ($start in @($audience.Start)) {
            [void] $page.Append("$number. [$($start.Text)]($($start.Link))`n")
            $number++
        }

        if ($key -eq 'history') {
            [void] $page.Append("`n## The record`n`n")
            [void] $page.Append("| Where | What it holds |`n|---|---|`n")
            [void] $page.Append("| [Decision log]($repositoryUrl/blob/main/design/90-decisions.md) | Every decision, deferral and judgement call, with the reason and what reversing it costs. |`n")
            [void] $page.Append("| [Landed ledger](/docs/engine/todo#landed) | One row per retired unit of work, with its pull requests. |`n")
            [void] $page.Append("| [Changelog](/docs/engine/changelog) | What changed in each release. |`n")
            [void] $page.Append("| [Plans]($repositoryUrl/tree/main/plans) | How individual slices were executed, as handoff material. |`n")
        }
        else {
            $audienceRows = @($rows | Where-Object { $_.Audience -ccontains $key })
            [void] $page.Append("`n## Capabilities`n`n")
            [void] $page.Append("| Status | Capability | Area | Contract |`n|---|---|---|---|`n")
            foreach ($r in $audienceRows) {
                $title = $r.Title.Replace('|', '\|')
                [void] $page.Append("| **$($r.StatusLabel)** | [$title](/docs/capabilities#$($r.Id)) | $($areas[$r.Area]) | $($r.ContractCell) |`n")
            }
        }
        $pages.Add([pscustomobject]@{ RelativePath = "start/$key.md"; Content = $page.ToString() })
    }

    return $pages
}

function Get-HumanBlocks {
    param (
        [Parameter(Mandatory)][string] $SourcePath,
        [Parameter(Mandatory)][string] $SourceName
    )

    $lines = (ConvertTo-Lf -Text (Get-SourceText -Path $SourcePath)).Split("`n")
    $startPattern = '^<!-- human-doc:start path="(?<path>[^"]+)"(?: partition="(?<partition>[^"]*)")? -->$'
    $endMarker = '<!-- human-doc:end -->'
    $blocks = [Collections.Generic.List[object]]::new()

    # A block opens at a start marker that begins a line and closes at the next end marker
    # line. Blocks do not nest, so a start marker inside one -- the fenced example in
    # design/10-design.md -- is content, never a second block.
    $open = -1
    $openMatch = $null
    for ($index = 0; $index -lt $lines.Count; $index++) {
        if ($open -lt 0) {
            $match = [regex]::Match($lines[$index], $startPattern)
            if ($match.Success) {
                $open = $index
                $openMatch = $match
            }
            continue
        }

        if ($lines[$index] -ne $endMarker) {
            continue
        }

        $relativePath = $openMatch.Groups['path'].Value
        if ($relativePath.StartsWith('/') -or $relativePath.Contains('..')) {
            throw "Unsafe generated path '$relativePath' in design/$SourceName."
        }

        $partition = ''
        if ($openMatch.Groups['partition'].Success) {
            $partition = $openMatch.Groups['partition'].Value
            if ($partition -cne 'h2') {
                throw "Unsupported partition '$partition' for '$relativePath' in design/$SourceName (only partition=`"h2`" is defined)."
            }
        }

        $raw = if ($index - $open -gt 1) { $lines[($open + 1)..($index - 1)] -join "`n" } else { '' }
        $blocks.Add([pscustomobject]@{
            SourceName = $SourceName
            RelativePath = $relativePath
            Partition = $partition
            # 1-based line in the canonical file of the block's first content line.
            FirstLine = $open + 2
            RawContent = $raw
            # The whole block, unpartitioned: the compatibility pointers are built from it.
            Content = Add-GeneratedNotice -Content $raw -SourceName $SourceName
        })
        $open = -1
    }

    if ($open -ge 0) {
        throw "Unterminated human-document block '$($openMatch.Groups['path'].Value)' in design/$SourceName."
    }

    if ($blocks.Count -eq 0) {
        throw "No human-document blocks found in design/$SourceName."
    }

    return $blocks.ToArray()
}

function Get-DesignDigest {
    $builder = [Text.StringBuilder]::new()
    foreach ($name in $guideInputFiles) {
        $path = Join-Path $designRoot $name
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
            throw "Canonical design file is missing: $path"
        }
        [void] $builder.Append($name).Append("`n")
        [void] $builder.Append((ConvertTo-Lf -Text (Get-SourceText -Path $path))).Append("`n")
    }

    $bytes = $utf8NoBom.GetBytes($builder.ToString())
    $hash = [Security.Cryptography.SHA256]::HashData($bytes)
    return [Convert]::ToHexString($hash).ToLowerInvariant()
}

function Get-CompatibilityPointer {
    param (
        [Parameter(Mandatory)] $Document
    )

    $source = ConvertTo-Lf -Text $Document.Content
    $headings = [regex]::Matches(
        $source,
        '^#{1,6}\s+.+$',
        [Text.RegularExpressions.RegexOptions]::Multiline
    )
    $builder = [Text.StringBuilder]::new()
    [void] $builder.Append("<!-- Generated compatibility pointer. Do not edit directly. -->`n`n")
    [void] $builder.Append(
        "> Canonical content is in [$($Document.SourceName)]($($Document.SourceName)). " +
        "This file preserves pre-migration relative links and section anchors only.`n`n"
    )

    foreach ($heading in $headings) {
        [void] $builder.Append($heading.Value).Append("`n`n")
    }

    # Some legacy ledgers retain their newer work units as checkbox bullets.
    # Preserve their stable W-number anchors in the compatibility pointer too,
    # without making the pointer a second copy of the canonical prose.
    $headingWorkUnits = [System.Collections.Generic.HashSet[string]]::new(
        [System.StringComparer]::OrdinalIgnoreCase
    )
    foreach ($heading in $headings) {
        $match = [regex]::Match($heading.Value, '\b(W\d+[a-z]?)\b')
        if ($match.Success) {
            $null = $headingWorkUnits.Add($match.Groups[1].Value)
        }
    }

    $taskBullets = [regex]::Matches(
        $source,
        '^\s*-\s+\[([ xX~])\]\s+\*\*(W\d+[a-z]?)(?:\s+proposed)?\s+—\s+(.+?)(?:\*\*)?\s*$',
        [Text.RegularExpressions.RegexOptions]::Multiline
    )
    foreach ($task in $taskBullets) {
        $workUnit = $task.Groups[2].Value
        if ($headingWorkUnits.Contains($workUnit)) {
            continue
        }

        $status = $task.Groups[1].Value.ToLowerInvariant()
        $title = ($task.Groups[3].Value -replace '\*\*', '').Trim()
        $anchor = $workUnit.ToLowerInvariant()
        [void] $builder.Append("### [$status] $workUnit — $title {#$anchor}`n`n")
    }

    return $builder.ToString().TrimEnd("`n") + "`n"
}

# --- Partitioned blocks -------------------------------------------------------------------

function Get-FenceState {
    # The fence mask (see Get-FenceMask) and the zero-based line of a fence that is opened and
    # never closed, or -1 when every fence closes.
    param ([Parameter(Mandatory)][AllowEmptyString()][string[]] $Lines)

    $mask = [bool[]]::new($Lines.Count)
    $fence = $null
    $openedAt = -1
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        $line = $Lines[$i]
        $match = [regex]::Match($line, '^\s{0,3}(?<f>`{3,}|~{3,})')
        if ($null -ne $fence) {
            $mask[$i] = $true
            if ($match.Success -and
                $match.Groups['f'].Value[0] -eq $fence[0] -and
                $match.Groups['f'].Value.Length -ge $fence.Length -and
                $line.Trim().Length -eq $match.Groups['f'].Value.Length) {
                $fence = $null
                $openedAt = -1
            }
            continue
        }

        if ($match.Success) {
            $fence = $match.Groups['f'].Value
            $openedAt = $i
            $mask[$i] = $true
        }
    }

    return [pscustomobject]@{ Mask = $mask; UnclosedAt = $openedAt }
}

function Get-FenceMask {
    # True for every line inside a fenced code block, and for the fence lines themselves.
    param ([Parameter(Mandatory)][AllowEmptyString()][string[]] $Lines)

    return (Get-FenceState -Lines $Lines).Mask
}

function Assert-BalancedFences {
    # A span marker is read only outside fenced code, so an unclosed fence changes which
    # markers are real: it can hide a start marker, or pair one span's end with the next
    # span's. Neither can be told from a correct file by what the parser sees afterwards, so a
    # file that holds span markers must close every fence it opens. Returns the fence mask.
    param (
        [Parameter(Mandatory)][AllowEmptyString()][string[]] $Lines,
        [Parameter(Mandatory)][string] $RelativePath
    )

    $state = Get-FenceState -Lines $Lines
    if ($state.UnclosedAt -ge 0) {
        throw "${RelativePath}:$($state.UnclosedAt + 1): A code fence opens here and never closes, in a file that holds span markers. Nothing was written. Close the fence: an unclosed fence changes which span markers are real."
    }

    return $state.Mask
}

function New-HeadingSlugger {
    return @{ Occurrences = [hashtable]::new([StringComparer]::Ordinal) }
}

function Get-HeadingSlug {
    # github-slugger, which is what Docusaurus uses: lower-case, drop everything that is not a
    # letter, digit, underscore, hyphen or space, then spaces become hyphens. A repeat takes -1, -2.
    param (
        [Parameter(Mandatory)][string] $Text,
        [Parameter(Mandatory)] $Slugger
    )

    $clean = $Text -replace '[`*]', ''
    $slug = [regex]::Replace($clean.ToLowerInvariant(), '[^\p{L}\p{N}_\- ]', '').Replace(' ', '-')
    $occurrences = $Slugger.Occurrences
    $result = $slug
    while ($occurrences.ContainsKey($result)) {
        $occurrences[$slug] = [int] $occurrences[$slug] + 1
        $result = "$slug-$($occurrences[$slug])"
    }
    $occurrences[$result] = 0
    return $result
}

function Get-BlockHeadings {
    param ([Parameter(Mandatory)][AllowEmptyString()][string[]] $Lines)

    $mask = Get-FenceMask -Lines $Lines
    $headings = [Collections.Generic.List[object]]::new()
    for ($i = 0; $i -lt $Lines.Count; $i++) {
        if ($mask[$i]) {
            continue
        }

        $match = [regex]::Match($Lines[$i], '^(?<h>#{1,6})[ \t]+(?<t>\S.*?)[ \t]*$')
        if ($match.Success) {
            $headings.Add([pscustomobject]@{
                Index = $i
                Level = $match.Groups['h'].Value.Length
                Text = $match.Groups['t'].Value
                OriginalAnchor = ''
                PageAnchor = ''
                Page = $null
            })
        }
    }

    return $headings.ToArray()
}

function Split-HeadingNumber {
    param ([Parameter(Mandatory)][string] $Text)

    $match = [regex]::Match($Text, '^(?<num>\d+(?:\.\d+)*)\.?\s+(?<title>\S.*)$')
    if ($match.Success) {
        return @{ Number = $match.Groups['num'].Value; Title = $match.Groups['title'].Value }
    }

    return @{ Number = ''; Title = $Text }
}

function Get-TopicSlug {
    param ([Parameter(Mandatory)][string] $Text)

    $lower = ($Text -replace '[`*]', '').ToLowerInvariant()
    return [regex]::Replace($lower, '[^a-z0-9]+', '-').Trim('-')
}

function Get-PlainHeadingText {
    param ([Parameter(Mandatory)][string] $Text)
    return ($Text -replace '[`*]', '')
}

function Get-TopicPageText {
    param (
        [Parameter(Mandatory)] $Context,
        [Parameter(Mandatory)] $Node,
        [Parameter(Mandatory)][int] $End
    )

    $title = (Get-PlainHeadingText -Text $Node.Heading.Text).Replace("'", "''")
    # hide_title: the page's own heading is its first line, at its original level, so
    # Docusaurus must not add a synthetic H1 above it.
    $frontMatter = "---`ntitle: '$title'`nsidebar_label: '$title'`nhide_title: true`n---`n"
    $body = $Context.Lines[$Node.Start..$End] -join "`n"
    return Add-GeneratedNotice -Content "$frontMatter`n$body" -SourceName $Context.Block.SourceName
}

function New-TopicNode {
    param (
        [Parameter(Mandatory)] $Context,
        [Parameter(Mandatory)] $Heading,
        [Parameter(Mandatory)][int] $Start,
        [Parameter(Mandatory)][int] $End,
        [Parameter(Mandatory)][string] $Directory,
        [Parameter(Mandatory)][int] $Ordinal
    )

    $parts = Split-HeadingNumber -Text $Heading.Text
    $slug = Get-TopicSlug -Text $parts.Title
    $hashes = '#' * $Heading.Level
    if ([string]::IsNullOrEmpty($slug)) {
        throw "Partitioned page $($Context.Block.RelativePath): heading '$hashes $($Heading.Text)' has no characters a file name can use."
    }

    $number = if ($parts.Number) { [int] ($parts.Number -split '\.')[-1] } else { $Ordinal }
    $node = [pscustomobject]@{
        Heading = $Heading
        Start = $Start
        End = $End
        LeadEnd = $End
        Level = $Heading.Level
        Number = $parts.Number
        Title = $parts.Title
        Slug = $slug
        Directory = $Directory
        FileName = ('{0:D2}-{1}.md' -f $number, $slug)
        Path = ''
        Id = "$Directory/$slug"
        Children = [Collections.Generic.List[object]]::new()
        Text = ''
    }
    $node.Path = "$Directory/$($node.FileName)"

    $size = $utf8NoBom.GetByteCount((Get-TopicPageText -Context $Context -Node $node -End $End))
    if ($size -le $pageBudgetBytes) {
        return $node
    }

    $deeper = @($Context.Headings | Where-Object {
        $_.Level -eq ($Heading.Level + 1) -and $_.Index -gt $Start -and $_.Index -le $End
    })
    if ($deeper.Count -eq 0) {
        throw ("Partitioned page $($Context.Block.RelativePath): topic '$hashes $($Heading.Text)' is $size bytes, " +
            "over the $pageBudgetBytes-byte page budget, and has no level-$($Heading.Level + 1) heading to split at.")
    }

    $node.LeadEnd = $deeper[0].Index - 1
    $leadSize = $utf8NoBom.GetByteCount((Get-TopicPageText -Context $Context -Node $node -End $node.LeadEnd))
    if ($leadSize -gt $pageBudgetBytes) {
        throw ("Partitioned page $($Context.Block.RelativePath): the text of topic '$hashes $($Heading.Text)' before its first " +
            "level-$($Heading.Level + 1) heading is $leadSize bytes, over the $pageBudgetBytes-byte page budget, and cannot be split further.")
    }

    for ($k = 0; $k -lt $deeper.Count; $k++) {
        $childEnd = if ($k + 1 -lt $deeper.Count) { $deeper[$k + 1].Index - 1 } else { $End }
        $child = New-TopicNode -Context $Context -Heading $deeper[$k] -Start $deeper[$k].Index -End $childEnd `
            -Directory "$Directory/$slug" -Ordinal ($k + 1)
        $node.Children.Add($child)
    }

    return $node
}

function Get-TopicNodes {
    # Pre-order: a topic, then its subtopics. Every node is one page.
    param ([Parameter(Mandatory)] $Nodes)

    foreach ($node in $Nodes) {
        $node
        if ($node.Children.Count -gt 0) {
            Get-TopicNodes -Nodes $node.Children
        }
    }
}

function New-BlockPartition {
    param ([Parameter(Mandatory)] $Block)

    $lines = $Block.RawContent.Split("`n")
    $headings = Get-BlockHeadings -Lines $lines
    $path = $Block.RelativePath

    foreach ($heading in $headings) {
        if ($heading.Text -match '[_~\[\]<>{}]') {
            throw ("Partitioned page ${path}: heading '$('#' * $heading.Level) $($heading.Text)' has a character " +
                "(one of _ ~ [ ] < > { }) that the anchor and link rewriting does not model.")
        }
    }

    $slugger = New-HeadingSlugger
    foreach ($heading in $headings) {
        $heading.OriginalAnchor = Get-HeadingSlug -Text $heading.Text -Slugger $slugger
    }

    $sections = @($headings | Where-Object { $_.Level -eq 2 })
    if ($sections.Count -eq 0) {
        throw "Partitioned page ${path}: partition=`"h2`" but the block has no ## heading."
    }

    $directory = [IO.Path]::GetDirectoryName($path).Replace('\', '/')
    $name = [regex]::Replace([IO.Path]::GetFileNameWithoutExtension($path), '^\d+-', '')
    $topicDirectory = "$directory/$name"
    $context = @{ Block = $Block; Lines = $lines; Headings = $headings }

    $nodes = [Collections.Generic.List[object]]::new()
    for ($k = 0; $k -lt $sections.Count; $k++) {
        $end = if ($k + 1 -lt $sections.Count) { $sections[$k + 1].Index - 1 } else { $lines.Count - 1 }
        $nodes.Add((New-TopicNode -Context $context -Heading $sections[$k] -Start $sections[$k].Index -End $end `
            -Directory $topicDirectory -Ordinal ($k + 1)))
    }

    $pages = @(Get-TopicNodes -Nodes $nodes)

    # Docusaurus drops the numeric prefix, so two topics that differ only in it would
    # share an id and a URL.
    $owners = [hashtable]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($page in $pages) {
        $label = "$('#' * $page.Level) $($page.Heading.Text)"
        if ($owners.ContainsKey($page.Id)) {
            throw "Partitioned page ${path}: headings '$($owners[$page.Id])' and '$label' both slug to '$($page.Id)'."
        }
        $owners[$page.Id] = $label
    }

    # Anchors on a topic page come from a slugger that starts at that page, so a repeated
    # heading can take a different suffix there than in the whole block.
    foreach ($page in $pages) {
        $pageSlugger = New-HeadingSlugger
        foreach ($heading in $headings) {
            if ($heading.Index -ge $page.Start -and $heading.Index -le $page.LeadEnd) {
                $heading.PageAnchor = Get-HeadingSlug -Text $heading.Text -Slugger $pageSlugger
                $heading.Page = $page
            }
        }
    }

    $firstSection = $sections[0].Index
    return [pscustomobject]@{
        Block = $Block
        Lines = $lines
        Headings = $headings
        Nodes = $nodes.ToArray()
        Pages = $pages
        Directory = $directory
        IndexId = "$directory/$name"
        Route = "/docs/$directory/$name"
        Header = ($lines[0..($firstSection - 1)] -join "`n")
        Title = (@($headings | Where-Object { $_.Level -eq 1 }) + [pscustomobject]@{ Text = $name })[0].Text
    }
}

function Get-RelativeDocPath {
    param (
        [Parameter(Mandatory)][string] $FromDirectory,
        [Parameter(Mandatory)][string] $ToPath
    )

    $from = [IO.Path]::GetFullPath((Join-Path $humanRoot $FromDirectory))
    $to = [IO.Path]::GetFullPath((Join-Path $humanRoot $ToPath))
    return [IO.Path]::GetRelativePath($from, $to).Replace('\', '/')
}

function Get-RewrittenTarget {
    # Returns the new link target, or $null when the link stays as written.
    param (
        [Parameter(Mandatory)][string] $Target,
        [Parameter(Mandatory)][string] $PageDirectory,
        [Parameter(Mandatory)][string] $SourceDirectory,
        [Parameter(Mandatory)][bool] $Rebase,
        [AllowEmptyString()][string] $OwnBlock,
        [AllowEmptyString()][string] $OwnPage
    )

    if ($Target.StartsWith('#')) {
        if ($OwnBlock -eq '' -or $OwnPage -eq '') {
            return $null
        }
        $anchors = $script:MovedAnchors[$OwnBlock]
        $anchor = $Target.Substring(1)
        if (-not $anchors.ContainsKey($anchor)) {
            return $null
        }
        $entry = $anchors[$anchor]
        if ($entry.Path -eq $OwnPage) {
            return $(if ($entry.Anchor -ceq $anchor) { $null } else { "#$($entry.Anchor)" })
        }
        return "$(Get-RelativeDocPath -FromDirectory $PageDirectory -ToPath $entry.Path)#$($entry.Anchor)"
    }

    if ($Target -match '^[A-Za-z][A-Za-z0-9+.-]*:' -or $Target.StartsWith('//')) {
        return $null
    }

    if ($Target.StartsWith('/')) {
        $absolute = [regex]::Match($Target, '^(?<route>/[^#?]*?)/?#(?<anchor>.+)$')
        if (-not $absolute.Success -or -not $script:RouteBlocks.ContainsKey($absolute.Groups['route'].Value)) {
            return $null
        }
        $anchors = $script:MovedAnchors[$script:RouteBlocks[$absolute.Groups['route'].Value]]
        $anchor = $absolute.Groups['anchor'].Value
        if (-not $anchors.ContainsKey($anchor)) {
            return $null
        }
        return "$($anchors[$anchor].Route)#$($anchors[$anchor].Anchor)"
    }

    $hash = $Target.IndexOf('#')
    $linkPath = if ($hash -lt 0) { $Target } else { $Target.Substring(0, $hash) }
    $fragment = if ($hash -lt 0) { '' } else { $Target.Substring($hash + 1) }
    if ($linkPath -eq '') {
        return $null
    }

    $full = [IO.Path]::GetFullPath((Join-Path $humanRoot (Join-Path $SourceDirectory $linkPath)))
    $key = [IO.Path]::GetRelativePath($humanRoot, $full).Replace('\', '/')
    if ($fragment -ne '' -and $script:MovedAnchors.ContainsKey($key) -and $script:MovedAnchors[$key].ContainsKey($fragment)) {
        $entry = $script:MovedAnchors[$key][$fragment]
        return "$(Get-RelativeDocPath -FromDirectory $PageDirectory -ToPath $entry.Path)#$($entry.Anchor)"
    }

    if ($Rebase) {
        $from = [IO.Path]::GetFullPath((Join-Path $humanRoot $PageDirectory))
        $relative = [IO.Path]::GetRelativePath($from, $full).Replace('\', '/')
        return $(if ($hash -lt 0) { $relative } else { "$relative#$fragment" })
    }

    return $null
}

function Update-PageLinks {
    # Rewrites inline links in a generated page. Fenced code and inline code are left alone.
    #   -Rebase     the page moved to a deeper directory, so every relative link is re-based.
    #   -OwnBlock   the partitioned block the page's text came from; its `#x` links follow the
    #               heading to the topic page that now holds it. Empty on the index and elsewhere.
    param (
        [Parameter(Mandatory)][string] $Text,
        [Parameter(Mandatory)][string] $PageDirectory,
        [Parameter(Mandatory)][string] $SourceDirectory,
        [Parameter(Mandatory)][bool] $Rebase,
        [string] $OwnBlock = '',
        [string] $OwnPage = ''
    )

    $lines = $Text.Split("`n")
    $mask = Get-FenceMask -Lines $lines
    $codeSpan = [regex]'(?<!`)(`+)(?!`).+?(?<!`)\1(?!`)'
    $link = [regex]'\]\((?<target>[^)\s]*)(?<rest>[^)]*)\)'
    $evaluator = [Text.RegularExpressions.MatchEvaluator] {
        param ($match)
        $rewritten = Get-RewrittenTarget -Target $match.Groups['target'].Value -PageDirectory $PageDirectory `
            -SourceDirectory $SourceDirectory -Rebase $Rebase -OwnBlock $OwnBlock -OwnPage $OwnPage
        if ($null -eq $rewritten) {
            return $match.Value
        }
        return "]($rewritten$($match.Groups['rest'].Value))"
    }

    for ($i = 0; $i -lt $lines.Count; $i++) {
        $line = $lines[$i]
        if ($mask[$i] -or -not $line.Contains('](')) {
            continue
        }

        $builder = [Text.StringBuilder]::new()
        $position = 0
        foreach ($span in $codeSpan.Matches($line)) {
            [void] $builder.Append($link.Replace($line.Substring($position, $span.Index - $position), $evaluator))
            [void] $builder.Append($span.Value)
            $position = $span.Index + $span.Length
        }
        [void] $builder.Append($link.Replace($line.Substring($position), $evaluator))
        $lines[$i] = $builder.ToString()
    }

    return $lines -join "`n"
}

function Get-StableJson {
    # Hand-rolled so the bytes do not depend on a PowerShell version's ConvertTo-Json layout.
    param (
        [Parameter(Mandatory)][AllowNull()] $Value,
        [int] $Depth = 0
    )

    $pad = '  ' * $Depth
    $inner = '  ' * ($Depth + 1)
    if ($Value -is [string]) {
        $escaped = $Value.Replace('\', '\\').Replace('"', '\"')
        return "`"$escaped`""
    }
    if ($Value -is [bool]) {
        return $(if ($Value) { 'true' } else { 'false' })
    }
    if ($Value -is [Collections.IDictionary]) {
        $members = @(foreach ($key in $Value.Keys) { "$inner$(Get-StableJson -Value $key): $(Get-StableJson -Value $Value[$key] -Depth ($Depth + 1))" })
        return "{`n$($members -join ",`n")`n$pad}"
    }
    if ($Value -is [Collections.IEnumerable]) {
        $members = @(foreach ($item in $Value) { "$inner$(Get-StableJson -Value $item -Depth ($Depth + 1))" })
        if ($members.Count -eq 0) {
            return '[]'
        }
        return "[`n$($members -join ",`n")`n$pad]"
    }
    throw "Get-StableJson cannot write a $($Value.GetType().Name)."
}

function Get-SidebarItem {
    param ([Parameter(Mandatory)] $Node)

    if ($Node.Children.Count -eq 0) {
        return $Node.Id
    }

    return [ordered]@{
        type = 'category'
        label = (Get-PlainHeadingText -Text $Node.Heading.Text)
        link = [ordered]@{ type = 'doc'; id = $Node.Id }
        collapsed = $true
        items = [object[]] @($Node.Children | ForEach-Object { Get-SidebarItem -Node $_ })
    }
}

function Format-Kilobytes {
    param ([Parameter(Mandatory)][int] $Bytes)
    return ([math]::Round($Bytes / 1024, 1)).ToString('0.0', [Globalization.CultureInfo]::InvariantCulture)
}

# --- Fact spans ---------------------------------------------------------------------------
# design/10-design.md, "Spans: facts and examples". A span is
# `<!-- fact:NAME -->content<!-- /fact -->` on one line, in any Markdown file the documentation
# gate scans. The generator writes the content from the tree; -Check fails on a span that holds
# anything else. Spans inside fenced code and inline code are documentation of the syntax, not
# spans. Everything here is computed from the checkout alone: no network, no test run.

# The text of a canonical design file as the rest of this run must see it: with its spans
# already rewritten, so -Check compares the generated pages against the spans the default run
# would have written and reports a stale span once, not once per page it reaches.
$script:SourceText = [hashtable]::new([StringComparer]::OrdinalIgnoreCase)

function Get-SourceText {
    param ([Parameter(Mandatory)][string] $Path)

    $fullPath = [IO.Path]::GetFullPath($Path)
    if ($script:SourceText.ContainsKey($fullPath)) {
        return $script:SourceText[$fullPath]
    }

    return [IO.File]::ReadAllText($fullPath)
}

function Get-FactTable {
    $table = [ordered]@{}

    # package-version: src/engine/package.json `version`.
    $package = [IO.File]::ReadAllText((Join-Path $repositoryRoot 'src/engine/package.json')) | ConvertFrom-Json
    $table['package-version'] = [string] $package.version

    # kinds: the directories under src/engine/src/kinds/, ordinal order.
    $kindNames = @(Get-ChildItem -LiteralPath (Join-Path $repositoryRoot 'src/engine/src/kinds') -Directory | ForEach-Object Name)
    [Array]::Sort($kindNames, [StringComparer]::Ordinal)
    $table['kinds'] = $kindNames -join ', '

    # landed-count and live-slices: the ledger, outside fenced code. The rows under `## Landed`
    # are the table rows that carry an anchor; the live slices are the `## S<n>` headings above it.
    $ledgerLines = (ConvertTo-Lf -Text ([IO.File]::ReadAllText((Join-Path $designRoot '30-slices.md')))).Split("`n")
    $ledgerFence = Get-FenceMask -Lines $ledgerLines
    $landedAt = -1
    for ($i = 0; $i -lt $ledgerLines.Count; $i++) {
        if (-not $ledgerFence[$i] -and $ledgerLines[$i].TrimEnd() -ceq '## Landed') {
            $landedAt = $i
            break
        }
    }
    if ($landedAt -lt 0) {
        throw 'design/30-slices.md has no "## Landed" heading, so landed-count and live-slices cannot be computed.'
    }

    $live = 0
    for ($i = 0; $i -lt $landedAt; $i++) {
        if (-not $ledgerFence[$i] -and $ledgerLines[$i] -cmatch '^## S\d+(\s|$)') {
            $live++
        }
    }
    $landed = 0
    for ($i = $landedAt + 1; $i -lt $ledgerLines.Count; $i++) {
        if ($ledgerFence[$i]) {
            continue
        }
        if ($ledgerLines[$i] -cmatch '^## ') {
            break
        }
        if ($ledgerLines[$i] -cmatch '^\|\s*<a id="[^"]+"></a>') {
            $landed++
        }
    }
    $table['landed-count'] = [string] $landed
    $table['live-slices'] = [string] $live

    # consumers: the entries that passed in the newest consumer-matrix record, in record order.
    $records = @(
        foreach ($file in Get-ChildItem -LiteralPath (Join-Path $repositoryRoot 'release/results') -File -Filter 'consumer-matrix-*.json') {
            $name = [regex]::Match($file.Name, '^consumer-matrix-(?<version>\d+\.\d+\.\d+)\.json$')
            if ($name.Success) {
                [pscustomobject]@{ Version = [version] $name.Groups['version'].Value; Path = $file.FullName }
            }
        }
    )
    if ($records.Count -eq 0) {
        throw 'release/results holds no consumer-matrix-<version>.json record, so consumers cannot be computed.'
    }
    $newest = $records | Sort-Object Version -Descending | Select-Object -First 1
    $record = [IO.File]::ReadAllText($newest.Path) | ConvertFrom-Json
    $table['consumers'] = (@($record.entries | Where-Object { $_.status -ceq 'passed' } | ForEach-Object id)) -join ', '

    return $table
}

function Get-FactSpanFile {
    # The Markdown files the documentation gate scans (its exclusion rules, read from the same
    # rules file), less the generated engine pages and the other generated outputs: those are
    # written from sources that are themselves scanned, so a span reaches them already correct.
    $rules = Import-PowerShellDataFile -LiteralPath (Join-Path $repositoryRoot '.config/DocumentationRules.psd1')
    $excludedSegments = @($rules.ExcludedSegments)
    $excludedFiles = @($rules.ExcludedFiles) + @($rules.GeneratedFiles | ForEach-Object { $_.Path }) + 'docs/docs/engine'

    $isExcluded = {
        param ([string] $RelativePath)
        $segments = $RelativePath.Split('/')
        foreach ($segment in $excludedSegments) {
            if ($segments -contains $segment) {
                return $true
            }
        }
        foreach ($excluded in $excludedFiles) {
            if ($RelativePath -eq $excluded -or $RelativePath.StartsWith("$excluded/", [StringComparison]::Ordinal)) {
                return $true
            }
        }
        return $false
    }

    $files = [Collections.Generic.List[IO.FileInfo]]::new()
    $directories = [Collections.Generic.Stack[string]]::new()
    $directories.Push($repositoryRoot)
    while ($directories.Count -gt 0) {
        $directory = $directories.Pop()
        foreach ($file in Get-ChildItem -LiteralPath $directory -Filter '*.md' -File) {
            $relative = [IO.Path]::GetRelativePath($repositoryRoot, $file.FullName).Replace('\', '/')
            if (-not (& $isExcluded $relative)) {
                $files.Add($file)
            }
        }
        foreach ($child in Get-ChildItem -LiteralPath $directory -Directory) {
            $relative = [IO.Path]::GetRelativePath($repositoryRoot, $child.FullName).Replace('\', '/')
            if (-not (& $isExcluded $relative)) {
                $directories.Push($child.FullName)
            }
        }
    }

    return @($files | Sort-Object FullName)
}

function Update-FactSpans {
    # Returns the text with every fact span's content set to the fact's value. Throws, naming
    # file and line, for an unclosed fence, a span whose name the table does not hold and a
    # marker with no partner on its line; with -ReportStale, adds a failure for a span whose
    # content differs.
    param (
        [Parameter(Mandatory)][string] $Text,
        [Parameter(Mandatory)][string] $RelativePath,
        [Parameter(Mandatory)] $Facts,
        [Parameter(Mandatory)] $Failures,
        [Parameter()][switch] $ReportStale
    )

    if (-not $Text.Contains('<!-- fact:', [StringComparison]::Ordinal) -and
        -not $Text.Contains('<!-- /fact -->', [StringComparison]::Ordinal)) {
        return $Text
    }

    $spanPattern = '<!-- fact:(?<name>\S+?) -->(?<content>.*?)<!-- /fact -->'
    $inlineCode = '(?<!`)(`+)(?!`).+?(?<!`)\1(?!`)'
    $blank = [Text.RegularExpressions.MatchEvaluator] { param ($m) ' ' * $m.Length }

    $lines = $Text.Split("`n")
    $fence = Assert-BalancedFences -Lines $lines -RelativePath $RelativePath
    $structural = [Collections.Generic.List[string]]::new()
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($fence[$i] -or
            (-not $lines[$i].Contains('<!-- fact:', [StringComparison]::Ordinal) -and
            -not $lines[$i].Contains('<!-- /fact -->', [StringComparison]::Ordinal))) {
            continue
        }

        # Blanking inline code keeps every index, so a position found in the masked line is the
        # same position in the real one.
        $masked = [regex]::Replace($lines[$i], $inlineCode, $blank)
        $found = @([regex]::Matches($masked, $spanPattern))

        $rest = [regex]::Replace($masked, $spanPattern, $blank)
        if ($rest.Contains('<!-- fact:', [StringComparison]::Ordinal) -or $rest.Contains('<!-- /fact -->', [StringComparison]::Ordinal)) {
            $structural.Add("${RelativePath}:$($i + 1): A fact span marker has no partner on its line. A span is '<!-- fact:NAME -->content<!-- /fact -->' on one line.")
        }

        # Last span first, so a rewrite never moves the indexes of the ones still to come.
        $line = $lines[$i]
        foreach ($span in ($found | Sort-Object Index -Descending)) {
            $name = $span.Groups['name'].Value
            if (-not $Facts.Contains($name)) {
                $structural.Add("${RelativePath}:$($i + 1): Unknown fact span '$name'. The fact table holds: $($Facts.Keys -join ', ').")
                continue
            }

            $content = $span.Groups['content']
            $current = $line.Substring($content.Index, $content.Length)
            $expected = [string] $Facts[$name]
            if ($current -ceq $expected) {
                continue
            }
            if ($ReportStale) {
                $Failures.Add("${RelativePath}:$($i + 1): Stale fact span '$name' holds '$current'; the tree says '$expected'. Run build/ConvertTo-HumanDocumentation.ps1.")
            }
            $line = $line.Substring(0, $content.Index) + $expected + $line.Substring($content.Index + $content.Length)
        }
        $lines[$i] = $line
    }

    if ($structural.Count -gt 0) {
        throw "Fact spans are malformed. Nothing was written.`n$($structural -join "`n")"
    }

    return $lines -join "`n"
}

# --- Example spans ------------------------------------------------------------------------
# design/10-design.md, "Spans: facts and examples". An example span is
# `<!-- example:PATH#REGION -->` and `<!-- /example -->`, each on a line of its own, around a
# fenced block. PATH is relative to src/engine/examples/. The generator writes the block from
# that file's `// #region REGION` ... `// #endregion`, fenced with the file's language; nested
# region markers are dropped. As with fact spans, a marker inside fenced or inline code is
# documentation of the syntax.

$script:ExampleLanguage = @{ '.ts' = 'ts'; '.js' = 'js'; '.mjs' = 'js' }

function Get-ExampleBlock {
    # The lines a span naming PATH#REGION must hold, or the reason there are none.
    param ([Parameter(Mandatory)][string] $Reference)

    $refuse = { param ([string] $Reason) [pscustomobject]@{ Lines = $null; Error = "Example span '$Reference' $Reason" } }

    $parts = $Reference.Split('#')
    if ($parts.Count -ne 2 -or -not $parts[0] -or -not $parts[1]) {
        return & $refuse "is not 'PATH#REGION'."
    }
    $relative, $region = $parts

    $examplesRoot = [IO.Path]::GetFullPath((Join-Path $repositoryRoot 'src/engine/examples'))
    $path = [IO.Path]::GetFullPath((Join-Path $examplesRoot $relative))
    if (-not $path.StartsWith($examplesRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::Ordinal)) {
        return & $refuse 'leaves src/engine/examples/.'
    }
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        return & $refuse "names a missing file: src/engine/examples/$relative."
    }
    $language = $script:ExampleLanguage[[IO.Path]::GetExtension($path)]
    if (-not $language) {
        return & $refuse "names a file with no known fence language. Known: $(($script:ExampleLanguage.Keys | Sort-Object) -join ', ')."
    }

    $source = (ConvertTo-Lf -Text ([IO.File]::ReadAllText($path))).Split("`n")
    $opening = '^\s*//\s*#region\s+(?<name>\S+)\s*$'
    $closing = '^\s*//\s*#endregion\b'
    $starts = @(
        for ($i = 0; $i -lt $source.Count; $i++) {
            $match = [regex]::Match($source[$i], $opening)
            if ($match.Success -and $match.Groups['name'].Value -ceq $region) {
                $i
            }
        }
    )
    if ($starts.Count -eq 0) {
        return & $refuse "names a missing region: '$region' in src/engine/examples/$relative."
    }
    if ($starts.Count -gt 1) {
        return & $refuse "names a region defined more than once: '$region' in src/engine/examples/$relative."
    }

    $body = [Collections.Generic.List[string]]::new()
    $depth = 1
    for ($i = $starts[0] + 1; $i -lt $source.Count; $i++) {
        if ($source[$i] -cmatch $opening) {
            $depth++
            continue
        }
        if ($source[$i] -cmatch $closing) {
            $depth--
            if ($depth -eq 0) {
                break
            }
            continue
        }
        $body.Add($source[$i].TrimEnd())
    }
    if ($depth -ne 0) {
        return & $refuse "names a region with no '// #endregion': '$region' in src/engine/examples/$relative."
    }
    while ($body.Count -gt 0 -and -not $body[0]) {
        $body.RemoveAt(0)
    }
    while ($body.Count -gt 0 -and -not $body[$body.Count - 1]) {
        $body.RemoveAt($body.Count - 1)
    }
    if ($body.Count -eq 0) {
        return & $refuse "names an empty region: '$region' in src/engine/examples/$relative."
    }

    $indent = [int] ($body | Where-Object { $_ } | ForEach-Object { [regex]::Match($_, '^[ \t]*').Length } | Measure-Object -Minimum).Minimum
    # The fence is longer than any backtick run that could close it from inside the code.
    $longest = [int] ($body | ForEach-Object { [regex]::Match($_, '^\s*(`*)').Groups[1].Length } | Measure-Object -Maximum).Maximum
    $fence = '`' * [math]::Max(3, $longest + 1)

    $lines = @("$fence$language") + @($body | ForEach-Object { if ($_) { $_.Substring($indent) } else { '' } }) + @($fence)
    return [pscustomobject]@{ Lines = [string[]] $lines; Error = $null }
}

function Get-ExampleContentFault {
    # Why the lines between an example span's markers are not exactly one fenced block, or
    # $null. The generator replaces them wholesale, so anything else there is prose it would
    # delete. Balanced fences do not prove this: with one closing fence deleted, the next
    # span's fences pair up with the first's and the file still balances. The generator opens
    # its fence longer than any backtick run in the code, so inside a span no other line may
    # carry a fence as long as the opening one.
    param ([Parameter(Mandatory)][AllowEmptyCollection()][AllowEmptyString()][string[]] $Content)

    if ($Content.Count -eq 0) {
        return $null
    }

    $fencePattern = '^\s{0,3}(?<f>`{3,}|~{3,})'
    $open = [regex]::Match($Content[0], $fencePattern)
    if (-not $open.Success) {
        return 'holds something other than a fenced code block between its markers'
    }
    $mark = $open.Groups['f'].Value
    $last = $Content.Count - 1
    $close = [regex]::Match($Content[$last], $fencePattern)
    if ($last -eq 0 -or -not $close.Success -or $Content[$last].Trim() -cne $close.Groups['f'].Value -or
        $close.Groups['f'].Value[0] -ne $mark[0] -or $close.Groups['f'].Value.Length -lt $mark.Length) {
        return 'has a code fence that is not closed before its end marker'
    }
    for ($k = 1; $k -lt $last; $k++) {
        $inner = [regex]::Match($Content[$k], $fencePattern)
        if ($inner.Success -and $inner.Groups['f'].Value[0] -eq $mark[0] -and $inner.Groups['f'].Value.Length -ge $mark.Length) {
            return 'holds more than one fenced block between its markers'
        }
    }

    return $null
}

function Update-ExampleSpans {
    # Returns the text with every example span's content set to the region it names. Throws,
    # naming file and line, for an unclosed fence, a span that names no region, a start with no
    # end and a marker out of place; with -ReportStale, adds a failure for a span whose content
    # differs.
    param (
        [Parameter(Mandatory)][string] $Text,
        [Parameter(Mandatory)][string] $RelativePath,
        [Parameter(Mandatory)] $Failures,
        [Parameter()][switch] $ReportStale
    )

    $openMarker = '<!-- example:'
    $closeMarker = '<!-- /example -->'
    if (-not $Text.Contains($openMarker, [StringComparison]::Ordinal) -and
        -not $Text.Contains($closeMarker, [StringComparison]::Ordinal)) {
        return $Text
    }

    $startPattern = '^<!-- example:(?<reference>\S+) -->\s*$'
    $inlineCode = '(?<!`)(`+)(?!`).+?(?<!`)\1(?!`)'
    $blank = [Text.RegularExpressions.MatchEvaluator] { param ($m) ' ' * $m.Length }

    $lines = $Text.Split("`n")
    $fence = Assert-BalancedFences -Lines $lines -RelativePath $RelativePath
    $structural = [Collections.Generic.List[string]]::new()
    $result = [Collections.Generic.List[string]]::new()
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $start = [regex]::Match($lines[$i], $startPattern)
        if ($fence[$i] -or -not $start.Success) {
            if (-not $fence[$i]) {
                $masked = [regex]::Replace($lines[$i], $inlineCode, $blank)
                if ($masked.Contains($openMarker, [StringComparison]::Ordinal) -or $masked.Contains($closeMarker, [StringComparison]::Ordinal)) {
                    $structural.Add("${RelativePath}:$($i + 1): An example span marker is out of place. A span is '<!-- example:PATH#REGION -->' and '<!-- /example -->', each on a line of its own.")
                }
            }
            $result.Add($lines[$i])
            continue
        }

        $reference = $start.Groups['reference'].Value
        $end = -1
        for ($j = $i + 1; $j -lt $lines.Count; $j++) {
            if ($fence[$j]) {
                continue
            }
            if ($lines[$j] -cmatch $startPattern) {
                break
            }
            if ($lines[$j].TrimEnd() -ceq $closeMarker) {
                $end = $j
                break
            }
        }
        if ($end -lt 0) {
            $structural.Add("${RelativePath}:$($i + 1): Example span '$reference' has no '<!-- /example -->' line after it.")
            $result.Add($lines[$i])
            continue
        }

        $current = [string[]] @(for ($j = $i + 1; $j -lt $end; $j++) { $lines[$j] })
        $fault = Get-ExampleContentFault -Content $current
        if ($fault) {
            $structural.Add("${RelativePath}:$($i + 1): Example span '$reference' $fault. Rewriting it would delete what lies between the markers.")
            $result.Add($lines[$i])
            continue
        }
        $block = Get-ExampleBlock -Reference $reference
        $content = $current
        if ($block.Error) {
            $structural.Add("${RelativePath}:$($i + 1): $($block.Error)")
        }
        else {
            if ($ReportStale -and ($current -join "`n") -cne ($block.Lines -join "`n")) {
                $Failures.Add("${RelativePath}:$($i + 1): Stale example span '$reference' differs from the region it names. Run build/ConvertTo-HumanDocumentation.ps1.")
            }
            $content = $block.Lines
        }

        $result.Add($lines[$i])
        foreach ($line in $content) {
            $result.Add($line)
        }
        $result.Add($lines[$end])
        $i = $end
    }

    if ($structural.Count -gt 0) {
        throw "Example spans are malformed. Nothing was written.`n$($structural -join "`n")"
    }

    return $result -join "`n"
}

# --- Main ---------------------------------------------------------------------------------

# Spans are rewritten first because a canonical block may contain one: the blocks below are
# extracted from the rewritten text.
$spanFailures = [Collections.Generic.List[string]]::new()
$facts = Get-FactTable
$spanWrites = [Collections.Generic.List[object]]::new()
foreach ($file in Get-FactSpanFile) {
    $relativePath = [IO.Path]::GetRelativePath($repositoryRoot, $file.FullName).Replace('\', '/')
    $original = [IO.File]::ReadAllText($file.FullName)
    $updated = Update-FactSpans -Text $original -RelativePath $relativePath -Facts $facts -Failures $spanFailures -ReportStale:$Check
    $updated = Update-ExampleSpans -Text $updated -RelativePath $relativePath -Failures $spanFailures -ReportStale:$Check
    if ($relativePath.StartsWith('design/', [StringComparison]::Ordinal)) {
        $script:SourceText[$file.FullName] = $updated
    }
    if (-not $Check -and $updated -cne $original) {
        $spanWrites.Add([pscustomobject]@{ Path = $file.FullName; RelativePath = $relativePath; Text = $updated })
    }
}
# A malformed span in any file throws above, so nothing has been written by the time one is found.
foreach ($write in $spanWrites) {
    [IO.File]::WriteAllText($write.Path, $write.Text, $utf8NoBom)
    Write-Host "[HUMAN-DOCS] Rewrote spans in $($write.RelativePath)"
}

$blocks = [Collections.Generic.List[object]]::new()
foreach ($name in $canonicalFiles) {
    $path = Join-Path $designRoot $name
    foreach ($block in @(Get-HumanBlocks -SourcePath $path -SourceName $name)) {
        $blocks.Add($block)
    }
}

$duplicate = $blocks | Group-Object RelativePath | Where-Object Count -gt 1
if ($duplicate) {
    throw "A human-document output path is owned by more than one canonical block: $($duplicate.Name -join ', ')"
}

# Anchors that moved off a partitioned page: block path -> original anchor -> where it is now.
$script:MovedAnchors = [hashtable]::new([StringComparer]::Ordinal)
$script:RouteBlocks = [hashtable]::new([StringComparer]::Ordinal)
$partitions = [Collections.Generic.List[object]]::new()
foreach ($block in $blocks) {
    if ($block.Partition -eq '') {
        continue
    }

    $partition = New-BlockPartition -Block $block
    $partitions.Add($partition)
    $script:RouteBlocks[$partition.Route] = $block.RelativePath
    $anchors = [hashtable]::new([StringComparer]::Ordinal)
    foreach ($heading in $partition.Headings) {
        if ($null -ne $heading.Page) {
            $anchors[$heading.OriginalAnchor] = @{
                Path = $heading.Page.Path
                Anchor = $heading.PageAnchor
                Route = "/docs/$($heading.Page.Id)"
            }
        }
    }
    $script:MovedAnchors[$block.RelativePath] = $anchors
}

$partitionedPaths = @($partitions | ForEach-Object { $_.Block.RelativePath })
$outputs = [Collections.Generic.List[object]]::new()

foreach ($block in $blocks) {
    if ($partitionedPaths -contains $block.RelativePath) {
        continue
    }

    $directory = [IO.Path]::GetDirectoryName($block.RelativePath).Replace('\', '/')
    $outputs.Add([pscustomobject]@{
        RelativePath = $block.RelativePath
        SourceName = $block.SourceName
        Content = Update-PageLinks -Text $block.Content -PageDirectory $directory -SourceDirectory $directory -Rebase $false
    })
}

foreach ($partition in $partitions) {
    $block = $partition.Block
    $header = Update-PageLinks `
        -Text (Add-GeneratedNotice -Content $partition.Header -SourceName $block.SourceName) `
        -PageDirectory $partition.Directory -SourceDirectory $partition.Directory -Rebase $false

    foreach ($page in $partition.Pages) {
        $text = Get-TopicPageText -Context @{ Block = $block; Lines = $partition.Lines } -Node $page -End $page.LeadEnd
        $text = Update-PageLinks -Text $text -PageDirectory $page.Directory -SourceDirectory $partition.Directory `
            -Rebase $true -OwnBlock $block.RelativePath -OwnPage $page.Path
        $page.Text = (ConvertTo-Lf -Text $text).TrimEnd("`n") + "`n"

        $bytes = $utf8NoBom.GetByteCount($page.Text)
        if ($bytes -gt $pageBudgetBytes) {
            throw "Partitioned page $($block.RelativePath): topic page $($page.Path) is $bytes bytes after link rewriting, over the $pageBudgetBytes-byte page budget."
        }

        $outputs.Add([pscustomobject]@{ RelativePath = $page.Path; SourceName = $block.SourceName; Content = $page.Text })
    }

    $index = [Text.StringBuilder]::new()
    [void] $index.Append($header.TrimEnd("`n")).Append("`n`n")
    [void] $index.Append("**Topics**`n`n| Section | Topic |`n|---|---|`n")
    foreach ($node in $partition.Nodes) {
        $link = Get-RelativeDocPath -FromDirectory $partition.Directory -ToPath $node.Path
        $section = if ($node.Number) { $node.Number } else { 'none' }
        $title = (Get-PlainHeadingText -Text $node.Title).Replace('|', '\|')
        [void] $index.Append("| $section | [$title]($link) |`n")
    }
    [void] $index.Append("`n**Headings**`n`n")
    foreach ($heading in $partition.Headings) {
        if ($null -eq $heading.Page) {
            continue
        }
        $link = Get-RelativeDocPath -FromDirectory $partition.Directory -ToPath $heading.Page.Path
        $indent = '  ' * ($heading.Level - 2)
        # The inline anchor keeps the heading's original id on this page, so a link written
        # before the split still resolves, at the index.
        [void] $index.Append("$indent- <a id=`"$($heading.OriginalAnchor)`"></a>[$($heading.Text)]($link#$($heading.PageAnchor))`n")
    }
    $outputs.Add([pscustomobject]@{
        RelativePath = $block.RelativePath
        SourceName = $block.SourceName
        Content = $index.ToString()
    })
}

if ($partitions.Count -gt 0) {
    $sizes = [hashtable]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($output in $outputs) {
        $sizes[$output.RelativePath] = $utf8NoBom.GetByteCount((ConvertTo-Lf -Text $output.Content).TrimEnd("`n") + "`n")
    }

    $sources = @($partitions | ForEach-Object { $_.Block.SourceName } | Select-Object -Unique)
    $topics = [Text.StringBuilder]::new()
    [void] $topics.Append("---`nsidebar_label: Topics`n---`n`n# Contract Topics`n`n")
    [void] $topics.Append("Every topic page of a contract that is split by section: its section number, size, and the lines it comes from in the canonical file. ")
    [void] $topics.Append("Read a contract's index page first, then open only the topics a task needs.`n")
    foreach ($partition in $partitions) {
        $indexLink = Get-RelativeDocPath -FromDirectory ([IO.Path]::GetDirectoryName('engine/topics.md').Replace('\', '/')) -ToPath $partition.Block.RelativePath
        [void] $topics.Append("`n## $($partition.Title)`n`n")
        [void] $topics.Append("Index page: [$($partition.Title)]($indexLink).`n`n")
        [void] $topics.Append("| Section | Topic | KB | Canonical lines |`n|---|---|---|---|`n")
        foreach ($page in $partition.Pages) {
            $link = Get-RelativeDocPath -FromDirectory 'engine' -ToPath $page.Path
            $section = if ($page.Number) { $page.Number } else { 'none' }
            $title = (Get-PlainHeadingText -Text $page.Title).Replace('|', '\|')
            $first = $partition.Block.FirstLine + $page.Start
            $last = $partition.Block.FirstLine + $page.LeadEnd
            [void] $topics.Append("| $section | [$title]($link) | $(Format-Kilobytes -Bytes $sizes[$page.Path]) | design/$($partition.Block.SourceName):$first-$last |`n")
        }
    }
    $outputs.Add([pscustomobject]@{
        RelativePath = 'engine/topics.md'
        SourceName = ($sources -join ', design/')
        Content = Add-GeneratedNotice -Content $topics.ToString() -SourceName ($sources -join ', design/')
    })
}

foreach ($page in Get-CapabilityOutput -Root $repositoryRoot) {
    $outputs.Add([pscustomobject]@{
        RelativePath = $page.RelativePath
        SourceName = '.config/Capabilities.psd1'
        Content = $page.Content
    })
}

$duplicate = $outputs | Group-Object { $_.RelativePath.ToLowerInvariant() } | Where-Object Count -gt 1
if ($duplicate) {
    throw "A generated page path is produced more than once: $($duplicate.Name -join ', ')"
}

$failures = [Collections.Generic.List[string]]::new()
$failures.AddRange($spanFailures)
$expectedOutputPaths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($document in $outputs) {
    $outputPath = Join-Path $humanRoot $document.RelativePath
    [void] $expectedOutputPaths.Add([IO.Path]::GetFullPath($outputPath))
    $expected = (ConvertTo-Lf -Text $document.Content).TrimEnd("`n") + "`n"

    if ($Check) {
        if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) {
            $failures.Add("Missing generated document: $($document.RelativePath)")
            continue
        }

        $actual = (ConvertTo-Lf -Text ([IO.File]::ReadAllText($outputPath))).TrimEnd("`n") + "`n"
        if ($actual -cne $expected) {
            $failures.Add("Generated document is stale: $($document.RelativePath) (source $(if ($document.SourceName.StartsWith('.')) { $document.SourceName } else { "design/$($document.SourceName)" }))")
        }
        continue
    }

    $directory = Split-Path -Parent $outputPath
    [IO.Directory]::CreateDirectory($directory) | Out-Null
    [IO.File]::WriteAllText($outputPath, $expected, $utf8NoBom)
    Write-Host "[HUMAN-DOCS] Generated $($document.RelativePath) from $(if ($document.SourceName.StartsWith('.')) { $document.SourceName } else { "design/$($document.SourceName)" })"
}

# The sidebar's topic list: an item list per partitioned page, keyed by that page's doc id.
$sidebarTopics = [ordered]@{}
foreach ($partition in $partitions) {
    $sidebarTopics[$partition.IndexId] = [object[]] @($partition.Nodes | ForEach-Object { Get-SidebarItem -Node $_ })
}
$sidebarTopicsExpected = if ($partitions.Count -gt 0) { (Get-StableJson -Value $sidebarTopics) + "`n" } else { $null }
if ($null -ne $sidebarTopicsExpected) {
    if ($Check) {
        if (-not (Test-Path -LiteralPath $sidebarTopicsPath -PathType Leaf)) {
            $failures.Add('Missing generated sidebar topic list: docs/sidebar.topics.json')
        }
        elseif ((ConvertTo-Lf -Text ([IO.File]::ReadAllText($sidebarTopicsPath))) -cne $sidebarTopicsExpected) {
            $failures.Add('Generated sidebar topic list is stale: docs/sidebar.topics.json')
        }
    }
    else {
        [IO.File]::WriteAllText($sidebarTopicsPath, $sidebarTopicsExpected, $utf8NoBom)
        Write-Host '[HUMAN-DOCS] Generated docs/sidebar.topics.json'
    }
}

$expectedPointerPaths = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($document in $blocks) {
    $pointerName = [IO.Path]::GetFileName($document.RelativePath)
    $pointerPath = Join-Path $designRoot $pointerName
    [void] $expectedPointerPaths.Add([IO.Path]::GetFullPath($pointerPath))
    $expected = Get-CompatibilityPointer -Document $document

    if ($Check) {
        if (-not (Test-Path -LiteralPath $pointerPath -PathType Leaf)) {
            $failures.Add("Missing generated compatibility pointer: design/$pointerName")
            continue
        }
        $actual = (ConvertTo-Lf -Text ([IO.File]::ReadAllText($pointerPath))).TrimEnd("`n") + "`n"
        if ($actual -cne $expected) {
            $failures.Add("Generated compatibility pointer is stale: design/$pointerName")
        }
        continue
    }

    [IO.File]::WriteAllText($pointerPath, $expected, $utf8NoBom)
    Write-Host "[HUMAN-DOCS] Generated compatibility pointer design/$pointerName"
}

$generatedDocumentNotice = '<!-- Generated from design/'
foreach ($file in Get-ChildItem -LiteralPath $humanRoot -Recurse -File -Filter '*.md') {
    $firstLine = Get-Content -LiteralPath $file.FullName -TotalCount 1
    if ($firstLine.StartsWith($generatedDocumentNotice, [StringComparison]::Ordinal) -and
        -not $expectedOutputPaths.Contains([IO.Path]::GetFullPath($file.FullName))) {
        $relativePath = [IO.Path]::GetRelativePath($repositoryRoot, $file.FullName)
        if ($Check) {
            $failures.Add("Obsolete generated document: $relativePath")
        }
        else {
            Remove-Item -LiteralPath $file.FullName
            Write-Host "[HUMAN-DOCS] Removed obsolete generated document $relativePath"
        }
    }
}

# Topic pages are the only generated files whose notice is not on the first line (front matter
# comes first), so the scan above never finds them. A topic that was renamed or removed is
# found by directory instead: any page below a partitioned page's topic directory that is not
# expected this run.
foreach ($partition in $partitions) {
    $topicRoot = Join-Path $humanRoot $partition.Directory ([IO.Path]::GetFileNameWithoutExtension($partition.IndexId))
    if (-not (Test-Path -LiteralPath $topicRoot -PathType Container)) {
        continue
    }
    foreach ($file in Get-ChildItem -LiteralPath $topicRoot -Recurse -File) {
        if ($expectedOutputPaths.Contains([IO.Path]::GetFullPath($file.FullName))) {
            continue
        }
        $relativePath = [IO.Path]::GetRelativePath($repositoryRoot, $file.FullName)
        if ($Check) {
            $failures.Add("Obsolete generated topic page: $relativePath")
        }
        else {
            Remove-Item -LiteralPath $file.FullName
            Write-Host "[HUMAN-DOCS] Removed obsolete generated topic page $relativePath"
        }
    }
    if (-not $Check) {
        foreach ($directory in Get-ChildItem -LiteralPath $topicRoot -Recurse -Directory | Sort-Object { $_.FullName.Length } -Descending) {
            if (-not (Get-ChildItem -LiteralPath $directory.FullName -Force)) {
                Remove-Item -LiteralPath $directory.FullName
            }
        }
    }
}

# The audience pages open with front matter too, and the directory holds nothing else: any
# page in it that this run did not expect is a removed audience.
$startRoot = Join-Path $humanRoot 'start'
if (Test-Path -LiteralPath $startRoot -PathType Container) {
    foreach ($file in Get-ChildItem -LiteralPath $startRoot -Recurse -File) {
        if ($expectedOutputPaths.Contains([IO.Path]::GetFullPath($file.FullName))) {
            continue
        }
        $relativePath = [IO.Path]::GetRelativePath($repositoryRoot, $file.FullName)
        if ($Check) {
            $failures.Add("Obsolete generated audience page: $relativePath")
        }
        else {
            Remove-Item -LiteralPath $file.FullName
            Write-Host "[HUMAN-DOCS] Removed obsolete generated audience page $relativePath"
        }
    }
}

$compatibilityPointerNotice = '<!-- Generated compatibility pointer. Do not edit directly. -->'
foreach ($file in Get-ChildItem -LiteralPath $designRoot -File -Filter '*.md') {
    $firstLine = Get-Content -LiteralPath $file.FullName -TotalCount 1
    if ($firstLine -eq $compatibilityPointerNotice -and
        -not $expectedPointerPaths.Contains([IO.Path]::GetFullPath($file.FullName))) {
        $relativePath = [IO.Path]::GetRelativePath($repositoryRoot, $file.FullName)
        if ($Check) {
            $failures.Add("Obsolete generated compatibility pointer: $relativePath")
        }
        else {
            Remove-Item -LiteralPath $file.FullName
            Write-Host "[HUMAN-DOCS] Removed obsolete generated compatibility pointer $relativePath"
        }
    }
}

$digest = Get-DesignDigest
$digestPattern = '<!-- design-digest: [a-f0-9]{64} -->'

if (-not (Test-Path -LiteralPath $guidePath -PathType Leaf)) {
    $failures.Add('Generated guide is missing: docs/docs/guide.md')
}
else {
    $guide = ConvertTo-Lf -Text ([IO.File]::ReadAllText($guidePath))
    $expectedMarker = "<!-- design-digest: $digest -->"

    if ($StampGuide) {
        if ([regex]::IsMatch($guide, $digestPattern)) {
            $guide = [regex]::Replace($guide, $digestPattern, $expectedMarker, 1)
        }
        else {
            $frontMatterEnd = $guide.IndexOf("`n---`n", 4, [StringComparison]::Ordinal)
            if ($frontMatterEnd -lt 0) {
                throw 'docs/docs/guide.md must have closed front matter before it can be stamped.'
            }
            $insertAt = $frontMatterEnd + 5
            $guide = $guide.Substring(0, $insertAt) + "`n$expectedMarker`n" + $guide.Substring($insertAt)
        }
        [IO.File]::WriteAllText($guidePath, $guide.TrimEnd("`n") + "`n", $utf8NoBom)
        Write-Host '[HUMAN-DOCS] Stamped docs/docs/guide.md with the canonical design digest.'
    }
    elseif (-not $guide.Contains($expectedMarker, [StringComparison]::Ordinal)) {
        $failures.Add('Generated guide is stale: docs/docs/guide.md (run /agentkit:docs, then stamp the guide)')
    }
}

if ($failures.Count -gt 0) {
    throw "Human-documentation generation failed:`n$($failures -join "`n")"
}

if ($Check) {
    Write-Host "Human-documentation drift check passed across $($outputs.Count) generated engine page(s), compatibility pointers, and the guide."
}
