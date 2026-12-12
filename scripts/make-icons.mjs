// Build the Home Screen icons from the worm in public/worm_icon.ico.
//
//   node scripts/make-icons.mjs
//
// Writes public/icons/: icon-192.png and icon-512.png (the manifest's "any"),
// icon-maskable-512.png (Android crops it to a circle or squircle, so the worm
// sits inside the middle 70%), and apple-touch-icon.png (180, iOS).
//
// Every icon is on a solid white ground: iOS fills a transparent icon with
// black. The only art is the 256px PNG inside the .ico, so the 512s are
// upscaled; swap in a bigger source here if one turns up.
// Uses the installed Chrome (playwright-core downloads no browser).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "icons");
const BACKGROUND = "#ffffff"; // --paper in the modern style

// An .ico is a 6-byte header then 16-byte entries; this one holds a single
// PNG, whose size and offset are at bytes 8 and 12 of the first entry.
const ico = readFileSync(join(ROOT, "public", "worm_icon.ico"));
const size = ico.readUInt32LE(6 + 8);
const offset = ico.readUInt32LE(6 + 12);
const worm = ico.subarray(offset, offset + size).toString("base64");

// [file, edge in px, share of the edge the worm fills]
const ICONS = [
  ["icon-192.png", 192, 0.84],
  ["icon-512.png", 512, 0.84],
  ["icon-maskable-512.png", 512, 0.66],
  ["apple-touch-icon.png", 180, 0.8],
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const [file, edge, fill] of ICONS) {
    const page = await browser.newPage({ viewport: { width: edge, height: edge } });
    await page.setContent(`
      <body style="margin:0;width:${edge}px;height:${edge}px;background:${BACKGROUND};
                   display:flex;align-items:center;justify-content:center">
        <img src="data:image/png;base64,${worm}"
             style="width:${Math.round(edge * fill)}px;height:auto">
      </body>`);
    await page.locator("img").evaluate((img) => img.decode());
    writeFileSync(join(OUT, file), await page.screenshot({ type: "png" }));
    await page.close();
    console.log(`public/icons/${file}`);
  }
} finally {
  await browser.close();
}
