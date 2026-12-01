export interface ExtractResult {
  text: string;
  method: 'text' | 'pdf' | 'ocr';
  pages?: number;
  note?: string;
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|tiff?)$/i;

export function detectKind(mime: string, filename: string): 'pdf' | 'image' | 'text' {
  const lower = filename.toLowerCase();
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (mime.startsWith('image/') || IMAGE_EXT.test(lower)) return 'image';
  return 'text';
}

export async function extractText(buffer: Buffer, mime: string, filename: string): Promise<ExtractResult> {
  const kind = detectKind(mime, filename);
  if (kind === 'pdf') return extractPdf(buffer);
  if (kind === 'image') return extractImage(buffer);
  return { text: buffer.toString('utf8'), method: 'text' };
}

async function extractPdf(buffer: Buffer): Promise<ExtractResult> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const canvasLib = await loadCanvasLib();
  const params: any = {
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  };
  if (canvasLib) params.CanvasFactory = makeCanvasFactory(canvasLib);
  const worker = await resolvePdfWorker(pdfjs);
  if (worker) params.worker = worker;

  const doc = await pdfjs.getDocument(params).promise;

  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(itemsToLines(content.items as any[]));
  }
  const totalPages = doc.numPages;

  const text = pages.join('\n\n').trim();
  if (text) {
    await doc.destroy();
    return { text, method: 'pdf', pages: totalPages };
  }

  // Scanned PDFs carry images, not text. Rasterise each page and OCR it so the
  // user does not have to convert the document themselves.
  const ocrText = await ocrPdfPages(doc, totalPages);
  await doc.destroy();

  if (!ocrText.trim()) {
    throw new Error(
      'This PDF has no text layer and OCR could not read it either. Try a sharper scan, or paste the story text.',
    );
  }

  return {
    text: ocrText.trim(),
    method: 'ocr',
    pages: totalPages,
    note: 'This PDF was a scan, so its pages were read with OCR. Check the parsed criteria in the preview.',
  };
}

async function loadCanvasLib(): Promise<any | null> {
  try {
    return await import('@napi-rs/canvas');
  } catch {
    return null;
  }
}

/**
 * pdf.js resolves its worker through a relative import that does not survive a
 * serverless bundle. Look for the worker file next to the resolved package and
 * fall back to disabling the worker so extraction still works.
 */
async function resolvePdfWorker(pdfjs: any): Promise<any | null> {
  try {
    const { createRequire } = await import('node:module');
    const { pathToFileURL } = await import('node:url');
    const require = createRequire(import.meta.url);
    const entry = require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
    const workerPath = entry.replace(/pdf\.mjs$/, 'pdf.worker.mjs');
    const { existsSync } = await import('node:fs');
    if (!existsSync(workerPath)) return null;

    const workerModule: any = await import(pathToFileURL(workerPath).href);
    const WorkerMessageHandler =
      workerModule?.WorkerMessageHandler ?? workerModule?.default?.WorkerMessageHandler;
    if (!WorkerMessageHandler) return null;

    return { WorkerMessageHandler };
  } catch {
    return null;
  }
}

/**
 * pdf.js resolves `require('canvas')` internally, which is not installed here.
 * Supply a canvas factory (constructed with `new`) backed by @napi-rs/canvas so
 * pages can be rasterised for OCR.
 */
function makeCanvasFactory(canvasLib: any): any {
  return class NapiCanvasFactory {
    _createCanvas(width: number, height: number) {
      return canvasLib.createCanvas(Math.max(1, width), Math.max(1, height));
    }
    create(width: number, height: number) {
      const canvas = this._createCanvas(width, height);
      return { canvas, context: canvas.getContext('2d') };
    }
    reset(target: any) {
      if (target?.canvas) {
        target.canvas.width = 0;
        target.canvas.height = 0;
      }
    }
    destroy(target: any) {
      if (target?.canvas) {
        target.canvas.width = 0;
        target.canvas.height = 0;
      }
    }
  };
}

