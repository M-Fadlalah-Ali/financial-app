/**
 * يولّد أيقونات التطبيق (PWA + أندرويد) بصيغة PNG بلا أي اعتماد خارجي،
 * باستخدام zlib المدمج في Node فقط.
 *
 * التشغيل:
 *   node scripts/make-icons.mjs            // أيقونات الويب في public/
 *   node scripts/make-icons.mjs --android  // ومعه أيقونات أندرويد وشاشة البداية
 *
 * الهوية: خلفية داكنة (#111111) + ثلاثة أعمدة صاعدة بيضاء (رمز النمو المالي).
 */

import { deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const BRAND = { bg: [0x11, 0x11, 0x11, 255], fg: [0xff, 0xff, 0xff, 255] };

// ---------------------------------------------------------------------------
// ترميز PNG
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // بلا مرشّح
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // بت لكل قناة
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writePng(path, width, height, rgba) {
  mkdirSync(dirname(path), { recursive: true });
  const data = encodePng(width, height, rgba);
  writeFileSync(path, data);
  return data.length;
}

// ---------------------------------------------------------------------------
// الرسم: إحداثيات معيارية 0..1 مع تجزئة عيّنات لتلطيف الحواف
// ---------------------------------------------------------------------------

/** مستطيل بأطراف مستديرة: هل النقطة داخله؟ */
function inRoundRect(u, v, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  const cx = Math.min(Math.max(u, x + rr), x + w - rr);
  const cy = Math.min(Math.max(v, y + rr), y + h - rr);
  const dx = u - cx;
  const dy = v - cy;
  if (u >= x && u <= x + w && v >= y + rr && v <= y + h - rr) return true;
  if (v >= y && v <= y + h && u >= x + rr && u <= x + w - rr) return true;
  return dx * dx + dy * dy <= rr * rr;
}

/**
 * شكل العلامة: ثلاثة أعمدة صاعدة.
 * تُرسم داخل مربع معياري مقاسه `size` ومركزه (0.5, 0.5).
 * العرض ≈ 0.88 من الارتفاع.
 */
function inGlyph(u, v, size) {
  const barW = 0.22 * size;
  const gap = 0.11 * size;
  const total = barW * 3 + gap * 2;
  const left = 0.5 - total / 2;
  const radius = 0.05 * size;

  // القاعدة أسفل المربع المعياري، والارتفاعات متزايدة
  const base = 0.5 + size / 2;
  const heights = [0.52, 0.76, 1].map((h) => h * size);

  for (let i = 0; i < 3; i++) {
    const x = left + i * (barW + gap);
    const h = heights[i];
    if (inRoundRect(u, v, x, base - h, barW, h, radius)) return true;
  }
  return false;
}

function blend(dst, i, src, alpha) {
  const a = alpha;
  for (let c = 0; c < 3; c++) {
    dst[i + c] = Math.round(src[c] * a + dst[i + c] * (1 - a));
  }
  dst[i + 3] = Math.max(dst[i + 3], Math.round(src[3] * a));
}

/**
 * ينشئ صورة RGBA.
 * @param {object} opts
 * @param {number} opts.width
 * @param {number} opts.height
 * @param {'square'|'circle'|'none'} opts.shape شكل الخلفية
 * @param {number} opts.glyphSize مقاس العلامة نسبةً إلى أصغر بُعد
 * @param {number[]|null} opts.bg لون الخلفية (null = شفافة)
 * @param {{scale:number, dy:number}} [opts.markShift] إزاحة العلامة الرأسية
 */
function render({ width, height, shape, glyphSize, bg, markDy = 0 }) {
  const out = Buffer.alloc(width * height * 4);
  const min = Math.min(width, height);
  const SS = 4; // 4×4 عيّنات لكل بكسل
  const cornerR = 0.17 * min; // نصف قطر الأطراف في الأيقونة المربعة

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const i = (py * width + px) * 4;
      let bgCov = 0;
      let fgCov = 0;

      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS;
          const y = py + (sy + 0.5) / SS;

          let inside = true;
          if (shape === 'circle') {
            const dx = (x - width / 2) / (width / 2);
            const dy = (y - height / 2) / (height / 2);
            inside = dx * dx + dy * dy <= 1;
          } else if (shape === 'square') {
            inside = inRoundRect(x, y, 0, 0, width, height, cornerR);
          }
          if (!inside) continue;
          bgCov++;

          // الشكل في فضاء معياري 0..1 مع حفظ نسبة الأبعاد
          const u = (x - width / 2) / min + 0.5;
          const v = (y - height / 2 - markDy * min) / min + 0.5;
          if (inGlyph(u, v, glyphSize)) fgCov++;
        }
      }

      const samples = SS * SS;
      const bgAlpha = bgCov / samples;
      const fgAlpha = fgCov / samples;

      if (bg) blend(out, i, bg, bgAlpha);
      else out[i + 3] = Math.round(bgAlpha * 255);

      if (fgAlpha > 0) blend(out, i, BRAND.fg, fgAlpha);
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// المخرجات
// ---------------------------------------------------------------------------

