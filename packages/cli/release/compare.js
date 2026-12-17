// design-rules compare <picture.png> <render.png>  (Current work, slice 11)
//
// The render-and-compare loop for building a design from a picture: Claude Code builds the page, takes a screenshot of it, and runs this to see how
// close the render is to the picture and WHERE it differs, then corrects and repeats. It is a closeness measure, not a verdict: both images are
// averaged down to a coarse grid and compared colour by colour, so layout, spacing and colour differences show and anti-aliasing does not.
// No dependencies and nothing leaves the machine. PNG only (8-bit, not interlaced), which is what a screenshot is; the picture is converted by the
// designer if it is not one.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
export class CompareError extends Error {
}
export function decodePng(buf, name = 'image') {
    if (buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a)
        throw new CompareError(`${name} is not a PNG. Save the picture or the screenshot as a PNG.`);
    let width = 0, height = 0, depth = 0, type = 0, interlace = 0;
    let palette = null;
    let trns = null;
    const data = [];
    for (let at = 8; at + 8 <= buf.length;) {
        const len = buf.readUInt32BE(at);
        const kind = buf.toString('latin1', at + 4, at + 8);
        const body = buf.subarray(at + 8, at + 8 + len);
        if (kind === 'IHDR') {
            width = body.readUInt32BE(0);
            height = body.readUInt32BE(4);
            depth = body[8];
            type = body[9];
            interlace = body[12];
        }
        else if (kind === 'PLTE')
            palette = body;
        else if (kind === 'tRNS')
            trns = body;
        else if (kind === 'IDAT')
            data.push(body);
        else if (kind === 'IEND')
            break;
        at += 12 + len;
    }
    if (!width || !height)
        throw new CompareError(`${name} is not a readable PNG.`);
    if (width * height > 40_000_000)
        throw new CompareError(`${name} is too large to compare (${width} by ${height}).`);
    if (depth !== 8 || interlace !== 0)
        throw new CompareError(`${name} must be an 8-bit, not interlaced PNG (a normal screenshot is).`);
    const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
    if (!channels)
        throw new CompareError(`${name} uses a PNG colour type that is not supported.`);
    const raw = inflateSync(Buffer.concat(data));
    const stride = width * channels;
    if (raw.length < (stride + 1) * height)
        throw new CompareError(`${name} is cut short.`);
    const px = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)];
        const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) {
            const a = x >= channels ? px[y * stride + x - channels] : 0;
            const b = y > 0 ? px[(y - 1) * stride + x] : 0;
            const c = x >= channels && y > 0 ? px[(y - 1) * stride + x - channels] : 0;
            let v = row[x];
            if (filter === 1)
                v += a;
            else if (filter === 2)
                v += b;
            else if (filter === 3)
                v += (a + b) >> 1;
            else if (filter === 4) {
                const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            else if (filter !== 0)
                throw new CompareError(`${name} is not a readable PNG.`);
            px[y * stride + x] = v & 255;
        }
    }
    const rgb = new Uint8Array(width * height * 3);
    const over = (v, alpha) => Math.round((v * alpha + 255 * (255 - alpha)) / 255);
    for (let i = 0; i < width * height; i++) {
        const o = i * channels;
        let r, g, b, a = 255;
        if (type === 0) {
            r = g = b = px[o];
        }
        else if (type === 4) {
            r = g = b = px[o];
            a = px[o + 1];
        }
        else if (type === 2) {
            r = px[o];
            g = px[o + 1];
            b = px[o + 2];
        }
        else if (type === 6) {
            r = px[o];
            g = px[o + 1];
            b = px[o + 2];
            a = px[o + 3];
        }
        else {
            const k = px[o];
            if (!palette || k * 3 + 2 >= palette.length)
                throw new CompareError(`${name} is not a readable PNG.`);
            r = palette[k * 3];
            g = palette[k * 3 + 1];
            b = palette[k * 3 + 2];
            if (trns && k < trns.length)
                a = trns[k];
        }
        rgb[i * 3] = over(r, a);
        rgb[i * 3 + 1] = over(g, a);
        rgb[i * 3 + 2] = over(b, a);
    }
    return { width, height, rgb };
}
/** Box-averages an image to cols x rows cells (each cell the mean colour of the pixels it covers). */
function grid(img, cols, rows, sourceHeight = img.height) {
    const out = new Float64Array(cols * rows * 3);
    for (let gy = 0; gy < rows; gy++) {
        const y0 = Math.floor((gy * sourceHeight) / rows), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * sourceHeight) / rows));
        for (let gx = 0; gx < cols; gx++) {
            const x0 = Math.floor((gx * img.width) / cols), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * img.width) / cols));
            let r = 0, g = 0, b = 0, n = 0;
            for (let y = y0; y < y1 && y < img.height; y++)
                for (let x = x0; x < x1; x++) {
                    const i = (y * img.width + x) * 3;
                    r += img.rgb[i];
                    g += img.rgb[i + 1];
                    b += img.rgb[i + 2];
                    n++;
                }
            const o = (gy * cols + gx) * 3;
            if (n) {
                out[o] = r / n;
                out[o + 1] = g / n;
                out[o + 2] = b / n;
            }
        }
    }
    return out;
}
const NAMES_X = ['left', 'middle', 'right'];
const NAMES_Y = ['top', 'upper middle', 'lower middle', 'bottom'];
/** How close the render is to the picture, overall and in a 3 by 4 map of regions. The render is scaled to the picture's width first. */
export function compareRasters(picture, render) {
    const cols = 60;
    const scale = picture.width / render.width;
    const renderHeight = Math.round(render.height * scale);
    // Compare the part both have: the shorter of the picture and the (scaled) render. A longer or shorter render is reported, not hidden.
    const shared = Math.min(picture.height, renderHeight);
    const rows = Math.max(8, Math.round((cols * shared) / picture.width));
    const a = grid(picture, cols, rows, shared);
    const b = grid(render, cols, rows, Math.round(shared / scale));
    const region = new Float64Array(12);
    const counts = new Float64Array(12);
    let total = 0;
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const o = (y * cols + x) * 3;
            const d = (Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2])) / (3 * 255);
            const r = Math.min(3, Math.floor((y * 4) / rows)) * 3 + Math.min(2, Math.floor((x * 3) / cols));
            region[r] += d;
            counts[r]++;
            total += d;
        }
    }
    const regions = Array.from(region, (v, i) => ({ name: `${NAMES_Y[Math.floor(i / 3)]} ${NAMES_X[i % 3]}`, closeness: counts[i] ? 1 - v / counts[i] : 1 }));
    const tall = Math.abs(renderHeight - picture.height) / picture.height;
    return {
        closeness: 1 - total / (rows * cols),
        regions,
        note: tall > 0.05 ? `The render is ${renderHeight < picture.height ? 'shorter' : 'taller'} than the picture at the same width (${renderHeight} against ${picture.height} pixels); only the part they share was compared.` : null,
    };
}
export function compare(cwd, args, flags) {
    if (args.length !== 2)
        throw new CompareError('say which two PNGs: design-rules compare <picture.png> <render.png>');
    const threshold = typeof flags.threshold === 'string' ? Number(flags.threshold) : 90;
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100)
        throw new CompareError('--threshold is a percentage from 0 to 100');
    const read = (p) => { try {
        return readFileSync(resolve(cwd, p));
    }
    catch {
        throw new CompareError(`${p} cannot be read`);
    } };
    const result = compareRasters(decodePng(read(args[0]), args[0]), decodePng(read(args[1]), args[1]));
    const pct = (v) => `${(v * 100).toFixed(1)}%`;
    const worst = [...result.regions].sort((x, y) => x.closeness - y.closeness).filter((r) => r.closeness < 0.97).slice(0, 3);
    const pass = result.closeness * 100 >= threshold;
    const lines = [`Closeness to the picture: ${pct(result.closeness)} (aim for ${threshold}% or more): ${pass ? 'close enough' : 'not yet close enough'}.`];
    if (result.note)
        lines.push(result.note);
    if (worst.length)
        lines.push('Furthest from the picture:', ...worst.map((r) => `  ${r.name}: ${pct(r.closeness)}`));
    else
        lines.push('No region stands out.');
    lines.push('This compares colour and layout at a coarse level. Look at both pictures too: text, icons and fine spacing are for your eyes.');
    return { code: pass ? 0 : 1, out: lines.join('\n') };
}
