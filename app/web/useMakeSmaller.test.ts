import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { type ChosenImage, shrink } from "./chosenImage.ts";
import { jpeg, run } from "./testing.tsx";
import { useMakeSmaller } from "./useMakeSmaller.ts";

vi.mock("./api.ts");
// jsdom cannot draw. Images.test.tsx tests how small it gets.
vi.mock("./chosenImage.ts");

const large: ChosenImage = { id: 7, file: jpeg(), alt: "A view", problem: "too large" };

function start() {
  const onChange = vi.fn<(image: ChosenImage) => void>();
  const { result } = run(() => useMakeSmaller(large, onChange));
  return { result, onChange };
}

test("the smaller image takes the place of the large one, with its description and no problem", async () => {
  const file = jpeg(3);
  vi.mocked(shrink).mockResolvedValue(file);
  const { result, onChange } = start();
  act(() => result.current.makeSmaller());
  await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith({ id: 7, file, alt: "A view" }));
  expect(shrink).toHaveBeenCalledExactlyOnceWith(large.file);
  expect(result.current.failed).toBe(false);
});

test("a description typed while it is made smaller stays", async () => {
  const answer = Promise.withResolvers<Blob>();
  vi.mocked(shrink).mockReturnValue(answer.promise);
  let image = large;
  const onChange = vi.fn<(image: ChosenImage) => void>();
  const { result, rerender } = run(() => useMakeSmaller(image, onChange));
  act(() => result.current.makeSmaller());
  image = { ...large, alt: "A view of the sea" };
  rerender();
  const file = jpeg(3);
  answer.resolve(file);
  await waitFor(() => expect(onChange).toHaveBeenCalledExactlyOnceWith({ id: 7, file, alt: "A view of the sea" }));
});

test("a failure is said, and changes nothing", async () => {
  vi.mocked(shrink).mockRejectedValue(new Error("bad picture"));
  const { result, onChange } = start();
  expect(result.current.failed).toBe(false);
  act(() => result.current.makeSmaller());
  await waitFor(() => expect(result.current.failed).toBe(true));
  expect(onChange).not.toHaveBeenCalled();
});
