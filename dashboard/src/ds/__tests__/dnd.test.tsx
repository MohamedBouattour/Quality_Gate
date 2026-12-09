import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDragReorder } from "../dnd";

const dataTransfer = () => ({
  effectAllowed: "",
  dropEffect: "",
  setData: vi.fn(),
  getData: vi.fn(() => ""),
});

function Harness({ items, onReorder }: { items: string[]; onReorder: (next: string[]) => void }) {
  const dnd = useDragReorder(items, onReorder);
  return (
    <ul>
      {items.map((id) => (
        <li key={id} data-testid={`item-${id}`} {...dnd.itemProps(id)}>
          <span data-testid={`label-${id}`} className={dnd.isOver(id) ? "over" : ""}>
            {id}
          </span>
          <button type="button" data-testid={`handle-${id}`} {...dnd.handleProps(id)} />
        </li>
      ))}
    </ul>
  );
}

describe("useDragReorder", () => {
  it("disables dragging until the handle is pressed", () => {
    render(<Harness items={["a", "b"]} onReorder={() => {}} />);
    expect(screen.getByTestId("item-a")).toHaveAttribute("draggable", "false");
    fireEvent.pointerDown(screen.getByTestId("handle-a"));
    expect(screen.getByTestId("item-a")).toHaveAttribute("draggable", "true");
  });

  it("moves the dragged item onto the drop target", () => {
    const onReorder = vi.fn();
    const dt = dataTransfer();
    render(<Harness items={["a", "b", "c"]} onReorder={onReorder} />);

    fireEvent.pointerDown(screen.getByTestId("handle-b"));
    fireEvent.dragStart(screen.getByTestId("item-b"), { dataTransfer: dt });
    fireEvent.dragOver(screen.getByTestId("item-a"), { dataTransfer: dt });
    fireEvent.drop(screen.getByTestId("item-a"), { dataTransfer: dt });
    fireEvent.dragEnd(screen.getByTestId("item-b"));

    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"]);
  });

  it("ignores dropping an item onto itself", () => {
    const onReorder = vi.fn();
    const dt = dataTransfer();
    render(<Harness items={["a", "b"]} onReorder={onReorder} />);

    fireEvent.pointerDown(screen.getByTestId("handle-a"));
    fireEvent.dragStart(screen.getByTestId("item-a"), { dataTransfer: dt });
    fireEvent.dragOver(screen.getByTestId("item-a"), { dataTransfer: dt });
    fireEvent.drop(screen.getByTestId("item-a"), { dataTransfer: dt });

    expect(onReorder).not.toHaveBeenCalled();
  });

  it("falls back to the dragged id from dataTransfer", () => {
    const onReorder = vi.fn();
    const dt = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
      getData: vi.fn(() => "c"),
    };
    render(<Harness items={["a", "b", "c"]} onReorder={onReorder} />);

    fireEvent.dragStart(screen.getByTestId("item-c"), { dataTransfer: dt });
    fireEvent.dragOver(screen.getByTestId("item-a"), { dataTransfer: dt });
    fireEvent.drop(screen.getByTestId("item-a"), { dataTransfer: dt });

    expect(onReorder).toHaveBeenCalledWith(["c", "a", "b"]);
  });
});
