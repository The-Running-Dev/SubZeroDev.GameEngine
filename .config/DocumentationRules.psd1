@{
    # Product and technology names whose casing must stay consistent across
    # authored documentation. Each Required spelling lists the incorrect
    # variants to reject. Matching is case-sensitive and whole-word, and runs
    # only over prose: fenced code, inline code, link targets, and bare URLs are
    # masked before these rules apply, so `npm install`, ```powershell fences,
    # and github.com URLs are never flagged.
    #
    # These are the names most projects share. Add your own product name and its
    # common misspellings; that is usually the rule that earns its keep.
    Terminology = @(
        @{ Required = 'GitHub'; Variants = @('Github', 'GitHUB', 'Git Hub') }
        @{ Required = 'GitLab'; Variants = @('Gitlab', 'Git Lab') }
        @{ Required = 'PowerShell'; Variants = @('Powershell', 'Power Shell') }
        @{ Required = 'JavaScript'; Variants = @('Javascript', 'Java Script') }
        @{ Required = 'TypeScript'; Variants = @('Typescript', 'Type Script') }
        @{ Required = 'Node.js'; Variants = @('NodeJS', 'Nodejs', 'node js') }
        @{ Required = 'npm'; Variants = @('NPM', 'Npm') }
        @{ Required = 'Docusaurus'; Variants = @('DocuSaurus', 'docusaurus') }
        @{ Required = 'Dockerfile'; Variants = @('DockerFile', 'docker file', 'Docker file') }
        @{ Required = 'Docker Compose'; Variants = @('docker compose', 'Docker-Compose') }
        @{ Required = 'macOS'; Variants = @('MacOS', 'Mac OS', 'macos', 'OSX') }
        @{ Required = 'JSON'; Variants = @('Json') }
        @{ Required = 'YAML'; Variants = @('Yaml', 'yaml file') }
    )

    # Path segments never scanned. Generated, vendored, and dependency trees are
    # not authored here.
    ExcludedSegments = @(
        # Agent configuration may contain nested worktrees. They are independent
        # repositories, not documentation owned by this checkout.
        '.claude'
        '.git'
        'artifacts'
        'build'
        'coverage'
        'dist'
        'node_modules'
    )

    # --- GeneratedFiles:start ---
    # Files generated from another file, checked for drift rather than scanned.
    # Each entry names the generated file, its source, and the script that
    # produces the expected content, all relative to the project root. The
    # generator and this check share that script so they cannot disagree.
    #
    # Set SiteUrl to the published origin, with a trailing slash, so absolute
    # links in the README resolve to site-relative links on the homepage.
    #
    # The start/end markers above and below are load-bearing: setup-docs.ps1
    # locates this exact block by those two comment lines to remove it entirely
    # when -NoHomepage is passed. Keep them if you edit this block by hand.
    GeneratedFiles = @(
        @{
            Path = 'docs/src/pages/index.md'
            Source = 'README.md'
            Generator = 'build/ConvertTo-DocumentationHomepage.ps1'
            SourceParameter = 'ReadmePath'
            Arguments = @{
                Title = 'GodComplex'
                Description = ''
                SiteUrl = 'https://game-engine.subzerodev.com/'
                RouteBasePath = 'docs'
            }
        }
    )
    # --- GeneratedFiles:end ---

    # Size budgets, in bytes, for the files a glob names. A file over its budget is a
    # finding at the stated Severity, naming the file and its size. `**` crosses
    # directories; `*` does not. Exemptions name one file each, and every exemption
    # carries a Reason: the gate fails on an exemption without one, so a new exemption
    # is a reviewed statement and never a silent skip. Paths are relative to the root.
    SizeBudgets = @(
        @{
            Path = 'CLAUDE.md'
            Bytes = 16384 # 16 KB: loaded into every session.
            Severity = 'Error'
        }
        @{
            Path = 'agent.md'
            Bytes = 8192 # 8 KB: read before every change.
            Severity = 'Error'
        }
        @{
            Path = 'docs/docs/engine/**/*.md'
            Bytes = 65536 # 64 KB, about 16K tokens: one read for a reviewer or an agent.
            Severity = 'Error'
            Exemptions = @(
                @{
                    Path = 'docs/docs/engine/TODO.md'
                    Reason = 'The delivery ledger: one Landed row per retired unit and every open slice. Its length is its record, and a reader searches it by identifier rather than reading it through.'
                }
                @{
                    Path = 'docs/docs/engine/CHANGELOG.md'
                    Reason = 'Regenerated from release history by the shared docs workflow before this gate runs, so it is not authored here and cannot be partitioned. Its length grows with every release; the committed copy is only the last snapshot.'
                }
                @{
                    Path = 'docs/docs/engine/OPEN-QUESTIONS.md'
                    Reason = 'The decision register is append-only history, oldest first. Every decision is cited by its heading anchor, so splitting it would move the anchors the specs point at.'
                }
            )
        }
    )

    # Individual files excluded from scanning, relative to the project root.
    # CHANGELOG.md (repo root) used to be listed here -- removed along with the file
    # itself, since a stale, uncommitted-going-forward copy would mislead a reader
    # more than having none at all. The docs site's copy (docs/docs/engine/CHANGELOG.md)
    # is the current, authoritative one; it isn't excluded, and gets scanned normally.
    # GameEngine's own checks (capability map, moved anchors, generated human
    # documentation). build/Test-Documentation.ps1 is the unmodified Docs-Template gate.
    Extensions = @('build/Test-GameEngineDocumentation.ps1')

    ExcludedFiles = @()
}
