/**
 * Drag-and-drop primitives (native HTML5 DnD — no dependencies).
 * `useDragReorder` makes any list of ids reorderable by dragging.
 * Dragging is armed by pressing a handle so page text stays selectable.
 */
import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import { GripVertical } from "lucide-react";

export interface DragReorderApi {
  /** Spread onto the draggable wrapper element of each item. */
  itemProps: (id: string) => {
    draggable: boolean;
    onDragStart: (e: DragEvent) => void;
    onDragOver: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
    onDragEnd: () => void;
  };
  /** Spread onto the handle element that arms dragging for its item. */
  handleProps: (id: string) => {
    onPointerDown: (e: ReactPointerEvent) => void;
    onPointerUp: () => void;
  };
  isDragging: (id: string) => boolean;
  isOver: (id: string) => boolean;
  dragging: string | null;
}

export function useDragReorder<T extends string>(
  ids: readonly T[],
  onReorder: (next: T[]) => void
): DragReorderApi {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);

  // Refs mirror state so handlers never close over stale values.
  const stateRef = useRef({ dragId: null as string | null, overId: null as string | null });
  const armedRef = useRef<string | null>(null);
  const idsRef = useRef(ids);
  useEffect(() => {
    idsRef.current = ids;
  }, [ids]);

  const finish = useCallback(() => {
    armedRef.current = null;
    stateRef.current.dragId = null;
    stateRef.current.overId = null;
    setArmedId(null);
    setDragId(null);
    setOverId(null);
  }, []);

  const move = useCallback(
    (from: string, to: string) => {
      const cur = idsRef.current;
      const fi = cur.indexOf(from as T);
      const ti = cur.indexOf(to as T);
      if (fi < 0 || ti < 0 || fi === ti) return;
      const next = cur.slice();
      next.splice(fi, 1);
      next.splice(ti, 0, from as T);
      onReorder(next);
    },
    [onReorder]
  );

  const itemProps = useCallback(
    (id: string) => ({
      draggable: armedId === id,
      onDragStart(e: DragEvent) {
        e.dataTransfer.effectAllowed = "move";
        try {
          e.dataTransfer.setData("text/plain", id);
        } catch {
          /* older browsers */
        }
        stateRef.current.dragId = id;
        stateRef.current.overId = id;
        setDragId(id);
        setOverId(id);
      },
      onDragOver(e: DragEvent) {
        if (!stateRef.current.dragId) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (stateRef.current.overId !== id) {
          stateRef.current.overId = id;
          setOverId(id);
        }
      },
      onDrop(e: DragEvent) {
        e.preventDefault();
        const from =
          stateRef.current.dragId ??
          ((e.dataTransfer.getData("text/plain") as string) || null);
        if (from && from !== id) move(from, id);
        finish();
      },
      onDragEnd: finish,
    }),
    [armedId, finish, move]
  );

  const handleProps = useCallback((id: string) => ({
    onPointerDown() {
      armedRef.current = id;
      setArmedId(id);
    },
    onPointerUp() {
      if (armedRef.current === id) {
        armedRef.current = null;
        setArmedId(null);
      }
    },
  }), []);

  return {
    itemProps,
    handleProps,
    isDragging: (id) => dragId === id,
    isOver: (id) => dragId !== null && overId === id && dragId !== id,
    dragging: dragId,
  };
}

/** The visible grip that arms + signals dragging for an item. */
export function DragHandle({
  handleProps,
  className,
  label = "Drag to reorder",
}: {
  handleProps: { onPointerDown: (e: ReactPointerEvent) => void; onPointerUp: () => void };
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...handleProps}
      className={
        "cursor-grab touch-none rounded-md p-1 text-slate-600 transition hover:bg-slate-800 hover:text-slate-300 active:cursor-grabbing " +
        (className ?? "")
      }
    >
      <GripVertical className="h-3.5 w-3.5" />
    </button>
  );
}

/** Visual ring applied to a drop target while a drag hovers it. */
export const DROP_TARGET_RING = "rounded-xl outline outline-2 outline-offset-2 outline-indigo-500/70";
