// Keep ordinary anchors (including PDF page numbers) and query parameters.
function sourceUrl(raw = "") {
  const hash = raw.indexOf("#");
  const marker = hash < 0 ? -1 : raw.indexOf(":~:", hash);
  return marker < 0 ? raw : raw.slice(0, marker === hash + 1 ? hash : marker);
}

function encodeTextFragment(str) {
  return encodeURIComponent(str)
    .replace(/[-!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

function buildSourceUrl(text, rawUrl) {
  try {
    const url = new URL(rawUrl);
    const clean = sourceUrl(rawUrl);
    if (!/^https?:$/.test(url.protocol) || /\.pdf$/i.test(url.pathname) ||
        /\.pdf/i.test(url.searchParams.get("file") || "")) return clean;

    const words = text.trim().split(/\s+/);
    if (!words[0]) return clean;
    // A single match cannot span multiple blocks. Use whole words for both ends.
    const range = words.length > 1 && (text.length > 100 || /[\r\n]/.test(text));
    const size = Math.min(6, Math.floor(words.length / 2));
    const parts = range
      ? [words.slice(0, size).join(" "), words.slice(-size).join(" ")]
      : [words.join(" ")];
    return clean + (clean.includes("#") ? "" : "#") +
      ":~:text=" + parts.map(encodeTextFragment).join(",");
  } catch {
    return rawUrl;
  }
}

// Repair legacy 50-character ranges only when the original selection still matches.
function navigationUrl(entry) {
  const raw = entry.url || "";
  const text = entry.text.trim().replace(/\s+/g, " ");
  if (text.length > 100 && raw.includes("#:~:text=")) {
    const legacy = [text.slice(0, 50).trim(), text.slice(-50).trim()]
      .map(part => encodeTextFragment(part.toWellFormed()).replaceAll("%2D", "-")).join(",");
    if (raw.endsWith("#:~:text=" + legacy)) return buildSourceUrl(entry.text, raw);
  }
  return raw;
}

// Page and section anchors identify passages within one publication.
function publicationUrl(entry) {
  const clean = sourceUrl(entry.url);
  // Hash-based routers use the fragment to identify distinct documents.
  return /#(?:!|\/)/.test(clean) ? clean : clean.split("#")[0];
}
