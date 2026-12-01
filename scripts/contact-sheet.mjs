#!/usr/bin/env node
/**
 * 挑圖用：把一個資料夾的照片排成編號縮圖拼版。
 *
 *   node scripts/contact-sheet.mjs public/assets/photos /tmp/sheets
 *
 * 每張圖左上角是編號，對照 `索引/index.txt`（編號 + TAB + 檔名）。
 * 純暫存工具，產物不要進版控。
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const dir = process.argv[2];
const out = process.argv[3] ?? '/tmp/sheets';
const perSheet = 60;
const cols = 6;
const cell = 260;

const files = fs
  .readdirSync(dir)
  .filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
  .sort((a, b) => Number.parseInt(b) - Number.parseInt(a));

fs.mkdirSync(out, { recursive: true });
const index = [];

for (let s = 0; s * perSheet < files.length; s++) {
  const chunk = files.slice(s * perSheet, (s + 1) * perSheet);
  const rows = Math.ceil(chunk.length / cols);
  const canvas = sharp({
    create: {
      width: cols * cell,
      height: rows * cell,
      channels: 3,
      background: { r: 17, g: 17, b: 17 },
    },
  });
  const composites = [];

  for (const [i, file] of chunk.entries()) {
    const n = s * perSheet + i + 1;
    index.push(`${n}\t${file}`);
    const buf = await sharp(path.join(dir, file))
      .resize(cell, cell, { fit: 'contain', background: '#111' })
      .jpeg({ quality: 70 })
      .toBuffer();
    const label = Buffer.from(
      `<svg width="${cell}" height="${cell}"><rect x="4" y="4" width="${String(n).length * 14 + 14}" height="28" rx="4" fill="#000" opacity=".75"/><text x="11" y="24" font-family="monospace" font-size="20" fill="#fff">${n}</text></svg>`,
    );
    composites.push(
      { input: buf, left: (i % cols) * cell, top: Math.floor(i / cols) * cell },
      { input: label, left: (i % cols) * cell, top: Math.floor(i / cols) * cell },
    );
  }

  await canvas
    .composite(composites)
    .jpeg({ quality: 72 })
    .toFile(`${out}/sheet-${s + 1}.jpg`);
  console.log(`✓ ${out}/sheet-${s + 1}.jpg（${chunk.length} 張）`);
}

fs.writeFileSync(`${out}/index.txt`, `${index.join('\n')}\n`);
console.log(`共 ${files.length} 張`);
