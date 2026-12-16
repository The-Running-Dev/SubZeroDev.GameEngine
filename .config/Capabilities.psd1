# The capability map's only input: what the engine can do, and on what evidence.
#
# A row never states a status. build/ConvertTo-HumanDocumentation.ps1 derives it from the
# citations, taking the highest rung any citation reaches:
#
#   planned  ->  implemented  ->  exercised by a consumer  ->  externally playtested
#
# build/Test-Documentation.ps1 checks every citation against the tree, so a row that
# cites something absent fails the build. A row with no citation at all fails too.
# Design: design/10-design.md, "The capability file".
#
# Row fields
#   Id           Unique, kebab-case. It is the row's anchor on the map.
#   Title        What a reader sees.
#   Audience     One or more of: player, author, implementer.
#   Area         One of: core, story-graph, simulation, world-graph, authoring, hosting, tooling.
#   Contract     A design/<file>.md#anchor that owns the behaviour. Must resolve.
#   Implemented  Path (must exist) and, when given, a Name that occurs literally in the file.
#   Consumer     A results file and an entry id in it. The entry's status must be 'passed'.
#                The map prints the record's version, so a stale record shows as a version.
#   Playtested   A record carrying a 'Source:' line. Empty everywhere until the record
#                format exists (S166 and S167 build the path to one).
#   Planned      A design/30-slices.md or design/90-decisions.md anchor, or $null.
#
# Only story-graph is exercised by a consumer: the one required source-pin entry,
# 'adventures', drives the Bureaucracy campaign. simulation and world-graph are
# implemented in this repository and cite no consumer until one drives them.
@{
    Audiences = @{
        player      = @{
            Title   = 'Play a game'
            Summary = 'What is playable today, and how well it has been tried by someone other than its builders.'
            Start   = @(
                @{ Text = 'The capability map'; Link = '/docs/capabilities' }
                @{ Text = 'What the engine is for'; Link = '/docs/engine/vision' }
                @{ Text = 'The story-graph kind, the flagship'; Link = '/docs/engine/story-graph-kind' }
            )
        }
        author      = @{
            Title   = 'Write a campaign'
            Summary = 'What an author can build, check and play today, and what is still being built for them.'
            Start   = @(
                @{ Text = 'Your first campaign, from source to regression test'; Link = '/docs/guide/first-campaign' }
                @{ Text = 'The capability map'; Link = '/docs/capabilities' }
                @{ Text = 'The story-graph kind'; Link = '/docs/engine/story-graph-kind' }
                @{ Text = 'Content packs'; Link = '/docs/engine/content-packs' }
            )
        }
        implementer = @{
            Title   = 'Work on or host the engine'
            Summary = 'The contract, the package, and which parts a consumer has already run against.'
            Start   = @(
                @{ Text = 'The capability map'; Link = '/docs/capabilities' }
                @{ Text = 'Architecture'; Link = '/docs/engine/architecture' }
                @{ Text = 'The engine package'; Link = '/docs/guide/engine-package' }
                @{ Text = 'Clients'; Link = '/docs/engine/clients' }
            )
        }
        history     = @{
            Title   = 'How the design got here'
            Summary = 'The decisions, the delivery ledger and the changelog. History, not a status: nothing on this path says what exists today.'
            Start   = @(
                @{ Text = 'The capability map, for what exists today'; Link = '/docs/capabilities' }
            )
        }
    }

    Capabilities = @(
        @{
            Id          = 'deterministic-core'
            Title       = 'A session replays byte for byte from its seed and inputs'
            Audience    = @('implementer')
            Area        = 'core'
            Contract    = 'design/20-contract.md#14-determinism-harness'
            Implemented = @(
                @{ Path = 'src/engine/src/core/determinism/pcg32.ts' }
                @{ Path = 'src/engine/eslint.config.js'; Name = 'Determinism: use the seeded RNG' }
                @{ Path = 'src/engine/src/core/persistence/canonical.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'session-store'
            Title       = 'Sessions persist, branch and resume through host ports'
            Audience    = @('implementer')
            Area        = 'core'
            Contract    = 'design/20-contract.md#7-the-session-store-and-the-platform-api'
            Implemented = @(
                @{ Path = 'src/engine/src/core/session/store.ts'; Name = 'SessionStore' }
            )
            Consumer    = @(
                @{ Results = 'release/results/consumer-matrix-0.19.4.json'; Entry = 'adventures' }
            )
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'mcp-surface'
            Title       = 'An MCP server exposes the store to an agent'
            Audience    = @('implementer')
            Area        = 'core'
            Contract    = 'design/20-contract.md#13-the-mcp-surface'
            Implemented = @(
                @{ Path = 'src/engine/src/mcp/server.ts' }
                @{ Path = 'src/engine/src/mcp/server.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'replay-oracle'
            Title       = 'A replay fixture is judged across engine versions'
            Audience    = @('implementer')
            Area        = 'tooling'
            Contract    = 'design/20-contract.md#14-determinism-harness'
            Implemented = @(
                @{ Path = 'src/engine/src/core/replay/runner.ts'; Name = 'runReplayFixture' }
                @{ Path = 'src/engine/src/core/replay/runner.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'text-client'
            Title       = 'A plain text client plays any campaign through the store'
            Audience    = @('player', 'implementer')
            Area        = 'tooling'
            Contract    = 'design/20-contract.md#6-scenes-and-actions-generic'
            Implemented = @(
                @{ Path = 'src/engine/src/clients/text/client.ts'; Name = 'TextClient' }
                @{ Path = 'src/engine/src/clients/text/client.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'story-graph-play'
            Title       = 'A story-graph campaign plays turn by turn to an ending'
            Audience    = @('player', 'author')
            Area        = 'story-graph'
            Contract    = 'design/20-contract.md#8-runtime-state-and-the-turn'
            Implemented = @(
                @{ Path = 'src/engine/src/kinds/story-graph/kind.ts'; Name = 'storyGraphKind' }
                @{ Path = 'src/engine/src/campaigns/bulgaria-bureaucracy.ts' }
                @{ Path = 'src/engine/src/campaigns/bulgaria-bureaucracy.replay.test.ts' }
            )
            Consumer    = @(
                @{ Results = 'release/results/consumer-matrix-0.19.4.json'; Entry = 'adventures' }
            )
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'simulation-play'
            Title       = 'A simulation campaign plays week by week'
            Audience    = @('player', 'author')
            Area        = 'simulation'
            Contract    = 'design/20-contract.md#3-the-turn-is-a-week'
            Implemented = @(
                @{ Path = 'src/engine/src/kinds/simulation/kind.ts'; Name = 'simulationKind' }
                @{ Path = 'src/engine/src/campaigns/stable-life.ts' }
                @{ Path = 'src/engine/src/campaigns/stable-life.replay.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'world-graph-play'
            Title       = 'A world-graph campaign advances in tick batches'
            Audience    = @('player', 'author')
            Area        = 'world-graph'
            Contract    = 'design/20-contract.md#4-the-turn-is-a-tick-batch'
            Implemented = @(
                @{ Path = 'src/engine/src/kinds/world-graph/kind.ts'; Name = 'worldGraphKind' }
                @{ Path = 'src/engine/src/campaigns/world-graph-mvp.ts' }
                @{ Path = 'src/engine/src/campaigns/world-graph-mvp.replay.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'campaign-authoring'
            Title       = 'An author builds a story-graph campaign from published exports'
            Audience    = @('author')
            Area        = 'authoring'
            Contract    = 'design/20-contract.md#19-published-narrative-authoring'
            Implemented = @(
                @{ Path = 'src/engine/src/authoring.ts'; Name = 'buildStoryGraphCampaign' }
                @{ Path = 'src/engine/src/authoring.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'portable-campaign'
            Title       = 'A campaign travels as a portable document with a stable digest'
            Audience    = @('author', 'implementer')
            Area        = 'authoring'
            Contract    = 'design/20-contract.md#19-published-narrative-authoring'
            Implemented = @(
                @{ Path = 'src/engine/src/portable/format.ts'; Name = 'toPortable' }
                @{ Path = 'src/engine/src/portable/digest.test.ts' }
            )
            Consumer    = @(
                @{ Results = 'release/results/consumer-matrix-0.19.4.json'; Entry = 'adventures' }
            )
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'campaign-validation'
            Title       = 'An author runs the validator and reachability check on a campaign'
            Audience    = @('author')
            Area        = 'authoring'
            Contract    = 'design/20-contract.md#19-published-narrative-authoring'
            Implemented = @(
                @{ Path = 'src/engine/src/authoring/reachability.ts'; Name = 'checkCampaignReachability' }
                @{ Path = 'src/engine/src/authoring/reachability.test.ts' }
                @{ Path = 'src/engine/scripts/validate-campaign.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'author-playtest'
            Title       = 'An author plays, records and replays their own campaign'
            Audience    = @('author')
            Area        = 'authoring'
            Contract    = 'design/20-contract.md#19-published-narrative-authoring'
            Implemented = @(
                @{ Path = 'src/engine/src/authoring/playtest.ts'; Name = 'createPlaytest' }
                @{ Path = 'src/engine/src/authoring/playtest.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'outside-author-path'
            Title       = 'An outside author has a path from campaign to regression test'
            Audience    = @('author')
            Area        = 'authoring'
            Contract    = 'design/20-contract.md#19-published-narrative-authoring'
            Implemented = @(
                @{ Path = 'src/engine/examples/first-campaign/main.ts'; Name = 'createPlaytest' }
                @{ Path = 'docs/docs/guide/first-campaign.md' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'game-service-host'
            Title       = 'A game service hosts the engine behind a contract'
            Audience    = @('implementer')
            Area        = 'hosting'
            Contract    = 'design/20-contract.md#7-the-session-store-and-the-platform-api'
            Implemented = @()
            Consumer    = @(
                @{ Results = 'release/results/consumer-matrix-0.19.4.json'; Entry = 'platform-game-service' }
            )
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'persistence-conformance'
            Title       = 'A host checks its session persistence adapter against the port'
            Audience    = @('implementer')
            Area        = 'hosting'
            Contract    = 'design/20-contract.md#75-the-persistence-conformance-suite'
            Implemented = @(
                @{ Path = 'src/engine/src/conformance/persistence.ts' }
                @{ Path = 'src/engine/src/conformance/persistence.test.ts' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'static-host-image'
            Title       = 'The docs and the play route ship as one container image'
            Audience    = @('implementer')
            Area        = 'hosting'
            Contract    = 'design/20-contract.md#7-the-session-store-and-the-platform-api'
            Implemented = @(
                @{ Path = 'Dockerfile' }
                @{ Path = 'tools/host-smoke/Invoke-HostImage.ps1' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
        @{
            Id          = 'documentation-gates'
            Title       = 'The documentation is generated from the design and checked on every change'
            Audience    = @('implementer')
            Area        = 'tooling'
            Contract    = 'design/10-design.md#31-the-capability-file'
            Implemented = @(
                @{ Path = 'build/Test-GameEngineDocumentation.ps1'; Name = 'Test-CapabilityFile' }
                @{ Path = 'build/ConvertTo-HumanDocumentation.ps1' }
            )
            Consumer    = @()
            Playtested  = @()
            Planned     = $null
        }
    )
}
