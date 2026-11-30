import fs from 'fs';
import path from 'path';

const LOCAL_BROWSER_PATHS = [
  process.env.PUPPETEER_EXECUTABLE_PATH || '',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

async function resolveBrowserLaunchOptions(): Promise<{ executablePath: string; args: string[] }> {
  for (const candidate of LOCAL_BROWSER_PATHS) {
    if (fs.existsSync(candidate)) {
      return {
        executablePath: candidate,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
      };
    }
  }

  if (process.platform === 'linux') {
    const chromium = (await import('@sparticuz/chromium')).default;
    chromium.setGraphicsMode = false;
    const runtimeDir =
      typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'src');
    const binCandidates = [
      path.join(process.cwd(), 'node_modules/@sparticuz/chromium/bin'),
      path.join(process.cwd(), '../../node_modules/@sparticuz/chromium/bin'),
      path.resolve(runtimeDir, '../../../node_modules/@sparticuz/chromium/bin'),
    ];
    const existingBin = binCandidates.find((p) => fs.existsSync(p));
    const executablePath = existingBin
      ? await chromium.executablePath(existingBin)
      : await chromium.executablePath();
    return {
      executablePath,
      args: chromium.args,
    };
  }

  throw new Error(
    'No Chrome/Edge executable found for PDF generation. Set PUPPETEER_EXECUTABLE_PATH in environment variables.'
  );
}

export interface PdfGenerationJob {
  id: string;
  html: string;
}

/**
 * Renders a batch of personalized offer-letter HTML documents to A4 PDF Buffers.
 */
export async function generateOfferPdfBuffers(jobs: PdfGenerationJob[]): Promise<Map<string, Buffer>> {
  const results = new Map<string, Buffer>();
  if (jobs.length === 0) return results;

  const { executablePath, args } = await resolveBrowserLaunchOptions();
  const puppeteer = (await import('puppeteer-core')).default;
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args,
  });

  try {
    const page = await browser.newPage();
    for (const job of jobs) {
      await page.setContent(job.html, {
        waitUntil: 'domcontentloaded',
        timeout: 15_000,
      });
      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: {
          top: '8mm',
          right: '8mm',
          bottom: '8mm',
          left: '8mm',
        },
      });
      results.set(job.id, Buffer.from(pdfBytes));
    }
  } finally {
    await browser.close();
  }

  return results;
}
