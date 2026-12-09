import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Alert, Badge, Button, EmptyState, IconButton, ProgressBar } from "../atoms";

describe("Badge", () => {
  it("renders children with its tone class", () => {
    render(<Badge tone="emerald">PASS</Badge>);
    const el = screen.getByText("PASS");
    expect(el).toBeInTheDocument();
    expect(el.className).toContain("text-emerald-300");
  });
});

describe("Button", () => {
  it("fires onClick when enabled", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("loading state disables the button and blocks clicks", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Go
      </Button>
    );
    const btn = screen.getByRole("button");
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("explicit disabled blocks clicks", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Go
      </Button>
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("IconButton", () => {
  it("sets an accessible label", () => {
    render(
      <IconButton label="Refresh specs">
        <span>icon</span>
      </IconButton>
    );
    expect(screen.getByRole("button", { name: "Refresh specs" })).toBeInTheDocument();
  });
});

describe("ProgressBar", () => {
  it("clamps values into 0–100", () => {
    render(<ProgressBar value={150} tone="indigo" />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");

    render(<ProgressBar value={-5} tone="indigo" />);
    expect(screen.getAllByRole("progressbar")[1]).toHaveAttribute("aria-valuenow", "0");
  });
});

describe("Alert", () => {
  it("renders as an alert role for errors", () => {
    render(<Alert tone="error">Boom</Alert>);
    expect(screen.getByRole("alert")).toHaveTextContent("Boom");
  });

  it("renders as status for warnings", () => {
    render(<Alert tone="warning">Careful</Alert>);
    expect(screen.getByRole("status")).toHaveTextContent("Careful");
  });
});

describe("EmptyState", () => {
  it("shows title and hint", () => {
    render(<EmptyState title="Nothing here" hint="Try running a scan" />);
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("Try running a scan")).toBeInTheDocument();
  });
});
