// Repairs a common LLM markdown failure mode where multiple GFM table rows
// are emitted on the same physical line. remark-gfm can only recognise table
// rows separated by real newlines, so the overflow cells are dropped or render
// as literal text in the chat.

export function normalizeGfmTables(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const out: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (isFence(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }

    if (inFence) {
      out.push(line);
      continue;
    }

    const next = lines[i + 1];
    if (next === undefined || !isDelimiterRow(next)) {
      out.push(line);
      continue;
    }

    const header = parsePipeRow(line);
    const delimiter = parsePipeRow(next);
    const columnCount = Math.min(header?.cells.length ?? 0, delimiter?.cells.length ?? 0);
    if (!header || !delimiter || columnCount < 2) {
      out.push(line);
      continue;
    }

    out.push(line, next);
    i += 1;

    while (i + 1 < lines.length) {
      const rowLine = lines[i + 1];
      if (isFence(rowLine) || !looksLikeTableRow(rowLine)) break;
      out.push(...splitOverflowRow(rowLine, columnCount));
      i += 1;
    }
  }

  return out.join("\n");
}

type PipeRow = {
  prefix: string;
  cells: string[];
  hasLeadingPipe: boolean;
  hasTrailingPipe: boolean;
};

function splitOverflowRow(line: string, columnCount: number): string[] {
  const row = parsePipeRow(line);
  if (!row || row.cells.length <= columnCount) return [line];

  const chunks = chunkCells(row.cells, columnCount);
  if (!chunks) return [line];

  return chunks.map((cells) => formatPipeRow(row, cells));
}

function chunkCells(cells: string[], columnCount: number): string[][] | null {
  if (cells.length % columnCount === 0) {
    return chunkDirect(cells, columnCount);
  }

  const chunks: string[][] = [];
  let cursor = 0;
  while (cursor < cells.length) {
    if (cursor + columnCount > cells.length) return null;
    chunks.push(cells.slice(cursor, cursor + columnCount));
    cursor += columnCount;

    if (cursor < cells.length) {
      if (cells[cursor].trim() !== "") return null;
      cursor += 1;
    }
  }
  return chunks.length > 1 ? chunks : null;
}

function chunkDirect(cells: string[], columnCount: number): string[][] | null {
  const chunks: string[][] = [];
  for (let i = 0; i < cells.length; i += columnCount) {
    chunks.push(cells.slice(i, i + columnCount));
  }
  return chunks.length > 1 ? chunks : null;
}

function formatPipeRow(row: PipeRow, cells: string[]): string {
  const body = cells.join("|");
  const leading = row.hasLeadingPipe ? `${row.prefix}|` : row.prefix;
  const trailing = row.hasTrailingPipe ? "|" : "";
  return `${leading}${body}${trailing}`;
}

function parsePipeRow(line: string): PipeRow | null {
  const firstNonWhitespace = line.search(/\S/);
  if (firstNonWhitespace === -1) return null;

  const pipeIndexes = findCellPipes(line);
  if (pipeIndexes.length === 0) return null;

  const lastNonWhitespace = findLastNonWhitespace(line);
  const hasLeadingPipe = pipeIndexes[0] === firstNonWhitespace;
  const hasTrailingPipe = pipeIndexes[pipeIndexes.length - 1] === lastNonWhitespace;
  const prefix = hasLeadingPipe ? line.slice(0, firstNonWhitespace) : "";

  const boundaries: number[] = [];
  boundaries.push(hasLeadingPipe ? pipeIndexes[0] : 0);
  for (const index of pipeIndexes) {
    if (hasLeadingPipe && index === pipeIndexes[0]) continue;
    if (hasTrailingPipe && index === pipeIndexes[pipeIndexes.length - 1]) continue;
    boundaries.push(index);
  }
  boundaries.push(hasTrailingPipe ? pipeIndexes[pipeIndexes.length - 1] : line.length);

  const cells: string[] = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const start = i === 0 && !hasLeadingPipe ? boundaries[i] : boundaries[i] + 1;
    const end = boundaries[i + 1];
    cells.push(line.slice(start, end));
  }

  return { prefix, cells, hasLeadingPipe, hasTrailingPipe };
}

function findCellPipes(line: string): number[] {
  const indexes: number[] = [];
  let backtickRun = 0;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === "`") {
      backtickRun = backtickRun === 0 ? 1 : 0;
      continue;
    }
    if (char === "|" && backtickRun === 0 && line[i - 1] !== "\\") {
      indexes.push(i);
    }
  }

  return indexes;
}

function isDelimiterRow(line: string): boolean {
  const row = parsePipeRow(line);
  if (!row || row.cells.length < 2) return false;
  return row.cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
}

function looksLikeTableRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes("|")) return false;
  return trimmed.startsWith("|") || trimmed.endsWith("|");
}

function isFence(line: string): boolean {
  return /^\s*(```|~~~)/.test(line);
}

function findLastNonWhitespace(line: string): number {
  for (let i = line.length - 1; i >= 0; i -= 1) {
    if (!/\s/.test(line[i])) return i;
  }
  return -1;
}
