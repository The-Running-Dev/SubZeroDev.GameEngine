import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import release from "../../../RELEASE.md?raw";
import readme from "../../../README.md?raw";
import landing from "../../../docs/src/pages/index.md?raw";
import enginePackage from "../../../docs/docs/guide/engine-package.md?raw";
import firstCampaign from "../../../docs/docs/guide/first-campaign.md?raw";
import todo from "../../../docs/docs/engine/TODO.md?raw";
import RoadmapApp from "./RoadmapApp";
import { currentAct, futureActs, nextActs } from "./roadmapData";

/**
 * The release checklist's banner is the one place a publication is recorded as it happens
 * ("> **`0.16.0` was published on 2026-12-04**"). Every other surface that names the current
 * release is a copy of that fact, and each went stale at least once: the roadmap still called
 * 0.15.0 "the next authorized publication" and the guide still had World Graph in progress
 * after 0.16.0 shipped. These checks read the copies against the banner, so the publication
 * record's pull request is where a stale copy fails.
 */
const semver = /\d+\.\d+\.\d+/g;
const compare = (a: string, b: string): number => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) {
    const d = (x?.[i] ?? 0) - (y?.[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

const banner =
  /^> \*\*`(\d+\.\d+\.\d+)` was published on (\d{4}-\d{2}-\d{2})\*\*/m.exec(
    release,
  );
const latest = banner?.[1] ?? "";

const surfaces: Record<string, string> = {
  "RELEASE.md": release,
  "README.md": readme,
  "docs/src/pages/index.md": landing,
  "docs/docs/guide/engine-package.md": enginePackage,
  "docs/docs/guide/first-campaign.md": firstCampaign,
};

/** Paragraphs (blank-line separated) that state which version is the latest published. */
const latestClaims = (text: string): string[] =>
  text
    .split(/\r?\n\s*\r?\n/)
    .filter((paragraph) => /latest published/i.test(paragraph));

describe("the current release, as every surface states it", () => {
  it("is read from the release checklist's publication banner", () => {
    expect(
      banner,
      "RELEASE.md has no '> **`x.y.z` was published on …**' banner",
    ).not.toBeNull();
    // The checklist is the latest publication's, or a later candidate's while it is prepared
    // and not yet published. A checklist titled below the banner is a stale one.
    const title =
      /^# Release Checklist — `@the-running-dev\/game-engine@(\d+\.\d+\.\d+)`/m.exec(
        release,
      );
    expect(title, "RELEASE.md has no release checklist title").not.toBeNull();
    expect(
      compare(title?.[1] ?? "", latest),
      `the checklist is titled ${title?.[1]}, older than the latest publication ${latest}`,
    ).toBeGreaterThanOrEqual(0);
  });

  it.each(Object.keys(surfaces))(
    "%s names the latest publication wherever it says 'latest published'",
    (name) => {
      const claims = latestClaims(surfaces[name] ?? "");
      expect(
        claims.length,
        `${name} makes no 'latest published' claim to check`,
      ).toBeGreaterThan(0);
      for (const claim of claims) {
        const versions = claim.match(semver) ?? [];
        expect(versions, claim).toContain(latest);
        expect(
          versions.filter((v) => compare(v, latest) > 0),
          claim,
        ).toEqual([]);
      }
    },
  );

  it("puts the latest publication, not an earlier one, in the roadmap's current act", () => {
    const named = (chapter: { title: string }) =>
      chapter.title.match(semver) ?? [];
    if (currentAct.release === true)
      expect(named(currentAct)).toContain(latest);
    for (const chapter of nextActs) {
      for (const version of named(chapter)) {
        expect(
          compare(version, latest),
          `${chapter.id} names ${version}`,
        ).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("says plainly when nothing is scheduled after the current act", () => {
    render(<RoadmapApp />);
    if (futureActs.length === 0) {
      expect(
        screen.getByText(
          "No implementation chapter is scheduled after the current one yet.",
        ),
      ).toBeVisible();
    } else {
      expect(
        screen.queryByText(
          "No implementation chapter is scheduled after the current one yet.",
        ),
      ).not.toBeInTheDocument();
    }
  });

  it("claims no programme in progress in the guide while the ledger has no open slice", () => {
    const open = todo
      .split(/^(?=## )/m)
      .filter(
        (section) =>
          /^## S\d+\b/.test(section) && /^Status:[ \t]*todo\b/m.test(section),
      );
    const whereGoing =
      /^## Where the work is going\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(
        enginePackage,
      )?.[1] ?? "";
    expect(whereGoing).not.toBe("");
    if (open.length === 0) expect(whereGoing).not.toMatch(/in progress/i);
    expect(whereGoing).toContain(`\`${latest}\``);
  });
});
