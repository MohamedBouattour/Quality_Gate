import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { usePersistedState } from "../hooks";

const KEY = "test:persisted";

beforeEach(() => {
  localStorage.clear();
});

describe("usePersistedState", () => {
  it("returns the initial value when storage is empty", () => {
    const { result } = renderHook(() => usePersistedState(KEY, 42));
    expect(result.current[0]).toBe(42);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("persists updates to localStorage", () => {
    const { result } = renderHook(() => usePersistedState(KEY, 42));
    act(() => result.current[1](7));
    expect(result.current[0]).toBe(7);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "")).toBe(7);
  });

  it("supports updater functions", () => {
    const { result } = renderHook(() => usePersistedState<number>(KEY, 1));
    act(() => result.current[1]((prev) => prev + 1));
    expect(result.current[0]).toBe(2);
  });

  it("loads a previously persisted value on mount", () => {
    localStorage.setItem(KEY, JSON.stringify("saved"));
    const { result } = renderHook(() => usePersistedState(KEY, "initial"));
    expect(result.current[0]).toBe("saved");
  });

  it("falls back to the initial value on corrupted storage", () => {
    localStorage.setItem(KEY, "{not json");
    const { result } = renderHook(() => usePersistedState(KEY, "fallback"));
    expect(result.current[0]).toBe("fallback");
  });
});
