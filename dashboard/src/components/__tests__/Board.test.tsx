import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Board from "../Board";
import type { ScenarioRun } from "../../api";

function makeRun(over: Partial<ScenarioRun> = {}): ScenarioRun {
  return {
    scenarioId: "s1",
    epic: "auth",
    title: "Login flow",
    personaUsed: "alice",
    status: "FAILED",
    severity: "CRITICAL",
    specCompatibilityScore: 70,
    summary: "login broke",
    acceptanceCriteriaResults: [],
    defects: [],
    artifacts: {},
    poRecommendations: [],
    trace: [],
    stepsUsed: 0,
    durationMs: 0,
    ...over,
  };
}

describe("Board", () => {
  it("renders all four stage columns", () => {
    render(
      <Board
        scenarios={[makeRun()]}
        backlog={[]}
        runningIds={new Set()}
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByText("Sprint QA Board")).toBeInTheDocument();
    expect(screen.getByText(/In Testing \/ Queued/i)).toBeInTheDocument();
    expect(screen.getByText(/Failed — Needs Dev Fix/i)).toBeInTheDocument();
    expect(screen.getByText(/Blocked \/ Spec Ambiguous/i)).toBeInTheDocument();
    expect(screen.getByText(/PO Accepted/i)).toBeInTheDocument();
  });

  it("places scenarios in matching columns and shows backlog items as queued", () => {
    render(
      <Board
        scenarios={[
          makeRun({ scenarioId: "f1", title: "Broken checkout", status: "FAILED" }),
          makeRun({ scenarioId: "p1", title: "Happy path", status: "PASSED" }),
        ]}
        backlog={[{ scenarioId: "q1", epic: "cart", title: "Not yet run", persona: "bob" }]}
        runningIds={new Set()}
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByText("Broken checkout")).toBeInTheDocument();
    expect(screen.getByText("Happy path")).toBeInTheDocument();
    expect(screen.getByText("Not yet run")).toBeInTheDocument();
    expect(screen.getByText("PASSED")).toBeInTheDocument();
    expect(screen.getByText("FAILED")).toBeInTheDocument();
  });

  it("shows empty-state hints when a column has no items", () => {
    render(
      <Board scenarios={[]} backlog={[]} runningIds={new Set()} onSelect={vi.fn()} />
    );
    expect(screen.getAllByText("Nothing here yet").length).toBe(4);
  });
});
