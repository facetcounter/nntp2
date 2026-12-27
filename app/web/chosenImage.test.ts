import { describe, expect, test, vi } from "vitest";
import { MAX_IMAGE_BYTES } from "../../src/image.ts";
import { choose, shrink, toBase64 } from "./chosenImage.ts";
import { jpeg } from "./testing.tsx";

vi.mock("./api.ts");

describe("choosing", () => {
  test("an image that can be posted has no problem and no description yet", async () => {
    const file = jpeg();
    const image = await choose(file);
    expect(image).toEqual({ id: image.id, file, alt: "" });
    expect((await choose(file)).id, "the same file again is another image").not.toBe(image.id);
  });

  test("what a file is comes from its bytes, not its name", async () => {
    const text = new File(["not a picture"], "photo.jpg", { type: "image/jpeg" });
    expect((await choose(text)).problem).toBe("not an image");
    expect((await choose(new Blob([]))).problem).toBe("not an image");
  });

  test("an image may be as large as the limit and no larger", async () => {
    expect((await choose(jpeg(MAX_IMAGE_BYTES))).problem).toBeUndefined();
    expect((await choose(jpeg(MAX_IMAGE_BYTES + 1))).problem).toBe("too large");
  });
});

test("a smaller image has a white ground under what is clear in it", async () => {
  // jsdom cannot draw. This keeps what is drawn, in order, and with which colour.
  const drawn: unknown[][] = [];
  const context = {
    fillStyle: "#000",
    fillRect: (...at: number[]) => drawn.push([context.fillStyle, ...at]),
    drawImage: (_: unknown, ...at: number[]) => drawn.push(["picture", ...at]),
  };
  vi.stubGlobal("createImageBitmap", () => Promise.resolve({ width: 5120, height: 2560 }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as RenderingContext);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(jpeg()));
  await shrink(jpeg());
  expect(drawn).toEqual([
    ["#fff", 0, 0, 2560, 1280],
    ["picture", 0, 0, 2560, 1280],
  ]);
});

test("the bytes of a file in base64", async () => {
  expect(await toBase64(new Blob([new Uint8Array([0, 255, 128])]))).toBe("AP+A");
  expect(await toBase64(new Blob([]))).toBe("");
});
