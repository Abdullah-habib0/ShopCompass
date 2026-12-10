import type { ReactNode } from 'react';

const heading = /^\s{0,3}(#{1,6})\s+(.+)$/;
const listItem = /^\s*([-+*]|\d+[.)])\s+(.+)$/;
const quote = /^\s*>\s?(.*)$/;
const fence = /^\s*(?:\x60{3,}|~{3,})/;
const tableRow = /^\s*\|.*\|\s*$/;
const tableSeparator = /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?::?-{3,}:?\s*)?$/;

function tableCells(line: string) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}
const inlineTokens = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|\x60[^\x60\n]+\x60|\[[^\]\n]+\]\([^)\n]+\))/g;

function inline(text: string): ReactNode[] {
  return text.split(inlineTokens).map((part, index) => {
    if (index % 2 === 0) return part.replace(/\*\*|__|\x60/g, '');
    if (part.startsWith('**') || part.startsWith('__')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') || part.startsWith('_')) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.charCodeAt(0) === 96) return <code key={index}>{part.slice(1, -1)}</code>;
    return part.slice(1, part.indexOf(']('));
  });
}

function blockStart(line: string) {
  return !line.trim() || heading.test(line) || listItem.test(line) || quote.test(line) || fence.test(line)
    || tableRow.test(line);
}

export function AnswerMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const key = index;
    const line = lines[index++];
    if (!line.trim()) continue;
    const title = heading.exec(line);
    if (title) {
      const Heading = title[1].length === 1 ? 'h3' : title[1].length === 2 ? 'h4' : 'h5';
      blocks.push(<Heading key={key}>{inline(title[2])}</Heading>);
      continue;
    }
    // Tables are unreadable in the narrow chat panel, so each row becomes a list item:
    // the first cell in bold, then the other cells labelled with their column names.
    if (tableRow.test(line) && tableSeparator.test(lines[index] ?? '')) {
      const header = tableCells(line);
      const rows: string[][] = [];
      index++;
      while (index < lines.length && tableRow.test(lines[index])) rows.push(tableCells(lines[index++]));
      blocks.push(<ul key={key} className="assistant-table-list">{rows.map((row, position) => <li key={position}>
        <strong>{inline(row[0] ?? '')}</strong>
        {row.slice(1).map((cell, column) => cell && <span key={column}> · {header[column + 1] ? `${header[column + 1]}: ` : ''}{inline(cell)}</span>)}
      </li>)}</ul>);
      continue;
    }
    const item = listItem.exec(line);
    if (item) {
      const ordered = /^\d/.test(item[1]);
      const List = ordered ? 'ol' : 'ul';
      const items = [item[2]];
      for (let next = listItem.exec(lines[index] ?? ''); next && /^\d/.test(next[1]) === ordered;
        next = listItem.exec(lines[index] ?? '')) {
        items.push(next[2]);
        index++;
      }
      blocks.push(<List key={key}>{items.map((value, position) => <li key={position}>{inline(value)}</li>)}</List>);
      continue;
    }
    if (fence.test(line)) {
      const code: string[] = [];
      while (index < lines.length && !fence.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index++;
      blocks.push(<pre key={key}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const quoted = quote.exec(line);
    if (quoted) {
      const parts = [quoted[1]];
      for (let next = quote.exec(lines[index] ?? ''); next; next = quote.exec(lines[index] ?? '')) {
        parts.push(next[1]);
        index++;
      }
      blocks.push(<blockquote key={key}>{inline(parts.join('\n'))}</blockquote>);
      continue;
    }
    const paragraph = [line];
    while (index < lines.length && !blockStart(lines[index])) paragraph.push(lines[index++]);
    blocks.push(<p key={key}>{inline(paragraph.join('\n'))}</p>);
  }
  return <div className="assistant-answer-text">{blocks}</div>;
}
