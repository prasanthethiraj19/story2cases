import { mkdir, writeFile } from 'node:fs/promises';
import PDFDocument from 'pdfkit';

// Fixture generator for tests/pdf-extract.test.ts.
// Produces a text-layer PDF whose acceptance criteria wrap across lines, which
// is the shape a real exported requirement document has.
const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: 50, right: 50 } });
const chunks: Buffer[] = [];
doc.on('data', (c: Buffer) => chunks.push(c));
const done = new Promise<void>((resolve) => doc.on('end', () => resolve()));

doc.font('Helvetica-Bold').fontSize(16).text('US-7 Invoice export');
doc.moveDown(0.5);
doc.font('Helvetica').fontSize(11);
doc.text('As a finance user I want to export invoices as CSV so that I can reconcile them in my accounting tool.');
doc.moveDown(0.8);

doc.font('Helvetica-Bold').fontSize(13).text('Acceptance criteria');
doc.moveDown(0.4);
doc.font('Helvetica').fontSize(11);
const bullets = [
  'Given a signed-in finance user When they export the current month Then a CSV with one row per invoice is downloaded',
  'The export date range can span at most 12 months',
  'Given no invoices in the range When they export Then an empty CSV with only headers is downloaded',
];
for (const b of bullets) doc.text(`\u2022 ${b}`, { indent: 6 });
doc.moveDown(0.8);

doc.font('Helvetica-Bold').fontSize(13).text('Notes');
doc.font('Helvetica').fontSize(11).text('Exports above 250k rows must be rejected with a clear message.');
doc.end();

await done;
await mkdir('examples', { recursive: true });
const file = 'examples/US-7-invoice-export.pdf';
await writeFile(file, Buffer.concat(chunks));
console.log(`Wrote ${file}`);
