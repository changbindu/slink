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

await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded', timeout: 60000 });
await new Promise((r) => setTimeout(r, 8000));

// Simulate mouse movement near the snake to drive the FSM.
for (let i = 0; i < 30; i++) {
  await page.mouse.move(640 + Math.sin(i * 0.4) * 180, 360 + Math.cos(i * 0.5) * 120);
  await new Promise((r) => setTimeout(r, 50));
}

const state = await page.evaluate(() => document.getElementById('state-label')?.textContent);
console.log('HUD state:', state);
console.log('errors:', errors.length ? errors.join('\n') : 'none');

await new Promise((r) => setTimeout(r, 2000));
await page.screenshot({ path: 'smoke.png' });

// Lure the head to face the camera for a front portrait shot.
for (let i = 0; i < 25; i++) {
  await page.mouse.move(640 + Math.sin(i * 0.3) * 40, 520 + Math.cos(i * 0.4) * 20);
  await new Promise((r) => setTimeout(r, 50));
}
await new Promise((r) => setTimeout(r, 2500));
await page.screenshot({ path: 'smoke-face.png' });
await browser.close();
