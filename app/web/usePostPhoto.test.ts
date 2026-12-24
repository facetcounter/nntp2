import { act, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { openPicture, renderPhoto } from "./photoDraw.ts";
import { jpeg, run, signed } from "./testing.tsx";
import { usePostPhoto } from "./usePostPhoto.ts";

vi.mock("./api.ts");
vi.mock("./photoDraw.ts");

const PICTURE = { bitmap: {} as CanvasImageSource, width: 400, height: 200 };
const gif = () => new File([new TextEncoder().encode("GIF89a and the rest")], "loaf.gif", { type: "image/gif" });

beforeEach(() => {
  vi.mocked(openPicture).mockResolvedValue(PICTURE);
  vi.mocked(renderPhoto).mockResolvedValue(new Blob(["a square"], { type: "image/jpeg" }));
});

test("there is nothing to post until a picture is chosen, and then no words are needed", async () => {
  const { result } = run(() => usePostPhoto());
  expect(result.current).toMatchObject({ picture: undefined, canSend: false, left: 280, moves: false });
  act(() => result.current.setCaption("Proving overnight"));
  expect(result.current.canSend).toBe(false);
  await act(() => result.current.choose(jpeg()));
  expect(result.current).toMatchObject({ picture: PICTURE, canSend: true, unreadable: false, look: "none" });
  act(() => result.current.setCaption(""));
  expect(result.current.canSend).toBe(true);
});

test("a file that is no picture is said to be none, and one that was chosen before stays", async () => {
  const { result } = run(() => usePostPhoto());
  await act(() => result.current.choose(jpeg()));
  vi.mocked(openPicture).mockRejectedValue(new Error("not a picture"));
  await act(() => result.current.choose(jpeg()));
  expect(result.current).toMatchObject({ picture: PICTURE, unreadable: true });
  vi.mocked(openPicture).mockResolvedValue(PICTURE);
  await act(() => result.current.choose(gif()));
  expect(result.current).toMatchObject({ unreadable: false, moves: true });
});

test("another picture starts again in the middle with no look, and keeps the words", async () => {
  const { result } = run(() => usePostPhoto());
  await act(() => result.current.choose(jpeg()));
  act(() => result.current.setLook("sepia"));
  act(() => result.current.frame.setZoom(2));
  act(() => result.current.setCaption("Proving overnight"));
  await act(() => result.current.choose(jpeg()));
  expect(result.current).toMatchObject({ look: "none", caption: "Proving overnight" });
  expect(result.current.frame.crop).toEqual({ x: 0.5, y: 0.5, zoom: 1 });
});

test("a caption counts down, and one that is too long or two paragraphs stops the post", async () => {
  const { result } = run(() => usePostPhoto());
  await act(() => result.current.choose(jpeg()));
  act(() => result.current.setCaption(`  ${"é".repeat(270)} `));
  expect(result.current).toMatchObject({ left: 10, problem: undefined, canSend: true });
  act(() => result.current.setCaption("é".repeat(281)));
  expect(result.current).toMatchObject({ left: -1, canSend: false });
  expect(result.current.problem).toMatch(/at most 280/);
  act(() => result.current.setCaption("one\n\ntwo"));
  expect(result.current.problem).toMatch(/one paragraph/);
  expect(result.current.canSend).toBe(false);
});

test("posting makes the square with its look and sends that, and then the box is empty", async () => {
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.photo>>>();
  vi.mocked(api.photo).mockReturnValue(answer.promise);
  const { result } = run(() => usePostPhoto());
  await act(() => result.current.choose(jpeg()));
  act(() => result.current.setLook("sepia"));
  act(() => result.current.frame.setZoom(2));
  act(() => result.current.setAlt("two loaves"));
  act(() => result.current.setCaption("Proving overnight #bread"));
  act(() => result.current.send());
  await waitFor(() => expect(api.photo).toHaveBeenCalledTimes(1));
  expect(renderPhoto).toHaveBeenCalledWith(PICTURE, { x: 0.5, y: 0.5, zoom: 2 }, "sepia");
  expect(api.photo).toHaveBeenCalledWith({
    image: { data: btoa("a square"), alt: "two loaves" },
    caption: "Proving overnight #bread",
  });
  expect(result.current).toMatchObject({ saving: true, canSend: false });
  expect(result.current.caption, "it is kept until it is saved").toBe("Proving overnight #bread");

  await act(async () => {
    answer.resolve(signed());
    await answer.promise;
  });
  await waitFor(() => expect(result.current.saving).toBe(false));
  expect(result.current).toMatchObject({ picture: undefined, look: "none", alt: "", caption: "", canSend: false });
});

test("a photo that could not be saved keeps its picture and its words, and says why", async () => {
  vi.mocked(api.photo).mockRejectedValue(new Error("a photo is square"));
  const { result } = run(() => usePostPhoto());
  await act(() => result.current.choose(jpeg()));
  act(() => result.current.setCaption("Proving"));
  act(() => result.current.send());
  await waitFor(() => expect(result.current.error?.message).toBe("a photo is square"));
  expect(result.current).toMatchObject({ picture: PICTURE, caption: "Proving", saving: false });
});
