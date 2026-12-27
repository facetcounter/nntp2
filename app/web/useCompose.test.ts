import { act, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { jpeg, run, signed } from "./testing.tsx";
import { useCompose } from "./useCompose.ts";

vi.mock("./api.ts");

function start() {
  const onPosted = vi.fn();
  const { result } = run(() => useCompose(onPosted));
  return { result, onPosted };
}
const image = (id: number, alt = "") => ({ id, file: jpeg(), alt });

test("there is something to send once there is text or an image, and no title is enough", () => {
  const { result } = start();
  expect(result.current.canSend).toBe(false);
  act(() => result.current.setTitle("Cats"));
  act(() => result.current.setText("  \n"));
  expect(result.current.canSend).toBe(false);
  act(() => result.current.setText("Hello"));
  expect(result.current.canSend).toBe(true);
  act(() => result.current.setText(""));
  act(() => result.current.addImage(image(1)));
  expect(result.current.canSend).toBe(true);
});

test("an image is changed or dropped alone, and one with a problem stops the post", () => {
  const { result } = start();
  for (const id of [1, 2, 3]) act(() => result.current.addImage(image(id)));
  act(() => result.current.changeImage({ ...image(2, "A cat"), problem: "too large" }));
  expect(result.current.images.map((i) => [i.id, i.alt])).toEqual([
    [1, ""],
    [2, "A cat"],
    [3, ""],
  ]);
  expect(result.current.canSend).toBe(false);
  act(() => result.current.dropImage(2));
  expect(result.current.images.map((i) => i.id)).toEqual([1, 3]);
  expect(result.current.canSend).toBe(true);
});

test("nothing more is sent while it is saved, and then it is empty", async () => {
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.post>>>();
  vi.mocked(api.post).mockReturnValue(answer.promise);
  const { result, onPosted } = start();
  act(() => result.current.setTitle("Cats"));
  act(() => result.current.setText("Hello"));
  act(() => result.current.addImage(image(1, "A cat")));
  act(() => result.current.send());
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  expect(api.post).toHaveBeenCalledWith({
    title: "Cats",
    text: "Hello",
    images: [{ data: expect.any(String) as string, alt: "A cat" }],
  });
  expect(result.current).toMatchObject({ canSend: false, saving: true });
  expect(result.current.text, "it is kept until it is saved").toBe("Hello");
  expect(onPosted).not.toHaveBeenCalled();

  answer.resolve(signed());
  await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
  const { title, text, images } = result.current;
  expect({ title, text, images }).toEqual({ title: "", text: "", images: [] });
  await waitFor(() => expect(result.current.saving).toBe(false));
});

test("two presses before the page is drawn again send one post, and a refused one can be sent again", async () => {
  vi.mocked(api.post).mockRejectedValueOnce(new Error("the disk is full")).mockResolvedValue(signed());
  const { result, onPosted } = start();
  act(() => result.current.setText("Hello"));
  const twice = () =>
    act(() => {
      result.current.send();
      result.current.send();
    });
  twice();
  await waitFor(() => expect(result.current.error?.message).toBe("the disk is full"));
  await waitFor(() => expect(result.current.saving).toBe(false));
  expect(api.post).toHaveBeenCalledTimes(1);
  twice();
  await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(result.current.saving).toBe(false));
  expect(api.post).toHaveBeenCalledTimes(2);
  act(() => result.current.setText("Again"));
  twice();
  await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(2));
  expect(api.post).toHaveBeenCalledTimes(3);
});

test("an image whose file was still being read when the post was sent stays", async () => {
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof api.post>>>();
  vi.mocked(api.post).mockReturnValue(answer.promise);
  const { result, onPosted } = start();
  act(() => result.current.addImage(image(1)));
  act(() => result.current.send());
  act(() => result.current.addImage(image(2)));
  answer.resolve(signed());
  await waitFor(() => expect(onPosted).toHaveBeenCalledTimes(1));
  expect(result.current.images.map((i) => i.id)).toEqual([2]);
});

test("a post that is refused is kept, with the error, and an empty title is not sent", async () => {
  vi.mocked(api.post).mockRejectedValue(new Error("the disk is full"));
  const { result, onPosted } = start();
  act(() => result.current.setTitle(" "));
  act(() => result.current.setText("Hello"));
  act(() => result.current.send());
  await waitFor(() => expect(result.current.error?.message).toBe("the disk is full"));
  expect(api.post).toHaveBeenCalledExactlyOnceWith({ text: "Hello", images: [] });
  expect(result.current.text).toBe("Hello");
  await waitFor(() => expect(result.current).toMatchObject({ canSend: true, saving: false }));
  expect(onPosted).not.toHaveBeenCalled();
});
