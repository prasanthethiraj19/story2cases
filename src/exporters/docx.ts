import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { DocBlock, DocModel } from './model.js';

export function renderDocx(model: DocModel): Promise<Buffer> {
  const children: (Paragraph | Table)[] = [];

  children.push(new Paragraph({ text: model.title, heading: HeadingLevel.TITLE }));

  for (const line of model.meta) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: line, size: 18, color: '6b7280' })],
        spacing: { after: 40 },
      }),
    );
  }

  for (const section of model.sections) {
    children.push(
      new Paragraph({
        text: section.heading,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 280, after: 100 },
      }),
    );
    for (const block of section.blocks) children.push(...blockToDocx(block));
  }

  const doc = new Document({
    creator: 'story2cases',
    title: model.title,
    sections: [{ children }],
  });

  return Packer.toBuffer(doc);
}

function blockToDocx(block: DocBlock): (Paragraph | Table)[] {
  if (block.type === 'para') {
    return [
      new Paragraph({
        children: [new TextRun({ text: block.text, size: 20 })],
        spacing: { after: 100 },
      }),
    ];
  }

  if (block.type === 'bullets') {
    return block.items.map(
      (item) =>
        new Paragraph({
          children: [new TextRun({ text: item, size: 20 })],
          bullet: { level: 0 },
          spacing: { after: 40 },
        }),
    );
  }

  return [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: block.headers.map(
            (h) =>
              new TableCell({
                children: [
                  new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 18 })] }),
                ],
              }),
          ),
        }),
        ...block.rows.map(
          (row) =>
            new TableRow({
              children: row.map(
                (cell) =>
                  new TableCell({
                    children: [
                      new Paragraph({ children: [new TextRun({ text: cell ?? '', size: 18 })] }),
                    ],
                  }),
              ),
            }),
        ),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 80 } }),
  ];
}
