// Splits Markdown at its images, because TextView.markdown draws no images. Pure: no herdr calls.

// `![alt](path)` with an optional title, and an HTML `<img src="path">`.
const IMAGE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)|<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi;
const FENCE = /^\s*(`{3,}|~{3,})/;

// The text as parts in reading order: `{ text }` for Markdown and `{ alt, ref }` for an image whose
// `ref` is a relative path. Images given by URL or absolute path stay in the text. Code fences are
// never split.
export function splitImages(text) {
  const parts = [];
  let buf = "";
  let fence = null;
  const flush = () => {
    if (buf.trim()) parts.push({ text: buf });
    buf = "";
  };
  for (const line of text.split(/(?<=\n)/)) {
    const f = FENCE.exec(line)?.[1];
    if (fence) {
      if (f && f[0] === fence[0] && f.length >= fence.length) fence = null;
      buf += line;
      continue;
    }
    if (f) {
      fence = f;
      buf += line;
      continue;
    }
    let from = 0;
    for (const m of line.matchAll(IMAGE)) {
      const ref = relativeRef(m[2] ?? m[3]);
      if (!ref) continue;
      buf += line.slice(from, m.index);
      flush();
      parts.push({ alt: m[1] ?? /\balt=["']([^"']*)["']/i.exec(m[0])?.[1] ?? "", ref });
      from = m.index + m[0].length;
    }
    buf += line.slice(from);
  }
  flush();
  return parts;
}

// The decoded path of a relative image reference, or null for a URL, an absolute path or an anchor.
function relativeRef(raw) {
  if (/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(raw)) return null;
  const path = raw.replace(/[?#].*$/, "");
  try {
    return decodeURIComponent(path) || null;
  } catch {
    return path || null;
  }
}

// `ref` resolved against the folder `dir`, with `.` and `..` removed.
export function resolvePath(dir, ref) {
  const out = [];
  for (const seg of `${dir}/${ref}`.split("/")) {
    if (seg === "..") out.pop();
    else if (seg && seg !== ".") out.push(seg);
  }
  return `/${out.join("/")}`;
}

// The pixel size an SVG declares, from width and height or else its viewBox; null if neither.
export function svgSize(text) {
  const head = /<svg\b[^>]*>/i.exec(text ?? "")?.[0];
  if (!head) return null;
  const attr = (name) => new RegExp(`\\b${name}=["']\\s*([^"']+)["']`, "i").exec(head)?.[1];
  const px = (v) => (/^[\d.]+(px)?$/.test(v ?? "") ? parseFloat(v) : null);
  const w = px(attr("width"));
  const h = px(attr("height"));
  if (w && h) return { w, h };
  const box = attr("viewBox")?.trim().split(/[\s,]+/).map(Number);
  return box?.length === 4 && box[2] > 0 && box[3] > 0 ? { w: box[2], h: box[3] } : null;
}

// The pixel size `file -b` reports for a raster image ("400 x 100", "1920x1080"); null otherwise.
// The last match counts: a JPEG's description names its density ("density 72x72") before its size.
export function fileSize(description) {
  const m = [...(description ?? "").matchAll(/(\d+)\s*x\s*(\d+)/g)].at(-1);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}
