import PDFDocument from 'pdfkit';
import type { DocModel } from './model.js';

const INK = '#232733';
const MUTED = '#6b7280';
const HEADING = '#4c1d95';
const RULE = '#d8dae2';

export function renderPdf(model: DocModel): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 54, bottom: 54, left: 54, right: 54 },
      bufferPages: true,
      info: { Title: model.title, Producer: 'story2cases' },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      draw(doc, model);
      doc.end();
    } catch (error) {
      reject(error as Error);
    }
  });
}

function draw(doc: PDFKit.PDFDocument, model: DocModel): void {
  doc.font('Helvetica-Bold').fontSize(19).fillColor(HEADING).text(model.title);
  doc.moveDown(0.3);

  const left = doc.page.margins.left;
  const usable = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  doc.moveTo(left, doc.y).lineTo(left + usable, doc.y).strokeColor(HEADING).lineWidth(1.2).stroke();
  doc.moveDown(0.5);

  if (model.meta.length) {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    for (const line of model.meta) doc.text(line);
    doc.moveDown(0.8);
  }

  for (const section of model.sections) {
    ensureSpace(doc, 42);
    doc.font('Helvetica-Bold').fontSize(12.5).fillColor(HEADING).text(section.heading);
    doc.moveDown(0.25);

    for (const block of section.blocks) {
      if (block.type === 'para') {
        ensureSpace(doc, 26);
        doc.font('Helvetica').fontSize(10).fillColor(INK).text(block.text, { align: 'left' });
        doc.moveDown(0.5);
      } else if (block.type === 'bullets') {
        doc.font('Helvetica').fontSize(10).fillColor(INK);
        for (const item of block.items) {
          ensureSpace(doc, 20);
          doc.text(`•  ${item}`, { indent: 4 });
        }
        doc.moveDown(0.5);
      } else {
        drawTable(doc, block.headers, block.rows);
      }
    }
    doc.moveDown(0.6);
  }
}

function drawTable(doc: PDFKit.PDFDocument, headers: string[], rows: string[][]): void {
  const left = doc.page.margins.left;
  const usable = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const pad = 6;
  const fontSize = 9;

  const weights = headers.map((_, i) => {
    const cells = [headers[i] ?? '', ...rows.map((r) => r[i] ?? '')];
    const longest = Math.max(...cells.map((c) => c.length));
    return Math.max(8, Math.min(58, longest));
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / totalWeight) * usable);

  const drawRow = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
    const heights = cells.map((c, i) =>
      doc.heightOfString(c ?? '', { width: Math.max(12, widths[i] - pad * 2) }),
    );
    const rowHeight = Math.max(...heights, 10) + pad;

    if (doc.y + rowHeight > doc.page.height - doc.page.margins.bottom) doc.addPage();

    const y = doc.y;
    let x = left;
    doc.fillColor(bold ? INK : '#3a4150');
    for (let i = 0; i < cells.length; i++) {
      doc.text(cells[i] ?? '', x + pad, y + pad / 2, { width: Math.max(12, widths[i] - pad * 2) });
      x += widths[i];
    }
    doc.y = y + rowHeight;
    doc.moveTo(left, doc.y).lineTo(left + usable, doc.y).strokeColor(RULE).lineWidth(0.5).stroke();
  };

  drawRow(headers, true);
  for (const row of rows) drawRow(row, false);
  doc.moveDown(0.6);
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
}
