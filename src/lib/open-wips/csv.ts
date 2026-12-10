// The Open WIPs report as CSV (Autoline FF3 / FF4 exports).

/** Bytes of a CSV as text: UTF-8 (with or without BOM); a line that is not UTF-8 is read as Windows Arabic (Autoline). */
export function csvText(bytes: Uint8Array): string {
  const utf8 = new TextDecoder("utf-8", { fatal: true });
  const loose = new TextDecoder("utf-8");
  let arabic: TextDecoder | null = null;
  try {
    arabic = new TextDecoder("windows-1256");
  } catch {
    // no Arabic code page here: such lines keep a replacement character
  }
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i <= bytes.length; i++) {
    if (i < bytes.length && bytes[i] !== 10) continue;
    const line = bytes.subarray(start, Math.min(i + 1, bytes.length));
    try {
      parts.push(utf8.decode(line));
    } catch {
      parts.push(arabic ? arabic.decode(line) : loose.decode(line));
    }
    start = i + 1;
  }
  return parts.join("").replace(/^\uFEFF/, "");
}

/** CSV rows (quoted fields may hold commas, quotes and line breaks). */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += c;
  }
  if (cur || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}
