import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RoadmapApp from "./RoadmapApp";
import {
  completedWorkUnitCount,
  currentAct,
  futureActs,
  landedUnits,
  nextActs,
  shippedChapters,
} from "./roadmapData";

describe("roadmap page", () => {
  it("renders one truthful headline and all status groups", () => {
    render(<RoadmapApp />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      `How a Quick Question Became ${completedWorkUnitCount} Work Units.`,
    );
    expect(screen.getAllByText("DONE")).toHaveLength(30);
    expect(screen.queryAllByText("NEXT")).toHaveLength(0);
    expect(screen.getAllByText("LATER")).toHaveLength(3);
    const checkpoint = screen.getByText("02 / NOW").closest("section");
    expect(checkpoint).not.toBeNull();
    expect(
      within(checkpoint as HTMLElement).getByRole("heading", {
        level: 2,
        name: currentAct.title,
      }),
    ).toBeVisible();
    expect(
      within(checkpoint as HTMLElement).getByRole("link", {
        name: "Canonical task ledger",
      }),
    ).toHaveAttribute(
      "href",
      "/docs/engine/todo#s197--the-packaged-command-runs-from-a-clean-install",
    );
    const future = screen.getByText("03 / NEXT").closest("section");
    expect(future).not.toBeNull();
    expect(
      within(future as HTMLElement).queryByRole("heading", {
        level: 2,
        name: currentAct.title,
      }),
    ).not.toBeInTheDocument();
    expect(
      within(future as HTMLElement).getByText(
        "No implementation chapter is scheduled after the current one yet.",
      ),
    ).toBeVisible();
  });

  it("keeps shipped work chronological and future work explicitly future", () => {
    expect(shippedChapters.map((chapter) => chapter.workUnits)).toEqual([
      "W0–W8",
      "W9–W19",
      "W20–W26",
      "W27–W31",
      "W32–W40",
      "W41–W42",
      "W43–W44",
      "W45–W46",
      "W47",
      "W48",
      "W49",
      "W50–W60",
      "W61–W62",
      "W63–W64",
      "W65–W66",
      "W67",
      "W69",
      "W71–W72",
      "W73",
      "W74–W76",
      "W77–W80",
      "W81–W85",
      "W86–W87",
      "W88–W89",
      "W90–W92",
      "W109–W113",
      "S141",
      "S177–S185",
      "S186–S189",
      "S190",
    ]);
    expect(nextActs.map((chapter) => chapter.workUnits)).toEqual(["S192–S197"]);
    expect(nextActs.every((chapter) => chapter.status !== "done")).toBe(true);
    expect(currentAct.workUnits).toBe("S192–S197");
    expect(futureActs).toEqual([]);
    expect(shippedChapters[0]?.links[0]?.href).toMatch(
      /^https:\/\/github\.com\/The-Running-Dev\/SubZeroDev\.GameEngine\/commit\/[0-9a-f]{40}$/,
    );
  });

  /**
   * A chapter names its units in `workUnits` ("W109–W113" or "W47"), and that range is its
   * whole membership: every unit in it is checked, not only the one `ledgerAnchor` points at.
   * An implementation chapter whose units have all landed is done. A release chapter is exempt,
   * because it waits on a publication rather than on code.
   */
  it("marks an implementation chapter done once every one of its units has landed", () => {
    const members = (workUnits: string): string[] => {
      const range = /^W(\d+)(?:–W(\d+))?$/.exec(workUnits);
      if (range === null) {
        throw new Error(`Unrecognised work-unit range: ${workUnits}`);
      }
      const first = Number(range[1]);
      const last = Number(range[2] ?? range[1]);
      return Array.from(
        { length: last - first + 1 },
        (_, i) => `W${first + i}`,
      );
    };

    const chapters = [...shippedChapters, ...nextActs];
    expect(landedUnits.has("W109")).toBe(true);
    expect(landedUnits.has("W68")).toBe(false);

    const pendingButLanded = chapters
      .filter(
        (chapter) => chapter.release !== true && chapter.status !== "done",
      )
      .filter((chapter) =>
        members(chapter.workUnits).every((unit) => landedUnits.has(unit)),
      )
      .map((chapter) => chapter.workUnits);
    expect(pendingButLanded).toEqual([]);
  });

  /**
   * W105.3/W105.5: the merged deployment serves exactly "/", "/roadmap/" and
   * the protected "docs/" subtree (site/scripts/verify-merge.mjs). A
   * site-relative href outside that set is a link to nowhere on the published
   * page -- which is how the retired "/play/" route survived here after W74b
   * removed it. Anything hosted elsewhere is an external link, and carries
   * ExternalLink's new-tab affordance rather than looking like a same-site route.
   */
  it("keeps every site-relative link inside a route the merged site serves", () => {
    const served = /^\/$|^\/roadmap\/$|^\/docs\//;
    const siteLinks = [...shippedChapters, ...nextActs]
      .flatMap((chapter) => chapter.links)
      .filter((link) => link.kind === "site");

    expect(siteLinks.length).toBeGreaterThan(0);
    for (const link of siteLinks) {
      expect(link.href).toMatch(served);
    }
  });

  it("opens links that leave the site in a new tab", () => {
    render(<RoadmapApp />);
    const play = screen.getByRole("link", { name: /^Play the adventures/ });
    expect(play).toHaveAttribute("href", "https://adventures.subzerodev.com");
    expect(play).toHaveAttribute("target", "_blank");
  });

  it("marks the roadmap navigation as the current page", () => {
    render(<RoadmapApp />);
    expect(screen.getByRole("link", { name: "Roadmap" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
