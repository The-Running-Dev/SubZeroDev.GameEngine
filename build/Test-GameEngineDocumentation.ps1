<#
.SYNOPSIS
GameEngine's project-specific documentation checks, run by the shared gate.

.DESCRIPTION
build/Test-Documentation.ps1 is the Docs-Template gate, kept identical to the template.
It runs this script through the Extensions key of .config/DocumentationRules.psd1 and
reports whatever it emits. The checks here know GameEngine's own layout and are not
generic:

- Capability map: .config/Capabilities.psd1 against the design documents and consumer
  results.
- Moved anchors: authored links that land on a partitioned page's index instead of the
  topic page that now holds the heading.
- Human documentation: the generated pages still match the canonical design documents.

It runs as a child of the gate, so it calls the gate's helpers (New-DocumentationFinding,
Get-RelativeDocumentationPath, Get-CachedDocumentationAnchor, Read-MarkdownInlineLink).
#>
[CmdletBinding()]
param (
    [Parameter(Mandatory)]
    [hashtable] $Context
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

function Get-MovedAnchorMap {
    <#
    .SYNOPSIS
        Read the anchors that a partitioned page's index keeps for headings that moved
        to a topic page.

    .DESCRIPTION
        build/ConvertTo-HumanDocumentation.ps1 writes one line per heading on the index
        page: an inline anchor carrying the heading's original id, then a link to the
        heading on its topic page. That line is the whole record, so this reads it
        back rather than recomputing the partition. Returns a hashtable keyed by the
        index page's full path, then by original anchor, giving the new target relative
        to the index page and the page's site route.
    #>
    param (
        [Parameter(Mandatory)]
        [string] $Root
    )

    $map = @{}
    $engineRoot = Join-Path $Root 'docs' 'docs' 'engine'
    if (-not (Test-Path -LiteralPath $engineRoot -PathType Container)) {
        return $map
    }

    $entryPattern = '^\s*- <a id="(?<anchor>[^"]+)"></a>\[.*\]\((?<target>[^)\s]+#[^)\s]+)\)\s*$'
    foreach ($file in Get-ChildItem -LiteralPath $engineRoot -File -Filter '*.md') {
        $lines = [IO.File]::ReadAllLines($file.FullName)
        $entries = @{}
        foreach ($line in $lines) {
            $match = [regex]::Match($line, $entryPattern)
            if ($match.Success) {
                $entries[$match.Groups['anchor'].Value] = $match.Groups['target'].Value
            }
        }

        if ($entries.Count -eq 0) {
            continue
        }

        $name = [regex]::Replace([IO.Path]::GetFileNameWithoutExtension($file.Name), '^\d+-', '')
        $map[$file.FullName] = @{
            Route = "/docs/engine/$name"
            Entries = $entries
        }
    }

    return $map
}

function Test-MovedAnchorLink {
    <#
    .SYNOPSIS
        Warn about authored links that point at an anchor which moved to a topic page.

    .DESCRIPTION
        An authored page is one the generator does not write. Its link to a partitioned
        page's old anchor still resolves, because the index page keeps the anchor, but it
        lands on the index instead of the section, so it is reported with the topic page
        that now holds the heading. Authored links are not rewritten: the generator owns
        generated pages only. Covers the three forms a link takes: '#x' inside the index
        page itself, a relative path to the index page, and the site route.
    #>
    param (
        [Parameter(Mandatory)]
        [System.IO.FileInfo] $File,

        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [AllowEmptyString()]
        [string[]] $MaskedLine,

        [Parameter(Mandatory)]
        [string] $Root,

        [Parameter(Mandatory)]
        [hashtable] $MovedAnchors
    )

    if ($MovedAnchors.Count -eq 0) {
        return
    }

    $relativePath = Get-RelativeDocumentationPath -FullPath $File.FullName -Root $Root
    $directory = $File.DirectoryName
    $generatedNotice = '<!-- Generated from design/'

    $head = [IO.File]::ReadLines($File.FullName) | Select-Object -First 12
    if (@($head | Where-Object { $_.StartsWith($generatedNotice, [StringComparison]::Ordinal) }).Count -gt 0) {
        return
    }

    for ($index = 0; $index -lt $MaskedLine.Count; $index++) {
        foreach ($target in @(Read-MarkdownInlineLink -Line $MaskedLine[$index])) {
            $value = $target.Value.Trim('<', '>')
            $hashIndex = $value.IndexOf('#')
            if ($hashIndex -lt 0) {
                continue
            }

            $filePart = $value.Substring(0, $hashIndex)
            $fragment = $value.Substring($hashIndex + 1)
            $newTarget = $null

            if ($filePart -eq '') {
                if ($MovedAnchors.ContainsKey($File.FullName) -and $MovedAnchors[$File.FullName].Entries.ContainsKey($fragment)) {
                    $newTarget = $MovedAnchors[$File.FullName].Entries[$fragment]
                }
            }
            elseif ($filePart.StartsWith('/')) {
                $route = $filePart.TrimEnd('/')
                foreach ($key in $MovedAnchors.Keys) {
                    if ($MovedAnchors[$key].Route -eq $route -and $MovedAnchors[$key].Entries.ContainsKey($fragment)) {
                        $entry = $MovedAnchors[$key].Entries[$fragment]
                        $topic = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $key) $entry.Split('#')[0]))
                        $newTarget = '{0}#{1}' -f (Get-RelativeDocumentationPath -FullPath $topic -Root $Root), $entry.Split('#')[1]
                    }
                }
            }
            elseif ($filePart -notmatch '^[A-Za-z][A-Za-z0-9+.-]*:') {
                $resolved = [IO.Path]::GetFullPath((Join-Path $directory ([uri]::UnescapeDataString($filePart))))
                if ($MovedAnchors.ContainsKey($resolved) -and $MovedAnchors[$resolved].Entries.ContainsKey($fragment)) {
                    $entry = $MovedAnchors[$resolved].Entries[$fragment]
                    $topic = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $resolved) $entry.Split('#')[0]))
                    $newTarget = '{0}#{1}' -f (Get-RelativeDocumentationPath -FullPath $topic -Root $Root), $entry.Split('#')[1]
                }
            }

            if ($null -ne $newTarget) {
                New-DocumentationFinding `
                    -RelativePath $relativePath `
                    -Line ($index + 1) `
                    -Column $target.Column `
                    -Severity 'Warning' `
                    -Rule 'MovedAnchor' `
                    -Message "Link '$value' lands on the index page of a partitioned contract; the heading is now on '$newTarget'."
            }
        }
    }
}

