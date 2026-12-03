import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const svgPath = path.join(root, 'public/favicon.svg');
const outDir = path.join(root, 'public/icons');
const svg = await fs.readFile(svgPath);
await fs.mkdir(outDir, { recursive: true });

const sizes = [192, 512];
for (const size of sizes) {
  await sharp(svg)
    .resize(size, size)
    .png()
    .toFile(path.join(outDir, `icon-${size}.png`));
}

// Maskable icon: extra safe-zone padding around the artwork.
const inner = await sharp(svg).resize(360, 360).png().toBuffer();
await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: { r: 11, g: 11, b: 15, alpha: 1 },
  },
})
  .composite([{ input: inner, left: 76, top: 76 }])
  .png()
  .toFile(path.join(outDir, 'icon-maskable-512.png'));

await sharp(svg).resize(180, 180).png().toFile(path.join(root, 'public/apple-touch-icon.png'));

console.log('Icons generated in public/icons');
