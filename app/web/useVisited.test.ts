import { expect, test } from "vitest";
import { renderHook } from "@testing-library/react";
import { useVisited } from "./useVisited.ts";

interface Props {
  readonly now?: string;
}

test("it keeps everything that was open, once each, and is empty before that", () => {
  const { result, rerender } = renderHook(({ now }: Props) => useVisited(now), { initialProps: {} });
  const seen = (props: Props) => {
    rerender(props);
    return result.current;
  };
  expect(result.current).toEqual([]);
  expect(seen({ now: "a" })).toEqual(["a"]);
  expect(seen({ now: "b" })).toEqual(["a", "b"]);
  expect(seen({ now: "a" })).toEqual(["a", "b"]);
  expect(seen({})).toEqual(["a", "b"]);
});
