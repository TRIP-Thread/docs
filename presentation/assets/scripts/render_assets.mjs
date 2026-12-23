// Renders all editable SVGs and 16:9 slide preview HTMLs to high-resolution PNGs
// using local Google Chrome via Chrome DevTools Protocol (CDP).
// Zero external npm dependencies; all temp/output stays inside docs/presentation/assets/.

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CDP_PORT = 9241;

async function waitForCdp(port, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for Chrome CDP');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  once(eventMethod) {
    return new Promise((resolve) => {
      const set = this.listeners.get(eventMethod) || new Set();
      const handler = (params) => {
        set.delete(handler);
        resolve(params);
      };
      set.add(handler);
      this.listeners.set(eventMethod, set);
    });
  }

  close() {
    this.ws.close();
  }
}

async function renderSvgToPng(cdp, svgFileName, pngFileName, width, height, scale = 2) {
  const svgPath = path.join(ASSETS_DIR, svgFileName);
  const outPath = path.join(ASSETS_DIR, pngFileName);
  const svgContent = fs.readFileSync(svgPath, 'utf8');

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8"/>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: transparent; }
  svg { display: block; width: ${width}px; height: ${height}px; }
</style>
</head>
<body>${svgContent}</body>
</html>`;

  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await cdp.send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 0, g: 0, b: 0, a: 0 },
  });

  const frameTree = await cdp.send('Page.getFrameTree');
  await cdp.send('Page.setDocumentContent', {
    frameId: frameTree.frameTree.frame.id,
    html,
  });

  await cdp.send('Runtime.evaluate', {
    expression: 'document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))',
    awaitPromise: true,
  });

  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    clip: { x: 0, y: 0, width, height, scale: 1 },
  });

  const buf = Buffer.from(data, 'base64');
  fs.writeFileSync(outPath, buf);
  // Read PNG width/height from IHDR
  const pngW = buf.readUInt32BE(16);
  const pngH = buf.readUInt32BE(20);
  console.log(`Rendered ${pngFileName}: ${pngW}x${pngH} px (${(buf.length / 1024).toFixed(1)} KB)`);
}

export async function renderHtmlFileToPng(cdp, htmlPath, pngFileName, width = 1920, height = 1080, scale = 1) {
  const outPath = path.join(ASSETS_DIR, pngFileName);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: scale,
    mobile: false,
  });
  await cdp.send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 246, g: 248, b: 247, a: 1 },
  });

  const loadPromise = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
  await loadPromise;

  await cdp.send('Runtime.evaluate', {
    expression: 'document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))',
    awaitPromise: true,
  });

  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    clip: { x: 0, y: 0, width, height, scale: 1 },
  });

  const buf = Buffer.from(data, 'base64');
  fs.writeFileSync(outPath, buf);
  const pngW = buf.readUInt32BE(16);
  const pngH = buf.readUInt32BE(20);
  console.log(`Rendered ${pngFileName}: ${pngW}x${pngH} px (${(buf.length / 1024).toFixed(1)} KB)`);
}

async function main() {
  const mode = process.argv[2] || 'diagrams';
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--allow-file-access-from-files',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    const cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');

    if (mode === 'svg-one') {
      const svgName = process.argv[3];
      const pngName = process.argv[4];
      const w = Number(process.argv[5]);
      const h = Number(process.argv[6]);
      const scale = Number(process.argv[7] || 2);
      await renderSvgToPng(cdp, svgName, pngName, w, h, scale);
    }

    if (mode === 'qa-patch') {
      await renderSvgToPng(cdp, 'diagram_06_aws_architecture_stage.svg', 'diagram_06_aws_architecture_stage.png', 1440, 900, 2);
      await renderSvgToPng(cdp, 'diagram_08_screen_flow_stage.svg', 'diagram_08_screen_flow_stage.png', 1600, 620, 2);
      const previewsDir = path.join(__dirname, 'preview_html');
      for (const [h, p] of [
        ['slide_01_cover.html', 'preview_slide_01_cover.png'],
        ['slide_06_architecture.html', 'preview_slide_06_architecture.png'],
        ['slide_08_screen_flow.html', 'preview_slide_08_screen_flow.png'],
      ]) {
        await renderHtmlFileToPng(cdp, path.join(previewsDir, h), p, 1920, 1080, 1);
      }
    }

    if (mode === 'diagrams' || mode === 'all') {
      await renderSvgToPng(cdp, 'diagram_06_aws_architecture.svg', 'diagram_06_aws_architecture.png', 1440, 900, 2);
      await renderSvgToPng(cdp, 'diagram_08_screen_flow.svg', 'diagram_08_screen_flow.png', 1600, 620, 2);
      await renderSvgToPng(cdp, 'diagram_10_optimistic_lock_409.svg', 'diagram_10_optimistic_lock_409.png', 1440, 940, 2);
      await renderSvgToPng(cdp, 'diagram_11_spring_ai_pipeline.svg', 'diagram_11_spring_ai_pipeline.png', 1600, 480, 2);
      await renderSvgToPng(cdp, 'diagram_06_aws_architecture_stage.svg', 'diagram_06_aws_architecture_stage.png', 1440, 900, 2);
      await renderSvgToPng(cdp, 'diagram_08_screen_flow_stage.svg', 'diagram_08_screen_flow_stage.png', 1600, 620, 2);
      await renderSvgToPng(cdp, 'diagram_10_optimistic_lock_409_stage.svg', 'diagram_10_optimistic_lock_409_stage.png', 1440, 940, 2);
      await renderSvgToPng(cdp, 'diagram_11_spring_ai_pipeline_stage.svg', 'diagram_11_spring_ai_pipeline_stage.png', 1600, 480, 2);
    }

    if (mode === 'previews' || mode === 'all' || mode === 'preview-one') {
      const previewsDir = path.join(__dirname, 'preview_html');
      const allItems = [
        ['slide_01_cover.html', 'preview_slide_01_cover.png'],
        ['slide_06_architecture.html', 'preview_slide_06_architecture.png'],
        ['slide_08_screen_flow.html', 'preview_slide_08_screen_flow.png'],
        ['slide_10_optimistic_lock.html', 'preview_slide_10_optimistic_lock.png'],
        ['slide_11_spring_ai.html', 'preview_slide_11_spring_ai.png'],
      ];
      const filterName = process.argv[3];
      const items = mode === 'preview-one' && filterName
        ? allItems.filter(([h]) => h === filterName)
        : allItems;
      for (const [htmlFile, pngFile] of items) {
        const fullHtml = path.join(previewsDir, htmlFile);
        if (fs.existsSync(fullHtml)) {
          await renderHtmlFileToPng(cdp, fullHtml, pngFile, 1920, 1080, 1);
        }
      }
    }

    cdp.close();
  } finally {
    chrome.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