async function ocrPdfPages(doc: any, totalPages: number): Promise<string> {
  const canvas = await loadCanvasLib();
  if (!canvas) {
    throw new Error(
      'No selectable text found in the PDF, and OCR rendering is unavailable. Install @napi-rs/canvas, or upload the page as an image.',
    );
  }

  const pages: string[] = [];
  // OCR is the slowest path here, so cap the page count and the render scale.
  // A serverless function has a hard wall-clock limit; a partial read is far
  // more useful than a timeout with nothing.
  const limit = Math.min(totalPages, 10);

  for (let i = 1; i <= limit; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1.5 });
    const target = canvas.createCanvas(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    const context = target.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, target.width, target.height);

    await page.render({ canvasContext: context as any, viewport }).promise;

    const png = target.toBuffer('image/png');
    const result = await ocrBuffer(png);
    if (result.trim()) pages.push(result.trim());
  }

  return pages.join('\n\n');
}

async function ocrBuffer(buffer: Buffer): Promise<string> {
  let tesseract: any;
  try {
    tesseract = await import('tesseract.js');
  } catch {
    throw new Error('OCR is not available. Paste the story text instead.');
  }

  // On a serverless host the language data is not on disk, so tesseract tries
  // to download it on every cold start. Give that a hard budget and fail with
  // an actionable message rather than hanging until the function is killed.
  const timeoutMs = Number(process.env.OCR_TIMEOUT_MS ?? 45000);
  const workerPromise = tesseract.createWorker('eng');

  let worker: any;
  try {
    worker = await withTimeout(workerPromise, timeoutMs, () =>
      new Error(
        'OCR timed out preparing the language data. On a hosted deployment, upload a text-based PDF or paste the story text instead of a scanned image.',
      ),
    );
  } catch (error) {
    workerPromise.then((w: any) => w?.terminate?.()).catch(() => undefined);
    throw error;
  }

  try {
    const result: any = await withTimeout(worker.recognize(buffer), timeoutMs, () =>
      new Error('OCR timed out reading the page. Try a smaller or sharper scan, or paste the text.'),
    );
    return String(result?.data?.text ?? '').replace(/\n{3,}/g, '\n\n').trim();
  } catch (error) {
    throw new Error(`${(error as Error).message}`);
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, makeError: () => Error): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(makeError()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Group PDF text items into lines using their baseline, so structure (headings,
 * bullets, criteria) survives extraction instead of collapsing into one line.
 */
function itemsToLines(items: any[]): string {
  const rows: Array<{ y: number; x: number; text: string }> = [];

  for (const item of items) {
    const text = typeof item?.str === 'string' ? item.str : '';
    if (!text.trim()) continue;
    const x = Number(item.transform?.[4] ?? 0);
    const y = Number(item.transform?.[5] ?? 0);
    rows.push({ x, y, text });
  }

  if (!rows.length) return '';

  rows.sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x));

  const lines: string[] = [];
  let current: typeof rows = [];
  let baseline = rows[0].y;

  const flush = () => {
    if (!current.length) return;
    const joined = current
      .sort((a, b) => a.x - b.x)
      .map((r) => r.text)
      .join(' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\s+([,.;:])/g, '$1')
      .trim();
    if (joined) lines.push(joined);
    current = [];
  };

  for (const row of rows) {
    if (Math.abs(row.y - baseline) > 2) {
      flush();
      baseline = row.y;
    }
    current.push(row);
  }
  flush();

  return lines.join('\n');
}

async function extractImage(buffer: Buffer): Promise<ExtractResult> {
  let tesseract: any;
  try {
    tesseract = await import('tesseract.js');
  } catch {
    throw new Error('Image OCR is not available. Paste the story text instead.');
  }

  const worker = await tesseract.createWorker('eng');
  try {
    const { data } = await worker.recognize(buffer);
    const text = String(data?.text ?? '').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) throw new Error('OCR found no text in the image.');
    return { text, method: 'ocr' };
  } catch (error) {
    throw new Error(`OCR failed: ${(error as Error).message}. Try a clearer image or paste the text directly.`);
  } finally {
    await worker.terminate().catch(() => undefined);
  }
}