function Test-CapabilityFile {
    <#
    .SYNOPSIS
    Checks every citation in .config/Capabilities.psd1 against the tree.

    .DESCRIPTION
    The capability map derives a status from its citations, so each citation has to be
    true. A path must exist, a named test must still occur in its file, a consumer entry
    must be in its results file with status 'passed', and a contract or plan anchor must
    resolve. A row with no citation in any column fails: a capability nobody planned,
    built or used is not one. Design: design/10-design.md, "The capability file".
    #>
    param (
        [Parameter(Mandatory)]
        [string] $Root,

        [Parameter(Mandatory)]
        [hashtable] $Cache
    )

    $capabilityPath = Join-Path (Join-Path $Root '.config') 'Capabilities.psd1'
    if (-not (Test-Path -LiteralPath $capabilityPath -PathType Leaf)) {
        return
    }

    $relativePath = '.config/Capabilities.psd1'
    $audienceIds = @('player', 'author', 'implementer', 'history')
    $rowAudiences = @('player', 'author', 'implementer')
    $areas = @('core', 'story-graph', 'simulation', 'world-graph', 'authoring', 'hosting', 'tooling')
    $anchorFiles = @('00-brief.md', '10-design.md', '20-contract.md', '30-slices.md', '90-decisions.md')
    $planFiles = @('30-slices.md', '90-decisions.md')

    $sourceLines = [IO.File]::ReadAllLines($capabilityPath)
    $idLines = @(
        for ($i = 0; $i -lt $sourceLines.Count; $i++) {
            if ($sourceLines[$i] -match "^\s*Id\s*=\s*'") { $i + 1 }
        }
    )

    $capabilities = Import-PowerShellDataFile -LiteralPath $capabilityPath

    $finding = {
        param ([int] $Line, [string] $Message)
        New-DocumentationFinding `
            -RelativePath $relativePath `
            -Line $Line `
            -Column 1 `
            -Severity 'Error' `
            -Rule 'Capability' `
            -Message $Message
    }

    $itemsOf = {
        param ($Value)
        @($Value | Where-Object { $null -ne $_ })
    }

    # 'design/20-contract.md#anchor' -> $null when it resolves, else the reason it does not.
    $resolveDesignAnchor = {
        param ([string] $Reference, [string[]] $AllowedFiles)

        $match = [regex]::Match($Reference, '^design/(?<file>[^/#]+\.md)#(?<anchor>.+)$')
        if (-not $match.Success) {
            return "'$Reference' is not a 'design/<file>.md#anchor' reference."
        }
        $file = $match.Groups['file'].Value
        if ($AllowedFiles -cnotcontains $file) {
            return "'$Reference' names design/$file, which is not one of: $(($AllowedFiles | ForEach-Object { "design/$_" }) -join ', ')."
        }
        $fullPath = Join-Path (Join-Path $Root 'design') $file
        if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
            return "'$Reference' names design/$file, which does not exist."
        }
        $anchors = Get-CachedDocumentationAnchor -FullPath $fullPath -Cache $Cache
        if (-not $anchors.Contains($match.Groups['anchor'].Value)) {
            return "design/$file has no heading producing the anchor '#$($match.Groups['anchor'].Value)'."
        }
        return $null
    }

    $resolveRepositoryFile = {
        param ([string] $Value)
        if ([string]::IsNullOrWhiteSpace($Value) -or [IO.Path]::IsPathRooted($Value) -or $Value.Contains('..')) {
            return $null
        }
        return Join-Path $Root $Value
    }

    # Audiences.
    if (-not $capabilities.ContainsKey('Audiences') -or $capabilities.Audiences -isnot [hashtable]) {
        & $finding 1 "The file holds no 'Audiences' table."
        $audiences = @{}
    }
    else {
        $audiences = $capabilities.Audiences
    }
    foreach ($audienceId in $audienceIds) {
        if (-not $audiences.ContainsKey($audienceId)) {
            & $finding 1 "Audiences has no '$audienceId' entry."
            continue
        }
        $audience = $audiences[$audienceId]
        foreach ($field in 'Title', 'Summary') {
            if ($audience -isnot [hashtable] -or -not $audience.ContainsKey($field) -or
                [string]::IsNullOrWhiteSpace([string] $audience[$field])) {
                & $finding 1 "Audience '$audienceId' has no $field."
            }
        }
        $start = @(if ($audience -is [hashtable] -and $audience.ContainsKey('Start')) { & $itemsOf $audience.Start })
        if ($start.Count -eq 0) {
            & $finding 1 "Audience '$audienceId' has an empty Start list."
        }
        foreach ($entry in $start) {
            if ($entry -isnot [hashtable] -or -not $entry.ContainsKey('Text') -or -not $entry.ContainsKey('Link')) {
                & $finding 1 "Audience '$audienceId' has a Start entry without a Text and a Link."
            }
        }
    }
    foreach ($audienceId in @($audiences.Keys)) {
        if ($audienceIds -cnotcontains $audienceId) {
            & $finding 1 "Audiences holds an unknown entry '$audienceId'; the audiences are: $($audienceIds -join ', ')."
        }
    }

    # Capabilities.
    $rows = @(if ($capabilities.ContainsKey('Capabilities')) { & $itemsOf $capabilities.Capabilities })
    if ($rows.Count -eq 0) {
        & $finding 1 "The file holds no 'Capabilities' rows."
    }

    $seenIds = @{}
    $seenAreas = @{}
    $resultsCache = @{}

    for ($index = 0; $index -lt $rows.Count; $index++) {
        $row = $rows[$index]
        $line = if ($index -lt $idLines.Count) { [int] $idLines[$index] } else { 1 }

        if ($row -isnot [hashtable]) {
            & $finding $line "Capabilities row $($index + 1) is not a hashtable."
            continue
        }

        $id = if ($row.ContainsKey('Id')) { [string] $row.Id } else { '' }
        $label = if ($id) { "Capability '$id'" } else { "Capabilities row $($index + 1)" }

        if ($row.ContainsKey('Status')) {
            & $finding $line "$label carries a Status field. Status is derived from the citations, never written."
        }

        if ($id -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$') {
            & $finding $line "$label has an Id that is not kebab-case."
        }
        elseif ($seenIds.ContainsKey($id)) {
            & $finding $line "$label repeats the Id first used on line $($seenIds[$id])."
        }
        else {
            $seenIds[$id] = $line
        }

        if (-not $row.ContainsKey('Title') -or [string]::IsNullOrWhiteSpace([string] $row.Title)) {
            & $finding $line "$label has no Title."
        }

        $audienceList = @(if ($row.ContainsKey('Audience')) { & $itemsOf $row.Audience })
        if ($audienceList.Count -eq 0) {
            & $finding $line "$label names no Audience."
        }
        foreach ($audienceName in $audienceList) {
            if ($rowAudiences -cnotcontains [string] $audienceName) {
                & $finding $line "$label names an unknown Audience '$audienceName'; a row's audience is one of: $($rowAudiences -join ', ')."
            }
        }

        $area = if ($row.ContainsKey('Area')) { [string] $row.Area } else { '' }
        if ($areas -cnotcontains $area) {
            & $finding $line "$label names an unknown Area '$area'; the areas are: $($areas -join ', ')."
        }
        else {
            $seenAreas[$area] = $true
        }

        $contract = if ($row.ContainsKey('Contract')) { [string] $row.Contract } else { '' }
        $reason = & $resolveDesignAnchor $contract $anchorFiles
        if ($reason) {
            & $finding $line "$label has an unresolved Contract: $reason"
        }

        $evidence = 0

        foreach ($item in (& $itemsOf $(if ($row.ContainsKey('Implemented')) { $row.Implemented } else { @() }))) {
            $evidence++
            $path = if ($item -is [hashtable] -and $item.ContainsKey('Path')) { [string] $item.Path } else { '' }
            $full = & $resolveRepositoryFile $path
            if (-not $full -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
                & $finding $line "$label cites Implemented path '$path', which does not exist."
                continue
            }
            if ($item.ContainsKey('Name') -and -not [string]::IsNullOrEmpty([string] $item.Name)) {
                $text = [IO.File]::ReadAllText($full)
                if ($text.IndexOf([string] $item.Name, [StringComparison]::Ordinal) -lt 0) {
                    & $finding $line "$label cites the name '$($item.Name)' in '$path', but the file does not contain it."
                }
            }
        }

        foreach ($item in (& $itemsOf $(if ($row.ContainsKey('Consumer')) { $row.Consumer } else { @() }))) {
            $evidence++
            $results = if ($item -is [hashtable] -and $item.ContainsKey('Results')) { [string] $item.Results } else { '' }
            $entryId = if ($item -is [hashtable] -and $item.ContainsKey('Entry')) { [string] $item.Entry } else { '' }
            $full = & $resolveRepositoryFile $results
            if (-not $full -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
                & $finding $line "$label cites consumer results '$results', which does not exist."
                continue
            }
            if (-not $resultsCache.ContainsKey($full)) {
                try {
                    $resultsCache[$full] = [IO.File]::ReadAllText($full) | ConvertFrom-Json
                }
                catch {
                    $resultsCache[$full] = $null
                }
            }
            $record = $resultsCache[$full]
            if ($null -eq $record -or $record.PSObject.Properties.Name -cnotcontains 'version' -or
                $record.PSObject.Properties.Name -cnotcontains 'entries') {
                & $finding $line "$label cites '$results', which does not parse as a consumer-matrix record."
                continue
            }
            $entry = @($record.entries | Where-Object { $_.id -ceq $entryId }) | Select-Object -First 1
            if (-not $entry) {
                & $finding $line "$label cites consumer entry '$entryId', which '$results' does not contain."
            }
            elseif ($entry.status -cne 'passed') {
                & $finding $line "$label cites consumer entry '$entryId', whose status in '$results' is '$($entry.status)', not 'passed'."
            }
        }

        foreach ($item in (& $itemsOf $(if ($row.ContainsKey('Playtested')) { $row.Playtested } else { @() }))) {
            $evidence++
            $recordPath = if ($item -is [hashtable] -and $item.ContainsKey('Record')) { [string] $item.Record } else { '' }
            $full = & $resolveRepositoryFile $recordPath
            if (-not $full -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
                & $finding $line "$label cites playtest record '$recordPath', which does not exist."
                continue
            }
            if (@([IO.File]::ReadAllLines($full) | Where-Object { $_ -match '^\s*Source:\s*\S' }).Count -eq 0) {
                & $finding $line "$label cites playtest record '$recordPath', which has no 'Source:' line naming the outside source."
            }
        }

        $planned = if ($row.ContainsKey('Planned')) { $row.Planned } else { $null }
        if ($null -ne $planned) {
            $evidence++
            $reason = & $resolveDesignAnchor ([string] $planned) $planFiles
            if ($reason) {
                & $finding $line "$label has an unresolved Planned anchor: $reason"
            }
        }

        if ($evidence -eq 0) {
            & $finding $line "$label cites no evidence in Planned, Implemented, Consumer or Playtested. A capability nobody planned, built or used is not one."
        }
    }

    foreach ($area in $areas) {
        if (-not $seenAreas.ContainsKey($area)) {
            & $finding 1 "No capability row has Area '$area'. Every area needs at least one."
        }
    }
}


$root = $Context.Root
$movedAnchors = Get-MovedAnchorMap -Root $root

Test-CapabilityFile -Root $root -Cache $Context.AnchorCache

foreach ($file in $Context.File) {
    Test-MovedAnchorLink `
        -File $file `
        -MaskedLine $Context.MaskedLine[$file.FullName] `
        -Root $root `
        -MovedAnchors $movedAnchors
}

$humanDocumentationCheck = Join-Path $root 'build' 'ConvertTo-HumanDocumentation.ps1'
if (Test-Path -LiteralPath $humanDocumentationCheck -PathType Leaf) {
    try {
        & $humanDocumentationCheck -Check | Out-Host
    }
    catch {
        New-DocumentationFinding `
            -RelativePath (Get-RelativeDocumentationPath -FullPath $humanDocumentationCheck -Root $root) `
            -Line 1 `
            -Column 1 `
            -Severity 'Error' `
            -Rule 'HumanDocumentation' `
            -Message "Generated human documentation differs from the canonical design documents: $($_.Exception.Message)"
    }
}
