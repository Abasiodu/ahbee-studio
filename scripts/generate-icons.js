import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const input = 'public/ahbee new logo.jpg';
const bgColor = { r: 30, g: 58, b: 138, alpha: 1 };
const iconsDir = 'public/icons';

async function generate() {
  fs.mkdirSync(iconsDir, { recursive: true });

  // 192x192 PNG (any purpose)
  await sharp(input)
    .resize(192, 192, { fit: 'contain', background: bgColor })
    .png()
    .toFile(path.join(iconsDir, 'icon-192.png'));
  console.log('Created icon-192.png');

  // 512x512 PNG (any purpose)
  await sharp(input)
    .resize(512, 512, { fit: 'contain', background: bgColor })
    .png()
    .toFile(path.join(iconsDir, 'icon-512.png'));
  console.log('Created icon-512.png');

  // 180x180 PNG (Apple touch icon)
  await sharp(input)
    .resize(180, 180, { fit: 'contain', background: bgColor })
    .png()
    .toFile(path.join(iconsDir, 'apple-touch-icon-180.png'));
  console.log('Created apple-touch-icon-180.png');

  // 512x512 maskable PNG (logo in 80% safe zone on bg)
  const maskableSize = 512;
  const safeZone = Math.round(maskableSize * 0.8); // 410
  const offset = Math.round((maskableSize - safeZone) / 2); // 51
  await sharp({
    create: {
      width: maskableSize,
      height: maskableSize,
      channels: 4,
      background: bgColor,
    },
  })
    .composite([{
      input,
      top: offset,
      left: offset,
      width: safeZone,
      height: safeZone,
      blend: 'over',
    }])
    .png()
    .toFile(path.join(iconsDir, 'icon-maskable-512.png'));
  console.log('Created icon-maskable-512.png');

  console.log('All PNG icons generated successfully');
}

generate().catch((err) => {
  console.error(err);
  process.exit(1);
});
