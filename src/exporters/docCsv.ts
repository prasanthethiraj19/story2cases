import { csvEscape } from '../util.js';
import type { DocModel } from './model.js';

export function renderDocCsv(model: DocModel): string {
  const rows: string[][] = [['Section', 'Item', 'Detail']];

  for (const section of model.sections) {
    for (const block of section.blocks) {
      if (block.type === 'para') {
        rows.push([section.heading, '', block.text]);
      } else if (block.type === 'bullets') {
        for (const item of block.items) rows.push([section.heading, item, '']);
      } else {
        for (const row of block.rows) {
          rows.push([section.heading, row[0] ?? '', row.slice(1).join(' | ')]);
        }
      }
    }
  }

  return rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
}
