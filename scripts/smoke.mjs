import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--enable-unsafe-swiftshader', '--window-size=1280,720'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });

const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push('console: ' + msg.text());
});
page.on('pageerror', (err) => errors.push('pageerror: ' + err.message));

try {
  await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__slinkStaticReady === true, { timeout: 15000 });

  const desktop = await page.evaluate(() => ({
    title: document.getElementById('hud')?.textContent?.trim() ?? '',
    bounds: window.__slinkStaticBounds,
    focus: window.__slinkStaticFocus,
    bokehFocus: window.__slinkBokehFocusDistance,
    screenBounds: window.__slinkStaticScreenBounds,
    canvas: document.querySelector('canvas')?.getBoundingClientRect().toJSON(),
  }));
  if (!desktop.title.includes('STATIC STUDY')) throw new Error('HUD does not identify static rattlesnake study');
  if (!desktop.bounds || !['x', 'y', 'z'].every((key) => Number.isFinite(desktop.bounds[key]) && desktop.bounds[key] > 0)) {
    throw new Error('static model bounds were not reported or are invalid');
  }
  if (desktop.bounds.y < 2.7) throw new Error('striking neck is not raised enough: ' + desktop.bounds.y);
  if (!desktop.focus || desktop.focus.y < desktop.bounds.y * 0.65) {
    throw new Error('depth-of-field focus is not on the raised head: ' + JSON.stringify(desktop.focus));
  }
  if (!Number.isFinite(desktop.bokehFocus) || desktop.bokehFocus <= 0) {
    throw new Error('bokeh depth focus is not a valid camera-space distance');
  }
  if (!desktop.screenBounds ||
      desktop.screenBounds.left < 0 ||
      desktop.screenBounds.top < 0 ||
      desktop.screenBounds.right > 1280 ||
      desktop.screenBounds.bottom > 720) {
    throw new Error('desktop model projection is outside the viewport: ' + JSON.stringify(desktop.screenBounds));
  }
  if (desktop.canvas.width !== 1280 || desktop.canvas.height !== 720) {
    throw new Error('desktop canvas did not fill viewport: ' + JSON.stringify(desktop.canvas));
  }
  await page.screenshot({ path: 'smoke.png' });

  await page.setViewport({ width: 390, height: 844 });
  await page.waitForFunction(
    () => document.querySelector('canvas')?.getBoundingClientRect().width === 390,
    { timeout: 5000 },
  );
  const mobile = await page.evaluate(() => ({
    canvas: document.querySelector('canvas')?.getBoundingClientRect().toJSON(),
    bounds: window.__slinkStaticScreenBounds,
  }));
  if (mobile.canvas.height !== 844) throw new Error('mobile canvas did not resize: ' + JSON.stringify(mobile.canvas));
  if (!mobile.bounds ||
      mobile.bounds.left < 0 ||
      mobile.bounds.top < 0 ||
      mobile.bounds.right > 390 ||
      mobile.bounds.bottom > 844) {
    throw new Error('mobile model projection is outside the viewport: ' + JSON.stringify(mobile.bounds));
  }
  await page.screenshot({ path: 'smoke-mobile.png' });

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('static model: ready', JSON.stringify(desktop.bounds));
  console.log('viewports: 1280x720 and 390x844');
  console.log('errors: none');
} finally {
  await browser.close();
}