const written = [];

function emit(path, width, height, opts) {
  const bytes = writePng(path, width, height, render({ width, height, ...opts }));
  written.push(`${path.replace(ROOT + '\\', '').replace(ROOT + '/', '')}  (${width}×${height}, ${(bytes / 1024).toFixed(1)} KB)`);
}

// --- أيقونات الويب (PWA) ---
const publicDir = join(ROOT, 'public');
emit(join(publicDir, 'pwa-192x192.png'), 192, 192, { shape: 'square', glyphSize: 0.68, bg: BRAND.bg });
emit(join(publicDir, 'pwa-512x512.png'), 512, 512, { shape: 'square', glyphSize: 0.68, bg: BRAND.bg });
emit(join(publicDir, 'maskable-512x512.png'), 512, 512, { shape: 'none', glyphSize: 0.54, bg: BRAND.bg });
emit(join(publicDir, 'apple-touch-icon.png'), 180, 180, { shape: 'none', glyphSize: 0.62, bg: BRAND.bg });
emit(join(publicDir, 'favicon.png'), 32, 32, { shape: 'square', glyphSize: 0.7, bg: BRAND.bg });

// --- أيقونات أندرويد وشاشة البداية ---
if (process.argv.includes('--android')) {
  const res = join(ROOT, 'android', 'app', 'src', 'main', 'res');
  if (!existsSync(join(ROOT, 'android'))) {
    console.error('مجلد android غير موجود. شغّل: npx cap add android');
    process.exit(1);
  }

  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

  for (const [name, scale] of Object.entries(densities)) {
    const legacy = Math.round(48 * scale);
    const adaptive = Math.round(108 * scale);
    emit(join(res, `mipmap-${name}`, 'ic_launcher.png'), legacy, legacy, {
      shape: 'square',
      glyphSize: 0.64,
      bg: BRAND.bg,
    });
    emit(join(res, `mipmap-${name}`, 'ic_launcher_round.png'), legacy, legacy, {
      shape: 'circle',
      glyphSize: 0.58,
      bg: BRAND.bg,
    });
    // الطبقة الأمامية للأيقونة التكيّفية: علامة شفافة داخل المنطقة الآمنة (61%)
    emit(join(res, `mipmap-${name}`, 'ic_launcher_foreground.png'), adaptive, adaptive, {
      shape: 'none',
      glyphSize: 0.44,
      bg: null,
    });
  }

  // شاشة البداية: خلفية داكنة وعلامة صغيرة في المنتصف (مقاومات القوالب نفسها)
  const splashes = [
    ['drawable', 480, 320],
    ['drawable-land-mdpi', 480, 320],
    ['drawable-land-hdpi', 800, 480],
    ['drawable-land-xhdpi', 1280, 720],
    ['drawable-land-xxhdpi', 1600, 960],
    ['drawable-land-xxxhdpi', 1920, 1280],
    ['drawable-port-mdpi', 320, 480],
    ['drawable-port-hdpi', 480, 800],
    ['drawable-port-xhdpi', 720, 1280],
    ['drawable-port-xxhdpi', 960, 1600],
    ['drawable-port-xxxhdpi', 1280, 1920],
  ];
  for (const [folder, w, h] of splashes) {
    emit(join(res, folder, 'splash.png'), w, h, {
      shape: 'none',
      glyphSize: 0.2,
      bg: BRAND.bg,
    });
  }
}

console.log(`تم توليد ${written.length} ملفاً:`);
for (const line of written) console.log('  ' + line);
