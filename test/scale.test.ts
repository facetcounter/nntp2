import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { cleanImage, ImageError, imageKind, imageSize } from "../src/image.ts";
import { scaleImage } from "../src/own/scale.ts";
import { paddedFileSize } from "../src/seal.ts";
import { tempDir } from "./helpers.ts";
import { IMAGES, SVG, TAGGED } from "./images.ts";
import { bytesOf, colorAt, noise } from "./pictures.ts";

const large = {
  jpg: () => bytesOf(noise(1600, 1200).jpeg({ quality: 95 })),
  png: () => bytesOf(noise(1600, 1200).png()),
  gif: () => bytesOf(noise(1200, 1000).gif()),
  webp: () => bytesOf(noise(1600, 1200).webp({ quality: 95 })),
};

for (const [kind, make] of Object.entries(large)) {
  test(`a ${kind} over the limit becomes a JPEG just under it`, async () => {
    const raw = await make();
    assert.equal(imageKind(raw), kind);
    for (const limit of [500_000, 1_000_000]) {
      assert.ok(raw.length > limit, `the ${kind} is ${raw.length} bytes`);
      const scaled = await scaleImage(raw, limit);
      assert.equal(imageKind(scaled), "jpg");
      assert.ok(scaled.length <= limit, `${scaled.length} bytes`);
      assert.equal(paddedFileSize(scaled.length), paddedFileSize(limit), "it is sealed in as many bytes as the limit");
      assert.ok(imageSize(scaled).width <= imageSize(raw).width);
      assert.ok((await cleanImage(scaled)).bytes.length <= limit);
    }
  });
}

test("a JPEG over a larger limit fits that one", async () => {
  const raw = await bytesOf(noise(3000, 2400).jpeg({ quality: 95 }));
  const scaled = await scaleImage(raw, 2_000_000);
  assert.ok(raw.length > 2_000_000 && scaled.length <= 2_000_000);
  assert.equal(paddedFileSize(scaled.length), paddedFileSize(2_000_000));
});

test("the smallest limit, which leaves hardly any room under it, still gives a picture that fits", async () => {
  const scaled = await scaleImage(await large.jpg(), 262_144);
  assert.ok(scaled.length <= 262_144 && scaled.length > 200_000, `${scaled.length} bytes`);
});

test("a picture that its rotation turns comes out upright, with no metadata", async () => {
  // Stored on its side: turned a quarter to the right, its left edge is its top.
  const upright = await noise(1200, 1600, [255, 0, 0]).png().toBuffer();
  const raw = await bytesOf(sharp(upright).rotate(-90).withMetadata({ orientation: 6 }).jpeg({ quality: 95 }));
  assert.deepEqual(imageSize(raw), { width: 1600, height: 1200 });
  const scaled = await scaleImage(raw, 500_000);
  const { width, height } = imageSize(scaled);
  assert.ok(height > width, `${width} by ${height}`);
  const { orientation, exif, icc, xmp } = await sharp(scaled).metadata();
  assert.deepEqual([orientation, exif, icc, xmp], [undefined, undefined, undefined, undefined]);
  const [red, green] = await colorAt(scaled, { left: 0, top: 0, width, height: 20 });
  assert.ok(red! > 230 && green! < 25, "its red top is at the top");
});

test("the clear parts of a picture become white", async () => {
  const clear = { width: 1600, height: 1200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } as const;
  const picture = await noise(1600, 600).png().toBuffer();
  const raw = await bytesOf(
    sharp({ create: clear })
      .composite([{ input: picture, top: 600, left: 0 }])
      .png(),
  );
  const scaled = await scaleImage(raw, 500_000);
  const top = await colorAt(scaled, { left: 0, top: 0, width: 50, height: 50 });
  assert.ok(top.every((mean) => mean > 250));
});

test("a picture is never made larger than it was", async () => {
  // Tall enough in bytes to need this, and nearly nothing as a JPEG.
  const raw = await bytesOf(
    sharp({ create: { width: 700, height: 700, channels: 3, background: "#808080" } }).png({ compressionLevel: 0 }),
  );
  assert.ok(raw.length > 500_000);
  assert.deepEqual(imageSize(await scaleImage(raw, 500_000)), { width: 700, height: 700 });
});

test("the same picture gives the same bytes each time", async () => {
  const raw = await large.jpg();
  assert.deepEqual(await scaleImage(raw, 500_000), await scaleImage(raw, 500_000));
});

test("the small images of a camera and an editor are read", async () => {
  for (const image of [...Object.values(IMAGES), ...Object.values(TAGGED).map((t) => t.raw)]) {
    assert.equal(imageKind(await scaleImage(image, 500_000)), "jpg");
  }
});

test("a file that is no image, or is cut off, is refused", async () => {
  const raw = await large.jpg();
  for (const bytes of [new Uint8Array(), new TextEncoder().encode("hello"), SVG, raw.slice(0, 5000)]) {
    await assert.rejects(scaleImage(bytes, 500_000), ImageError);
  }
});

test("the pixels of a large WebP are never written to a temporary file", async () => {
  // 109 MB of pixels. The library writes those of a WebP over 100 MB to a file, unless it is told not to.
  const block = await noise(900, 900).png().toBuffer();
  const plain = sharp({ create: { width: 7000, height: 5200, channels: 3, background: "#335577" } });
  const picture = await bytesOf(plain.composite([{ input: block, left: 0, top: 0 }]).webp({ quality: 90 }));
  assert.ok(picture.length > 500_000);
  const dir = tempDir("pictures");
  const file = path.join(dir, "large.webp");
  fs.writeFileSync(file, picture);
  // In a process of its own, because the library reads its settings once. With no such directory a file cannot be made.
  const missing = path.join(dir, "missing");
  const script = `
    import fs from "node:fs";
    const { scaleImage } = await import(${JSON.stringify(new URL("../src/own/scale.ts", import.meta.url).href)});
    const scaled = await scaleImage(new Uint8Array(fs.readFileSync(${JSON.stringify(file)})), 500_000);
    console.log(scaled.length <= 500_000);
  `;
  const scaled = (more: Record<string, string>) =>
    spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      // The test's own process has set the limit by now, so it is taken out here.
      env: { ...process.env, VIPS_DISC_THRESHOLD: undefined, TMPDIR: missing, TMP: missing, TEMP: missing, ...more },
      encoding: "utf8",
    });
  const { status, stdout, stderr } = scaled({});
  assert.deepEqual([status, stdout.trim()], [0, "true"], stderr);
  assert.match(scaled({ VIPS_DISC_THRESHOLD: "100m" }).stderr, /ImageError/, "with the library's own limit it fails");
});
