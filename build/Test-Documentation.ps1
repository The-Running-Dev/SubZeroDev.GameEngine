<#
.SYNOPSIS
Runs the repository Markdown link and terminology gate.

.DESCRIPTION
Validates authored Markdown that the documentation site build never sees.

Docusaurus already fails on unresolved links inside docs/, so this gate covers
the rest: root Markdown such as README.md and TODO.md, and cross-file relative
links and heading anchors everywhere.

Relative link targets must exist on disk, and a #fragment must match a heading
in the target document. External and site-absolute links are reported as out of
scope rather than fetched, so the gate never depends on network reachability.

Terminology rules enforce consistent product-name casing over prose only.
Fenced code, inline code, link targets, and bare URLs are masked first, so
commands, file paths, and URLs are never flagged.

.PARAMETER Path
One or more files or directories to scan. Defaults to the repository root.

.PARAMETER SettingsPath
Rules file to apply. Defaults to .config/DocumentationRules.psd1.

.PARAMETER TreatWarningsAsErrors
Fail the gate on any finding, including 'Warning' severity (currently
Terminology only). Without this switch, only 'Error' findings fail the gate;
warnings are printed but do not block.
#>
[CmdletBinding()]
param (
    [Parameter()]
    [ValidateNotNullOrEmpty()]
    [string[]] $Path,

    [Parameter()]
    [ValidateNotNullOrEmpty()]
    [string] $SettingsPath,

    [Parameter()]
    [switch] $TreatWarningsAsErrors
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

function Find-DocumentationRepositoryRoot {
    <#
    .SYNOPSIS
    Walks upward from a starting path to the nearest directory containing
    '.git', which may be a directory (a normal clone) or a file (a submodule
    or worktree). Not '..' from the script: this script can be installed at
    any depth via -ScriptDir, so the root cannot be assumed to be one level up.
    #>
    param (
        [Parameter(Mandatory)]
        [string] $StartPath
    )

    $current = [IO.Path]::GetFullPath($StartPath)
    while ($true) {
        if (Test-Path -LiteralPath (Join-Path $current '.git')) {
            return $current
        }

        $parent = Split-Path -Parent $current
        if ([string]::IsNullOrEmpty($parent) -or $parent -eq $current) {
            throw [System.IO.DirectoryNotFoundException]::new(
                "Could not locate the repository root above '$StartPath': " +
                "no '.git' was found in any parent directory."
            )
        }
        $current = $parent
    }
}

# Normally this script lives inside the project it checks, so its own location
# finds the root. It can also run from outside one -- the published image exposes
# it as Invoke-DocsTest from /PSModule/Scripts, where no '.git' exists above it --
# so fall back to the working directory, which is the mounted project. The script
# location is tried first so a consumer's installed copy keeps resolving to its
# own repository even when invoked from elsewhere.
$repositoryRoot = $null
foreach ($start in @($PSScriptRoot, (Get-Location).Path)) {
    if ([string]::IsNullOrWhiteSpace($start)) { continue }
    try {
        $repositoryRoot = Find-DocumentationRepositoryRoot -StartPath $start
        break
    }
    catch [System.IO.DirectoryNotFoundException] {
        continue
    }
}

if (-not $repositoryRoot) {
    throw [System.IO.DirectoryNotFoundException]::new(
        "Could not locate the repository root from '$PSScriptRoot' or " +
        "'$((Get-Location).Path)': no '.git' was found in any parent directory."
    )
}

if (-not $PSBoundParameters.ContainsKey('SettingsPath')) {
    $SettingsPath = Join-Path $repositoryRoot '.config' 'DocumentationRules.psd1'
}

if (-not (Test-Path -LiteralPath $SettingsPath -PathType Leaf)) {
    throw [System.IO.FileNotFoundException]::new(
        "Documentation rules file not found: '$SettingsPath'."
    )
}

$settings = Import-PowerShellDataFile -LiteralPath $SettingsPath

# Terminology is checked on every prose line in the repository.  Recompiling a
# separate regex for every variant on every line made this gate quadratic in
# the vocabulary and pushed the full documentation check well past its two
# minute budget.  One compiled alternation retains the exact same word-boundary
# rule and maps each match back to the spelling it requires.
$terminologyByVariant = [System.Collections.Generic.Dictionary[string, string]]::new(
    [System.StringComparer]::Ordinal
)
$terminologyAlternatives = [System.Collections.Generic.List[string]]::new()
foreach ($rule in $settings.Terminology) {
    foreach ($variant in $rule.Variants) {
        if ($terminologyByVariant.ContainsKey($variant)) {
            throw "Duplicate terminology variant '$variant' in '$SettingsPath'."
        }
        $terminologyByVariant[$variant] = $rule.Required
        $terminologyAlternatives.Add([regex]::Escape($variant))
    }
}
$terminologyMatcher = if ($terminologyAlternatives.Count -gt 0) {
    [regex]::new(
        '(?<![\w-])(?<variant>' + ($terminologyAlternatives -join '|') + ')(?![\w-])',
        [Text.RegularExpressions.RegexOptions]::CultureInvariant
    )
}

if (-not $PSBoundParameters.ContainsKey('Path')) {
    $Path = @($repositoryRoot)
}

function Get-RelativeDocumentationPath {
    param (
        [Parameter(Mandatory)]
        [string] $FullPath,

        [Parameter(Mandatory)]
        [string] $Root
    )

    return [IO.Path]::GetRelativePath($Root, $FullPath).Replace('\', '/')
}

function Test-ExcludedDocumentationPath {
    param (
        [Parameter(Mandatory)]
        [string] $RelativePath,

        [Parameter(Mandatory)]
        [hashtable] $Settings
    )

    $segments = $RelativePath.Split('/')
    foreach ($segment in $Settings.ExcludedSegments) {
        if ($segments -contains $segment) {
            return $true
        }
    }

    foreach ($excluded in $Settings.ExcludedFiles) {
        if ($RelativePath -eq $excluded -or $RelativePath.StartsWith("$excluded/")) {
            return $true
        }
    }

    return $false
}

function Get-DocumentationFile {
    param (
        [Parameter(Mandatory)]
        [string[]] $SearchPath,

        [Parameter(Mandatory)]
        [string] $Root,

        [Parameter(Mandatory)]
        [hashtable] $Settings
    )

    $files = foreach ($item in $SearchPath) {
        $resolved = [IO.Path]::GetFullPath(
            $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($item)
        )

        if (Test-Path -LiteralPath $resolved -PathType Leaf) {
            Get-Item -LiteralPath $resolved
        }
        elseif (Test-Path -LiteralPath $resolved -PathType Container) {
            # Filtering after Get-ChildItem -Recurse has already walked every
            # excluded dependency and build tree. Traverse explicitly so the
            # exclusion policy avoids that work instead of merely hiding its
            # results.
            $directories = [System.Collections.Generic.Stack[string]]::new()
            $directories.Push($resolved)

            while ($directories.Count -gt 0) {
                $directory = $directories.Pop()

                Get-ChildItem -LiteralPath $directory -Filter '*.md' -File

                foreach ($child in Get-ChildItem -LiteralPath $directory -Directory) {
                    $relativeChildPath = Get-RelativeDocumentationPath `
                        -FullPath $child.FullName `
                        -Root $Root

                    if (-not (Test-ExcludedDocumentationPath `
                            -RelativePath $relativeChildPath `
                            -Settings $Settings)) {
                        $directories.Push($child.FullName)
                    }
                }
            }
        }
        else {
            throw [System.IO.FileNotFoundException]::new(
                "Documentation path not found: '$resolved'."
            )
        }
    }

    # Comma keeps a single match an array instead of unrolling it to a scalar.
    return , @(
        $files |
            Where-Object { $_.Extension -eq '.md' } |
            Where-Object {
                -not (Test-ExcludedDocumentationPath `
                        -RelativePath (Get-RelativeDocumentationPath -FullPath $_.FullName -Root $Root) `
                        -Settings $Settings)
            } |
            Sort-Object FullName -Unique
    )
}

function Get-MaskedDocumentationLine {
    <#
    .SYNOPSIS
    Blanks code so rules apply to prose only, preserving line and column numbers.
    #>
    param (
        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [AllowEmptyString()]
        [string[]] $Line,

        [Parameter()]
        [switch] $MaskLinkTarget,

        [Parameter()]
        [switch] $PreserveInlineCode
    )

    $masked = [string[]]::new($Line.Count)
    $fenceMarker = $null

    for ($index = 0; $index -lt $Line.Count; $index++) {
        $current = $Line[$index]
        $fenceMatch = [regex]::Match($current, '^\s{0,3}(`{3,}|~{3,})')

        if ($fenceMarker) {
            # Inside a fence: blank everything, and close on a matching marker.
            $masked[$index] = ' ' * $current.Length
            if ($fenceMatch.Success -and $fenceMatch.Groups[1].Value[0] -eq $fenceMarker[0] -and
                $fenceMatch.Groups[1].Value.Length -ge $fenceMarker.Length) {
                $fenceMarker = $null
            }
            continue
        }

        if ($fenceMatch.Success) {
            $fenceMarker = $fenceMatch.Groups[1].Value
            $masked[$index] = ' ' * $current.Length
            continue
        }

        # Most prose lines contain none of the syntax we mask.  Avoid three
        # regex allocations per plain line: this gate scans several megabytes
        # of Markdown, and the common path must be a cheap copy.
        $value = $current

        # Inline code spans, longest runs first so ``a`b`` is handled correctly.
        # PreserveInlineCode keeps the enclosed text (dropping only the backtick
        # delimiters) instead of blanking the whole span -- callers computing
        # heading anchors need the span's text, since real sluggers keep it.
        if ($current.Contains('`')) {
            if ($PreserveInlineCode) {
                $value = [regex]::Replace($current, '(`+)(.*?)\1', { $args[0].Groups[2].Value })
            }
            else {
                $value = [regex]::Replace($current, '(`+)(?:.*?)\1', { ' ' * $args[0].Length })
            }
        }

        if ($MaskLinkTarget) {
            # Link and image targets plus bare URLs are addresses, not prose.
            if ($value.Contains('](')) {
                $value = [regex]::Replace($value, '\]\([^)]*\)', { ' ' * $args[0].Length })
            }
            if ($value.StartsWith('[') -or $value.StartsWith('   [') -or $value.StartsWith('  [') -or $value.StartsWith(' [')) {
                $value = [regex]::Replace($value, '^\s{0,3}\[[^\]]+\]:\s*\S+', { ' ' * $args[0].Length })
            }
            if ($value.Contains('http://') -or $value.Contains('https://')) {
                $value = [regex]::Replace($value, '<?https?://\S+>?', { ' ' * $args[0].Length })
            }
        }

        $masked[$index] = $value
    }

    return , $masked
}

function ConvertTo-HeadingSlug {
    param (
        [Parameter(Mandatory)]
        [AllowEmptyString()]
        [string] $Text
    )

    $value = $Text
    # Reduce inline markup to the text a reader sees before slugifying.
    $value = [regex]::Replace($value, '!?\[([^\]]*)\]\([^)]*\)', '$1')
    $value = [regex]::Replace($value, '[`*_~]', '')
    $value = $value.Trim().ToLowerInvariant()
    $value = [regex]::Replace($value, '[^a-z0-9 \-]', '')
    # One hyphen per space, not one per run of whitespace. GitHub strips the
    # punctuation and hyphenates each remaining space, so '## Phase 1 — Fixes'
    # anchors as '#phase-1--fixes' with the doubled hyphen the removed em dash
    # leaves behind. Collapsing here produced '#phase-1-fixes', so a file whose
    # anchors worked on GitHub failed this gate and vice versa -- and the same
    # files are read in both places.
    $value = [regex]::Replace($value, '\s', '-')

    return $value.Trim('-')
}

function Get-DocumentationAnchor {
    param (
        [Parameter(Mandatory)]
        [string] $FullPath
    )

    $lines = Get-CachedDocumentationLines -FullPath $FullPath
    $masked = Get-MaskedDocumentationLine -Line $lines -PreserveInlineCode
    $anchors = [System.Collections.Generic.HashSet[string]]::new(
        [System.StringComparer]::OrdinalIgnoreCase
    )
    $counts = @{}

    foreach ($line in $masked) {
        # An inline <a id="..."></a> is an anchor too: the retired-slice rows in
        # design/30-slices.md carry one each, so links to #w<n> outlive the headings.
        foreach ($inline in [regex]::Matches($line, '<a\s+id="([^"]+)"\s*>')) {
            $null = $anchors.Add($inline.Groups[1].Value)
        }

        $match = [regex]::Match($line, '^\s{0,3}#{1,6}\s+(.+?)\s*$')
        if (-not $match.Success) {
            continue
        }

        $heading = $match.Groups[1].Value

        # Docusaurus honors an explicit {#custom-id} over the generated slug.
        $explicit = [regex]::Match($heading, '\{#([^}]+)\}\s*$')
        if ($explicit.Success) {
            $null = $anchors.Add($explicit.Groups[1].Value)
            continue
        }

        $slug = ConvertTo-HeadingSlug -Text $heading
        if ([string]::IsNullOrWhiteSpace($slug)) {
            continue
        }

        # Repeated headings get -1, -2 suffixes, matching Docusaurus and GitHub.
        if ($counts.ContainsKey($slug)) {
            $counts[$slug]++
            $null = $anchors.Add("$slug-$($counts[$slug])")
        }
        else {
            $counts[$slug] = 0
            $null = $anchors.Add($slug)
        }
    }

    return , $anchors
}

$anchorCache = @{}
$pathExistsCache = @{}
$documentationLineCache = @{}

function Get-CachedDocumentationLines {
    param (
        [Parameter(Mandatory)]
        [string] $FullPath
    )

    if (-not $documentationLineCache.ContainsKey($FullPath)) {
        # Read every Markdown file at most once.  Anchor validation otherwise
        # reopens files already scanned for links, which is disproportionately
        # expensive when the workspace is backed by a sync provider.
        $documentationLineCache[$FullPath] = [IO.File]::ReadAllLines($FullPath)
    }
    return , @($documentationLineCache[$FullPath])
}

function Test-CachedDocumentationPath {
    param (
        [Parameter(Mandatory)]
        [string] $FullPath,

        [Parameter(Mandatory)]
        [hashtable] $Cache
    )

    if (-not $Cache.ContainsKey($FullPath)) {
        # A Markdown corpus commonly links to the same generated guide, asset,
        # or canonical document hundreds of times.  Filesystem probes dominate
        # this gate on synced workspaces, so cache both present and absent paths
        # for the duration of one immutable validation run.
        $Cache[$FullPath] = Test-Path -LiteralPath $FullPath
    }
    return [bool] $Cache[$FullPath]
}

function Test-DocumentationPathInsideRoot {
    param (
        [Parameter(Mandatory)]
        [string] $FullPath,

        [Parameter(Mandatory)]
        [string] $Root
    )

    # GetRelativePath climbs with '..' segments when the path leaves the root,
    # and returns the path itself, still rooted, when no relative form exists
    # (another drive on Windows).
    $fromRoot = [IO.Path]::GetRelativePath($Root, $FullPath)
    if ([IO.Path]::IsPathRooted($fromRoot)) {
        return $false
    }
    $first = $fromRoot.Split([char[]] @('\', '/'), 2)[0]
    return $first -ne '..'
}

function Get-CachedDocumentationAnchor {
    param (
        [Parameter(Mandatory)]
        [string] $FullPath,

        [Parameter(Mandatory)]
        [hashtable] $Cache
    )

    if (-not $Cache.ContainsKey($FullPath)) {
        $Cache[$FullPath] = Get-DocumentationAnchor -FullPath $FullPath
    }

    return , $Cache[$FullPath]
}

function New-DocumentationFinding {
    param (
        [Parameter(Mandatory)]
        [string] $RelativePath,

        [Parameter(Mandatory)]
        [int] $Line,

        [Parameter(Mandatory)]
        [int] $Column,

        [Parameter(Mandatory)]
        [string] $Severity,

        [Parameter(Mandatory)]
        [string] $Rule,

        [Parameter(Mandatory)]
        [string] $Message
    )

    return [pscustomobject]@{
        RelativePath = $RelativePath
        Line = $Line
        Column = $Column
        Severity = $Severity
        Rule = $Rule
        Message = $Message
    }
}

function Read-MarkdownInlineLink {
    <#
    .SYNOPSIS
        Extract the destination of every inline Markdown link on one line.

    .DESCRIPTION
        A scanner rather than a regular expression, because the bare destination
        form admits parentheses nested to arbitrary depth and that is not a
        regular language. The prior expression handled one level -- '(bar)' but
        not '((bar))' -- and a destination it could not match was skipped
        silently rather than reported, which looks identical to a check that
        passed.

        Handles both destination forms Markdown defines. An angle-bracket
        destination runs to its closing '>' and is the only way to write a
        target containing a space. A bare destination runs until whitespace or
        until the ')' that closes the link, tracking depth so an interior pair
        is consumed rather than mistaken for the close.

        Returns the destination without its angle brackets, and a 1-based column
        pointing at the destination itself rather than at the link.
    #>
    param (
        [Parameter(Mandatory)]
        [AllowEmptyString()]
        [string] $Line
    )

    $found = @()

    foreach ($start in [regex]::Matches($Line, '!?\[[^\]]*\]\(')) {
        $i = $start.Index + $start.Length
        while ($i -lt $Line.Length -and [char]::IsWhiteSpace($Line[$i])) { $i++ }
        if ($i -ge $Line.Length) { continue }

        $valueStart = $i
        $value = $null

        if ($Line[$i] -eq '<') {
            $close = $Line.IndexOf('>', $i + 1)
            if ($close -lt 0) { continue }          # unterminated; not a link
            $valueStart = $i + 1
            $value = $Line.Substring($valueStart, $close - $valueStart)
            $i = $close + 1
        }
        else {
            $depth = 0
            while ($i -lt $Line.Length) {
                $char = $Line[$i]
                if ([char]::IsWhiteSpace($char)) { break }
                if ($char -eq '(') { $depth++ }
                elseif ($char -eq ')') {
                    if ($depth -eq 0) { break }     # this ')' closes the link
                    $depth--
                }
                $i++
            }
            if ($depth -ne 0) { continue }          # unbalanced; not a destination
            $value = $Line.Substring($valueStart, $i - $valueStart)
        }

        if ([string]::IsNullOrEmpty($value)) { continue }

        # An optional title may sit between the destination and the close.
        $j = $i
        while ($j -lt $Line.Length -and [char]::IsWhiteSpace($Line[$j])) { $j++ }
        if ($j -lt $Line.Length -and $Line[$j] -eq '"') {
            $close = $Line.IndexOf('"', $j + 1)
            if ($close -lt 0) { continue }
            $j = $close + 1
            while ($j -lt $Line.Length -and [char]::IsWhiteSpace($Line[$j])) { $j++ }
        }

        # Without a closing ')' this is not an inline link, so reporting its
        # "destination" would invent a finding the document does not contain.
        if ($j -ge $Line.Length -or $Line[$j] -ne ')') { continue }

        $found += [pscustomobject]@{
            Value = $value
            Column = $valueStart + 1
        }
    }

    return $found
}

function Test-DocumentationLink {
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
        [hashtable] $Cache,

        [Parameter(Mandatory)]
        [hashtable] $PathCache
    )

    $relativePath = Get-RelativeDocumentationPath -FullPath $File.FullName -Root $Root
    $directory = $File.DirectoryName

    for ($index = 0; $index -lt $MaskedLine.Count; $index++) {
        $lineNumber = $index + 1
        $targets = @()

        # Inline links are scanned rather than matched, because a bare
        # destination may nest parentheses to any depth and no character class
        # can follow that. See Read-MarkdownInlineLink.
        $targets += Read-MarkdownInlineLink -Line $MaskedLine[$index]

        foreach ($match in [regex]::Matches(
                $MaskedLine[$index],
                '^\s{0,3}\[[^\]]+\]:\s*(\S+)')) {
            $targets += [pscustomobject]@{
                Value = $match.Groups[1].Value
                Column = $match.Groups[1].Index + 1
            }
        }

        foreach ($target in $targets) {
            $value = $target.Value.Trim('<', '>')

            # Addresses this gate deliberately does not resolve. Site-absolute
            # routes are checked by the Docusaurus build's own broken-link pass.
            if ($value -match '^(https?|mailto|ftp):' -or $value.StartsWith('/')) {
                continue
            }

            $fragment = ''
            $filePart = $value
            $hashIndex = $value.IndexOf('#')
            if ($hashIndex -ge 0) {
                $fragment = $value.Substring($hashIndex + 1)
                $filePart = $value.Substring(0, $hashIndex)
            }

            if ([string]::IsNullOrEmpty($filePart)) {
                # Same-document anchor.
                $anchors = Get-CachedDocumentationAnchor -FullPath $File.FullName -Cache $Cache
                if ($fragment -and -not $anchors.Contains($fragment)) {
                    New-DocumentationFinding `
                        -RelativePath $relativePath `
                        -Line $lineNumber `
                        -Column $target.Column `
                        -Severity 'Error' `
                        -Rule 'MarkdownAnchor' `
                        -Message "No heading in this document produces the anchor '#$fragment'."
                }
                continue
            }

            $decoded = [uri]::UnescapeDataString($filePart)
            $resolved = [IO.Path]::GetFullPath((Join-Path $directory $decoded))

            # A target outside the repository resolves against whatever the
            # checking machine has there, so it is refused even when it exists
            # (S198). Segments, not string prefixes: a sibling folder whose name
            # starts with the root's is outside too.
            if (-not (Test-DocumentationPathInsideRoot -FullPath $resolved -Root $Root)) {
                New-DocumentationFinding `
                    -RelativePath $relativePath `
                    -Line $lineNumber `
                    -Column $target.Column `
                    -Severity 'Error' `
                    -Rule 'MarkdownLink' `
                    -Message "Link target '$filePart' resolves outside the repository root."
                continue
            }

            if (-not (Test-CachedDocumentationPath -FullPath $resolved -Cache $PathCache)) {
                New-DocumentationFinding `
                    -RelativePath $relativePath `
                    -Line $lineNumber `
                    -Column $target.Column `
                    -Severity 'Error' `
                    -Rule 'MarkdownLink' `
                    -Message "Link target '$filePart' does not exist."
                continue
            }

            if ($fragment -and $resolved.EndsWith('.md', [StringComparison]::OrdinalIgnoreCase)) {
                $anchors = Get-CachedDocumentationAnchor -FullPath $resolved -Cache $Cache
                if (-not $anchors.Contains($fragment)) {
                    New-DocumentationFinding `
                        -RelativePath $relativePath `
                        -Line $lineNumber `
                        -Column $target.Column `
                        -Severity 'Error' `
                        -Rule 'MarkdownAnchor' `
                        -Message "Link target '$filePart' has no heading producing the anchor '#$fragment'."
                }
            }
        }
    }
}

function Test-DocumentationTerminology {
    param (
        [Parameter(Mandatory)]
        [System.IO.FileInfo] $File,

        [Parameter(Mandatory)]
        [AllowEmptyCollection()]
        [AllowEmptyString()]
        [string[]] $MaskedLine,

        [Parameter(Mandatory)]
        [string] $Root,

        [Parameter()]
        [regex] $Matcher,

        [Parameter(Mandatory)]
        [hashtable] $RequiredByVariant
    )

    $relativePath = Get-RelativeDocumentationPath -FullPath $File.FullName -Root $Root

    if ($null -eq $Matcher) {
        return
    }

    for ($index = 0; $index -lt $MaskedLine.Count; $index++) {
        foreach ($match in $Matcher.Matches($MaskedLine[$index])) {
            $variant = $match.Groups['variant'].Value
            New-DocumentationFinding `
                -RelativePath $relativePath `
                -Line ($index + 1) `
                -Column ($match.Index + 1) `
                -Severity 'Warning' `
                -Rule 'Terminology' `
                -Message "Use '$($RequiredByVariant[$variant])' instead of '$variant'."
        }
    }
}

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

function ConvertTo-GlobRegex {
    <#
    .SYNOPSIS
    Compiles a root-relative glob to an anchored regex: `**` crosses directories, `*` does not.
    #>
    param (
        [Parameter(Mandatory)]
        [string] $Glob
    )

    $pattern = [regex]::Escape($Glob).Replace('\*\*/', '(?:.*/)?').Replace('\*\*', '.*').Replace('\*', '[^/]*')
    return [regex]::new("^$pattern$", [Text.RegularExpressions.RegexOptions]::CultureInvariant)
}

function Test-SizeBudget {
    <#
    .SYNOPSIS
    Reports a file over the byte budget its glob sets, and an exemption that gives no reason.
    #>
    param (
        [Parameter(Mandatory)]
        [System.IO.FileInfo[]] $File,

        [Parameter(Mandatory)]
        [string] $Root,

        [Parameter(Mandatory)]
        [hashtable] $Settings,

        [Parameter(Mandatory)]
        [string] $RulesPath
    )

    if (-not $Settings.Contains('SizeBudgets')) {
        return
    }

    $rulesRelative = Get-RelativeDocumentationPath -FullPath $RulesPath -Root $Root

    foreach ($budget in $Settings.SizeBudgets) {
        $severity = if ($budget.Contains('Severity')) { $budget.Severity } else { 'Error' }
        $exempt = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::Ordinal)

        if ($budget.Contains('Exemptions')) {
            foreach ($exemption in $budget.Exemptions) {
                if (-not $exemption.Contains('Reason') -or [string]::IsNullOrWhiteSpace($exemption.Reason)) {
                    New-DocumentationFinding `
                        -RelativePath $rulesRelative `
                        -Line 1 `
                        -Column 1 `
                        -Severity 'Error' `
                        -Rule 'SizeBudget' `
                        -Message (
                            "Exemption '$($exemption.Path)' from the '$($budget.Path)' budget has no Reason. " +
                            'Every exemption states why it is one.'
                        )
                    continue
                }

                [void] $exempt.Add($exemption.Path)
            }
        }

        $matcher = ConvertTo-GlobRegex -Glob $budget.Path

        foreach ($candidate in $File) {
            $relative = Get-RelativeDocumentationPath -FullPath $candidate.FullName -Root $Root

            if (-not $matcher.IsMatch($relative) -or $exempt.Contains($relative)) {
                continue
            }

            if ($candidate.Length -gt $budget.Bytes) {
                New-DocumentationFinding `
                    -RelativePath $relative `
                    -Line 1 `
                    -Column 1 `
                    -Severity $severity `
                    -Rule 'SizeBudget' `
                    -Message (
                        "File is $($candidate.Length) bytes, over the $($budget.Bytes)-byte budget for " +
                        "'$($budget.Path)'. Partition it, or add an exemption with a reason to '$rulesRelative'."
                    )
            }
        }
    }
}

function Test-GeneratedDocumentationFile {
    <#
    .SYNOPSIS
    Reports a generated file whose committed copy no longer matches its source.
    #>
    param (
        [Parameter(Mandatory)]
        [hashtable] $Definition,

        [Parameter(Mandatory)]
        [string] $Root
    )

    # Repository configuration uses paths relative to the root; an absolute path
    # is honored as-is so a fixture can point somewhere else entirely.
    $resolve = {
        param([string] $Value)
        if ([IO.Path]::IsPathRooted($Value)) { $Value } else { Join-Path $Root $Value }
    }

    $generatedPath = & $resolve $Definition.Path
    $sourcePath = & $resolve $Definition.Source
    $generatorPath = & $resolve $Definition.Generator

    foreach ($required in @($generatedPath, $sourcePath, $generatorPath)) {
        if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
            New-DocumentationFinding `
                -RelativePath $Definition.Path `
                -Line 1 `
                -Column 1 `
                -Severity 'Error' `
                -Rule 'GeneratedFile' `
                -Message "Cannot check generated file: '$required' does not exist."
            return
        }
    }

    # Splatting needs a variable; an inline hashtable would be passed positionally.
    $generatorArguments = @{ $Definition.SourceParameter = $sourcePath }

    # Optional per-project values, such as the front matter title or the site
    # origin to rewrite. Kept in configuration so the generator itself stays
    # free of any one project's details.
    if ($Definition.ContainsKey('Arguments') -and $Definition.Arguments) {
        foreach ($argument in $Definition.Arguments.GetEnumerator()) {
            $generatorArguments[$argument.Key] = $argument.Value
        }
    }

    $expected = (& $generatorPath @generatorArguments) -join "`n"
    $actual = ([IO.File]::ReadAllText($generatedPath)) -replace "`r`n?", "`n"

    if ($expected.TrimEnd("`n") -ceq $actual.TrimEnd("`n")) {
        return
    }

    # Name the first differing line so the fix is obvious without a diff tool.
    $expectedLines = $expected -split "`n"
    $actualLines = $actual -split "`n"
    $limit = [Math]::Max($expectedLines.Count, $actualLines.Count)
    $firstDifference = $limit
    for ($i = 0; $i -lt $limit; $i++) {
        $e = if ($i -lt $expectedLines.Count) { $expectedLines[$i] } else { $null }
        $a = if ($i -lt $actualLines.Count) { $actualLines[$i] } else { $null }
        if ($e -cne $a) {
            $firstDifference = $i
            break
        }
    }

    New-DocumentationFinding `
        -RelativePath $Definition.Path `
        -Line ($firstDifference + 1) `
        -Column 1 `
        -Severity 'Error' `
        -Rule 'GeneratedFile' `
        -Message (
            "Generated from '$($Definition.Source)' but the committed copy differs. " +
            "Regenerate it, then commit the result."
        )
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

$documentationFiles = Get-DocumentationFile `
    -SearchPath $Path `
    -Root $repositoryRoot `
    -Settings $settings

$movedAnchors = Get-MovedAnchorMap -Root $repositoryRoot

$findings = @(
    if ($settings.Contains('GeneratedFiles')) {
        foreach ($generated in $settings.GeneratedFiles) {
            Test-GeneratedDocumentationFile -Definition $generated -Root $repositoryRoot
        }
    }

    Test-CapabilityFile -Root $repositoryRoot -Cache $anchorCache

    Test-SizeBudget `
        -File $documentationFiles `
        -Root $repositoryRoot `
        -Settings $settings `
        -RulesPath $SettingsPath

    foreach ($file in $documentationFiles) {
        $lines = Get-CachedDocumentationLines -FullPath $file.FullName

        Test-DocumentationLink `
            -File $file `
            -MaskedLine (Get-MaskedDocumentationLine -Line $lines) `
            -Root $repositoryRoot `
            -Cache $anchorCache `
            -PathCache $pathExistsCache

        Test-MovedAnchorLink `
            -File $file `
            -MaskedLine (Get-MaskedDocumentationLine -Line $lines) `
            -Root $repositoryRoot `
            -MovedAnchors $movedAnchors

        Test-DocumentationTerminology `
            -File $file `
            -MaskedLine (Get-MaskedDocumentationLine -Line $lines -MaskLinkTarget) `
            -Root $repositoryRoot `
            -Matcher $terminologyMatcher `
            -RequiredByVariant $terminologyByVariant
    }
)

if ($findings.Count -gt 0) {
    foreach ($finding in $findings | Sort-Object RelativePath, Line, Column, Rule) {
        Write-Host (
            "$($finding.RelativePath):$($finding.Line):$($finding.Column) " +
            "[$($finding.Severity)] $($finding.Rule): $($finding.Message)"
        )
    }
}

# Only 'Warning' is non-blocking. Anything else blocks, rather than matching
# 'Error' exactly -- a rule added later with a new or mistyped severity should
# fail loudly instead of being silently reported and passed over.
$warningFindings = @($findings | Where-Object Severity -eq 'Warning')
$blockingFindings = @($findings | Where-Object Severity -ne 'Warning')

if ($blockingFindings.Count -gt 0) {
    throw (
        "Documentation checks failed with $($blockingFindings.Count) error(s), " +
        "$($warningFindings.Count) warning(s)."
    )
}

if ($TreatWarningsAsErrors -and $warningFindings.Count -gt 0) {
    throw "Documentation checks failed with $($warningFindings.Count) warning(s) (-TreatWarningsAsErrors)."
}

$humanDocumentationCheck = Join-Path $repositoryRoot 'build' 'ConvertTo-HumanDocumentation.ps1'
if (Test-Path -LiteralPath $humanDocumentationCheck -PathType Leaf) {
    try {
        & $humanDocumentationCheck -Check
    }
    catch {
        throw "Generated human documentation differs from the canonical design documents: $($_.Exception.Message)"
    }
}

if ($warningFindings.Count -gt 0) {
    Write-Host (
        "Documentation checks passed across $($documentationFiles.Count) Markdown file(s), " +
        "with $($warningFindings.Count) warning(s)."
    ) -ForegroundColor Yellow
}
else {
    Write-Host (
        "Documentation checks passed across $($documentationFiles.Count) Markdown file(s)."
    ) -ForegroundColor Green
}
