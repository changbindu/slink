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
    rigReady: window.__slinkRigReady,
    headWorld: window.__slinkHeadWorld,
    screenBounds: window.__slinkStaticScreenBounds,
    canvas: document.querySelector('canvas')?.getBoundingClientRect().toJSON(),
  }));
  if (!desktop.title.includes('AUTONOMOUS')) throw new Error('HUD does not identify autonomous rattlesnake study');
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
  if (desktop.rigReady !== true || !desktop.headWorld) {
    throw new Error('autonomous snake rig is not ready');
  }
  await new Promise((resolve) => setTimeout(resolve, 1300));
  const laterHead = await page.evaluate(() => window.__slinkHeadWorld);
  if (!laterHead) throw new Error('snake head world position was not reported');
  const headDelta = Math.hypot(
    laterHead.x - desktop.headWorld.x,
    laterHead.y - desktop.headWorld.y,
    laterHead.z - desktop.headWorld.z,
  );
  if (!Number.isFinite(headDelta) || headDelta < 0.008) {
    throw new Error('autonomous snake animation did not move the head: ' + headDelta);
  }
  const desktopBounds = desktop.screenBounds;
  if (!desktopBounds ||
      !['left', 'top', 'right', 'bottom'].every((key) => Number.isFinite(desktopBounds[key])) ||
      desktopBounds.left < 0 ||
      desktopBounds.top < 0 ||
      desktopBounds.right > 1280 ||
      desktopBounds.bottom > 720) {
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
  const mobileBounds = mobile.bounds;
  if (!mobileBounds ||
      !['left', 'top', 'right', 'bottom'].every((key) => Number.isFinite(mobileBounds[key])) ||
      mobileBounds.left < 0 ||
      mobileBounds.top < 0 ||
      mobileBounds.right > 390 ||
      mobileBounds.bottom > 844) {
    throw new Error('mobile model projection is outside the viewport: ' + JSON.stringify(mobile.bounds));
  }
  await page.screenshot({ path: 'smoke-mobile.png' });

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('static model: ready', JSON.stringify(desktop.bounds));
  console.log('autonomous rig: ready, head moved', headDelta.toFixed(4));
  console.log('viewports: 1280x720 and 390x844');
  console.log('errors: none');
  await page.close();

  const failurePage = await browser.newPage();
  await failurePage.setCacheEnabled(false);
  await failurePage.setViewport({ width: 800, height: 600 });
  await failurePage.setRequestInterception(true);
  failurePage.on('request', (request) => {
    if (request.url().includes('staticRattlesnake') && request.url().endsWith('.glb')) request.abort();
    else request.continue();
  });
  await failurePage.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await failurePage.waitForFunction(
    () => (document.getElementById('load-error')?.textContent ?? '').includes('Could not load snake model'),
    { timeout: 15000 },
  );
  const failureState = await failurePage.evaluate(() => ({
    ready: window.__slinkStaticReady,
    message: document.getElementById('load-error')?.textContent?.trim() ?? '',
  }));
  await failurePage.close();
  if (failureState.ready !== false || !failureState.message.includes('Could not load snake model')) {
    throw new Error('GLB failure path is not visible: ' + JSON.stringify(failureState));
  }
  console.log('failure path: visible load error, readiness false');
} finally {
  await browser.close();
}
