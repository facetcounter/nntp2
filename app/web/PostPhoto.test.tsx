import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { api } from "./api.ts";
import { drawFrame, drawLook, openPicture, renderPhoto } from "./photoDraw.ts";
import { PostPhoto } from "./PostPhoto.tsx";
import { jpeg, serve, show, signed } from "./testing.tsx";

vi.mock("./api.ts");
vi.mock("./photoDraw.ts");

const PICTURE = { bitmap: {} as CanvasImageSource, width: 400, height: 200 };

beforeEach(() => {
  serve();
  vi.mocked(openPicture).mockResolvedValue(PICTURE);
  vi.mocked(renderPhoto).mockResolvedValue(new Blob(["a square"], { type: "image/jpeg" }));
});

/** The box with a picture chosen. */
async function chosen() {
  const page = show(<PostPhoto />);
  const input = page.container.querySelector<HTMLInputElement>("input[type=file]")!;
  await page.user.upload(input, jpeg());
  await screen.findByRole("slider", { name: "Position the photo" });
  return page;
}

test("before a picture is chosen there is only the button that chooses one", () => {
  show(<PostPhoto />);
  expect(screen.getByRole("heading", { name: "New photo" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Choose a photo" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Post" })).toBeNull();
  expect(screen.queryByRole("slider", { name: "Position the photo" })).toBeNull();
});

test("a chosen picture shows in its frame, with the zoom, the looks, its words and the button", async () => {
  await chosen();
  const frame = screen.getByRole("slider", { name: "Position the photo" });
  expect(frame.tabIndex).toBe(0);
  expect(frame.getAttribute("aria-valuetext")).toBe("50 percent across, 50 percent down");
  expect(document.getElementById(frame.getAttribute("aria-describedby")!)?.textContent).toMatch(/arrow keys/);
  expect(screen.getByRole("slider", { name: "Zoom" })).toMatchObject({ min: "1", max: "3", value: "1" });
  const looks = within(screen.getByRole("group", { name: "Look" })).getAllByRole("radio");
  expect(looks.map((look) => look.closest("label")!.textContent)).toEqual([
    "None",
    "Faded",
    "Sepia",
    "Mono",
    "Warm",
    "Cool",
    "Crossed",
  ]);
  expect(screen.getByRole<HTMLInputElement>("radio", { name: "None" }).checked).toBe(true);
  expect(screen.queryByRole("textbox", { name: "Alt text" })).toBeNull();
  expect(screen.getByRole("button", { name: "Provide alt text" })).toBeDefined();
  expect(screen.getByRole("textbox", { name: "Caption" })).toBeDefined();
  expect(screen.getByText("280 characters left. #tags work.")).toBeDefined();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Post" }).disabled).toBe(false);
  expect(screen.getByRole("button", { name: "Choose another photo" })).toBeDefined();
  expect(drawFrame).toHaveBeenLastCalledWith(expect.anything(), PICTURE, { x: 0.5, y: 0.5, zoom: 1 }, "none");
  // One small square for each look.
  expect(new Set(vi.mocked(drawLook).mock.calls.map((call) => call[3])).size).toBe(7);
});

test("the arrow keys, the slider and a drag move what the frame shows, and a look shows at once", async () => {
  const { user } = await chosen();
  const frame = screen.getByRole("slider", { name: "Position the photo" });
  const shown = () => vi.mocked(drawFrame).mock.lastCall!.slice(2);
  frame.focus();
  await user.keyboard("{ArrowLeft}");
  expect(shown()).toEqual([{ x: 0.525, y: 0.5, zoom: 1 }, "none"]);
  expect(frame.getAttribute("aria-valuetext"), "it is read out where the square is now").toBe(
    "53 percent across, 50 percent down",
  );

  fireEvent.change(screen.getByRole("slider", { name: "Zoom" }), { target: { value: "2" } });
  expect(shown()).toEqual([{ x: 0.525, y: 0.5, zoom: 2 }, "none"]);

  await user.click(screen.getByRole("radio", { name: "Sepia" }));
  expect(shown()).toEqual([{ x: 0.525, y: 0.5, zoom: 2 }, "sepia"]);
  expect(renderPhoto, "nothing is made until the user posts").not.toHaveBeenCalled();

  fireEvent.pointerDown(frame, { clientX: 100, clientY: 100 });
  fireEvent.pointerMove(frame, { clientX: 136, clientY: 100 });
  fireEvent.pointerUp(frame);
  // The page of the tests has no layout, so the square counts as its 360 pixels: 36 of them are a tenth of its side.
  expect(shown()[0]).toMatchObject({ x: 0.5, zoom: 2 });
  fireEvent.pointerMove(frame, { clientX: 300, clientY: 100 });
  expect(shown()[0], "let go, it no longer follows").toMatchObject({ x: 0.5 });
});

test("a caption that is too long says so beside the box, and cannot be posted", async () => {
  await chosen();
  const caption = screen.getByRole("textbox", { name: "Caption" });
  fireEvent.change(caption, { target: { value: "a".repeat(281) } });
  expect(screen.getByRole("alert").textContent).toBe("A caption has at most 280 characters.");
  expect(caption.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Post" }).disabled).toBe(true);
  fireEvent.change(caption, { target: { value: "a".repeat(270) } });
  expect(screen.getByText("10 characters left. #tags work.")).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("posting sends the square with its words, and leaves the box as it started", async () => {
  vi.mocked(api.photo).mockResolvedValue(signed());
  const { user } = await chosen();
  await user.click(screen.getByRole("button", { name: "Provide alt text" }));
  await user.type(screen.getByRole("textbox", { name: "Alt text" }), "two loaves");
  await user.type(screen.getByRole("textbox", { name: "Caption" }), "Proving overnight #bread");
  await user.click(screen.getByRole("radio", { name: "Mono" }));
  await user.click(screen.getByRole("button", { name: "Post" }));
  await waitFor(() =>
    expect(api.photo).toHaveBeenCalledWith({
      image: { data: btoa("a square"), alt: "two loaves" },
      caption: "Proving overnight #bread",
    }),
  );
  expect(renderPhoto).toHaveBeenCalledWith(PICTURE, { x: 0.5, y: 0.5, zoom: 1 }, "mono");
  await screen.findByRole("button", { name: "Choose a photo" });
  expect(screen.queryByRole("slider", { name: "Position the photo" })).toBeNull();
});

test("a file that is no picture is said to be none", async () => {
  vi.mocked(openPicture).mockRejectedValue(new Error("no"));
  const { user, container } = show(<PostPhoto />);
  await user.upload(container.querySelector<HTMLInputElement>("input[type=file]")!, jpeg());
  await screen.findByText("That is not a JPEG, PNG, GIF or WebP image.");
  expect(screen.queryByRole("button", { name: "Post" })).toBeNull();
});
