// Tách văn bản báo cáo AI theo các mục (heading), hỗ trợ tiếng Việt có dấu,
// số thứ tự đầu dòng (vd: "1. TỔNG QUAN: ...") và heading viết hoa thường.
const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function splitReportSections(text, labels) {
  const lines = String(text || '').split(/\r?\n/);
  const wanted = labels.map(norm);
  const headingRegexes = wanted.map((w) => new RegExp('^(\\d+[.)])?\\s*' + escRe(w) + '(\\W|$)', 'i'));

  const isHeading = (line) => {
    const n = norm(line.trim());
    for (let li = 0; li < wanted.length; li++) {
      if (headingRegexes[li].test(n)) return li;
    }
    return -1;
  };

  const headingLines = [];
  lines.forEach((ln, i) => {
    const li = isHeading(ln);
    if (li >= 0) headingLines.push({ li, i });
  });

  const found = {};
  headingLines.forEach((h, k) => {
    const end = headingLines[k + 1] ? headingLines[k + 1].i : lines.length;
    const t = (lines[h.i] || '').trim();
    const ci = t.indexOf(':');
    const contentOnLine = ci >= 0 ? t.slice(ci + 1).trim() : '';
    const rawBody = lines.slice(h.i + 1, end).join('\n');
    const body = [contentOnLine, rawBody]
      .map((x) => (x || '').trim())
      .filter(Boolean)
      .join('\n');
    if (!(h.li in found)) found[h.li] = body;
  });

  const out = {};
  labels.forEach((l, li) => {
    out[l] = found[li] || '';
  });
  return out;
}
