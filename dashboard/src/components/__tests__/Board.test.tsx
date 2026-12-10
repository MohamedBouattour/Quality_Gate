import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Board from "../Board";
import * as api from "../../api";
import type { ScenarioRun, Ticket } from "../../api";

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

function makeTicket(over: Partial<Ticket> = {}): Ticket {
  return {
    id: "TKT-001",
    runId: "run-1",
    scenarioId: "s1",
    epic: "auth",
    title: "Login button unresponsive",
    type: "BUG",
    severity: "CRITICAL",
    status: "TODO",
    persona: "alice",
    expected: "Redirects to dashboard",
    actual: "Stays on login page",
    stepsToReproduce: ["Open /login", "Click submit"],
    createdAt: "2026-12-09T20:00:00.000Z",
    updatedAt: "2026-12-09T20:00:00.000Z",
    ...over,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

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
    expect(screen.getByText("Sprint QA Scenarios")).toBeInTheDocument();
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

  it("renders linked ticket inside its ScenarioCard and transitions status", async () => {
    const ticket = makeTicket();
    const updatedTicket: Ticket = { ...ticket, status: "IN_PROGRESS" };
    const spy = vi.spyOn(api, "updateTicketStatus").mockResolvedValue(updatedTicket);
    const onTicketsChange = vi.fn();

    render(
      <Board
        scenarios={[makeRun({ scenarioId: "s1", status: "FAILED" })]}
        backlog={[]}
        runningIds={new Set()}
        onSelect={vi.fn()}
        tickets={[ticket]}
        onTicketsChange={onTicketsChange}
      />
    );

    expect(screen.getByText("TKT-001")).toBeInTheDocument();
    expect(screen.getByText("To Do")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Start" }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith("TKT-001", "IN_PROGRESS");
      expect(onTicketsChange).toHaveBeenCalledWith([updatedTicket]);
    });
  });

  it("filters cards via search input and restores them with Reset filters", () => {
    render(
      <Board
        scenarios={[
          makeRun({ scenarioId: "f1", title: "Broken checkout", status: "FAILED" }),
          makeRun({ scenarioId: "p1", title: "Happy path", status: "PASSED" }),
        ]}
        backlog={[]}
        runningIds={new Set()}
        onSelect={vi.fn()}
      />
    );

    const input = screen.getByLabelText("Filter scenarios");
    fireEvent.change(input, { target: { value: "checkout" } });

    expect(screen.getByText("Broken checkout")).toBeInTheDocument();
    expect(screen.queryByText("Happy path")).not.toBeInTheDocument();
    expect(screen.getByText("No matching scenarios")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getByText("Happy path")).toBeInTheDocument();
  });

  it("toggles full-screen mode and respects drawerOpen on Escape", () => {
    const { rerender } = render(
      <Board
        scenarios={[makeRun()]}
        backlog={[]}
        runningIds={new Set()}
        onSelect={vi.fn()}
        drawerOpen={true}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Expand board to full screen" }));
    expect(screen.getByRole("button", { name: "Exit full screen" })).toBeInTheDocument();

    // Escape should NOT exit full screen while the ScenarioDrawer is open.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Exit full screen" })).toBeInTheDocument();

    rerender(
      <Board
        scenarios={[makeRun()]}
        backlog={[]}
        runningIds={new Set()}
        onSelect={vi.fn()}
        drawerOpen={false}
      />
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Expand board to full screen" })).toBeInTheDocument();
  });
});
