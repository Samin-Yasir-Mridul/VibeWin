// Real-UI tests for the play queue: drag-to-reorder, cancel, click, remove, auto-scroll, enter motion.
const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const { startServer, launchBrowser, openApp, rowTitles, savedQueue, settled, rowCenter, dragTo } = require('./harness');

const songs = (n) => Array.from({ length: n }, (_, i) => `Song ${i + 1}`);

describe('play queue', () => {
  let server, browser, page, errors;

  before(async () => {
    server = await startServer();
    browser = await launchBrowser();
  });
  after(async () => {
    await browser.close();
    await server.close();
  });
  afterEach(async () => {
    if (page) await page.close();
    page = null;
  });
  const open = async (seed) => ({ page, errors } = await openApp(browser, server.url, seed));

  describe('8 queued songs', () => {
    beforeEach(() => open({ tracks: 14, queued: 8 }));

    it('renders rows with grips; context rows are not draggable', async () => {
      assert.deepStrictEqual(await rowTitles(page), songs(8));
      assert.strictEqual(await page.locator('#q-up-list .q-handle').count(), 8);
      assert.strictEqual(await page.locator('#q-ctx-list .q-handle').count(), 0);
    });

    it('drags a row down: gap opens, row glides in without jumping, order persists, nothing plays', async () => {
      const target = (await rowCenter(page, 3)).y + 8;
      await dragTo(page, 0, target, { hold: 450, release: false });
      assert.ok(await page.evaluate(() => document.body.classList.contains('q-dragging')));
      const tf = await page.evaluate(() => [...document.querySelectorAll('#q-up-list .q-item')].map((e) => getComputedStyle(e).transform));
      assert.notStrictEqual(tf[0], 'none', 'lifted row follows the pointer');
      assert.ok(tf.slice(1, 4).every((t) => t !== 'none'), 'rows 1-3 slide up to open the gap');
      assert.ok(tf.slice(4).every((t) => t === 'none'), 'rows 4+ stay put');

      await page.mouse.up();
      const tops = await page.evaluate(
        () =>
          new Promise((resolve) => {
            const out = [];
            const t0 = performance.now();
            const tick = () => {
              const el = [...document.querySelectorAll('#q-up-list .q-item')].find((e) => e.querySelector('.q-item-title').textContent === 'Song 1');
              if (el) out.push(el.getBoundingClientRect().top);
              if (performance.now() - t0 < 800) requestAnimationFrame(tick);
              else resolve(out);
            };
            tick();
          }),
      );
      const maxStep = Math.max(...tops.slice(1).map((t, i) => Math.abs(t - tops[i])));
      assert.ok(maxStep < 30, `dropped row moved ${maxStep.toFixed(1)}px in one frame (should glide)`);

      await settled(page);
      assert.deepStrictEqual(await rowTitles(page), ['Song 2', 'Song 3', 'Song 4', 'Song 1', ...songs(8).slice(4)]);
      await page.waitForFunction(() => true);
      await page.waitForTimeout(1200);
      assert.deepStrictEqual((await savedQueue(page)).slice(0, 5), ['s2.mp3', 's3.mp3', 's4.mp3', 's1.mp3', 's5.mp3']);
      assert.strictEqual((await rowTitles(page)).length, 8, 'a drag never starts playback');
    });

    it('Escape cancels a drag', async () => {
      const before = await rowTitles(page);
      await dragTo(page, 5, (await rowCenter(page, 1)).y, { hold: 200, release: false });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await settled(page);
      assert.deepStrictEqual(await rowTitles(page), before);
    });

    it('dragging the last row all the way to the top puts it first', async () => {
      await dragTo(page, 7, (await rowCenter(page, 0)).y - 4, { hold: 300 });
      await settled(page);
      assert.deepStrictEqual(await rowTitles(page), ['Song 8', ...songs(7)]);
    });

    it('a plain click still plays that queued song', async () => {
      const { x, y } = await rowCenter(page, 2);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 1, y + 1);
      await page.mouse.up();
      await page.waitForFunction(() => document.querySelector('#q-now .q-item-title')?.textContent === 'Song 3');
      assert.strictEqual((await rowTitles(page)).length, 7);
    });

    it('removing a row folds it shut, then the rest flow up', async () => {
      const before = await rowTitles(page);
      const row = page.locator('#q-up-list .q-item').nth(1);
      await row.hover();
      const h0 = (await row.boundingBox()).height;
      await row.locator('.q-item-btns button').click();
      await page.waitForTimeout(150);
      const mid = await page.evaluate(() => document.querySelectorAll('#q-up-list .q-item')[1].getBoundingClientRect().height);
      assert.ok(mid < h0 - 2, `row should be collapsing (${h0} -> ${mid})`);
      await page.waitForFunction(() => document.querySelectorAll('#q-up-list .q-item').length === 7);
      assert.deepStrictEqual(await rowTitles(page), before.filter((_, i) => i !== 1));
    });

    it('has no console or page errors', async () => {
      await dragTo(page, 0, (await rowCenter(page, 2)).y, { hold: 200 });
      await settled(page);
      assert.deepStrictEqual(errors, []);
    });
  });

  describe('30 queued songs', () => {
    beforeEach(() => open({ tracks: 40, queued: 30 }));

    it('Up Next text lines up with the Next From list', async () => {
      const xs = await page.evaluate(() => ['#q-up-list .q-item-title', '#q-ctx-list .q-item-title'].map((s) => document.querySelector(s).getBoundingClientRect().left));
      assert.ok(Math.abs(xs[0] - xs[1]) < 0.5, `${xs[0]} vs ${xs[1]}`);
    });

    it('holding a dragged row near the bottom edge auto-scrolls, and the drop keeps the scroll position', async () => {
      const box = await page.locator('#queue-scroll').boundingBox();
      await dragTo(page, 0, box.y + box.height - 10, { hold: 1600, release: false, steps: 14 });
      const scrolled = await page.evaluate(() => document.getElementById('queue-scroll').scrollTop);
      assert.ok(scrolled > 150, `scrollTop=${scrolled}`);
      await page.mouse.up();
      await settled(page);
      const order = await rowTitles(page);
      assert.ok(order.indexOf('Song 1') >= 10, `Song 1 landed at ${order.indexOf('Song 1')}`);
      assert.deepStrictEqual([...order].sort((a, b) => a.slice(5) - b.slice(5)), songs(30), 'nothing lost or duplicated');
      assert.ok((await page.evaluate(() => document.getElementById('queue-scroll').scrollTop)) > 100);
    });

    it('a newly queued song plays the enter animation', async () => {
      await page.evaluate(() => {
        window.__enter = 0;
        new MutationObserver((ms) => ms.forEach((m) => { if (m.target.classList && m.target.classList.contains('q-enter')) window.__enter++; })).observe(
          document.getElementById('q-up-list'),
          { childList: true, attributes: true, subtree: true, attributeFilter: ['class'] },
        );
      });
      const row = page.locator('.track-row').nth(10);
      await row.hover();
      await row.locator('button[title="Add to Queue"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#q-up-list .q-item').length === 31);
      assert.ok((await page.evaluate(() => window.__enter)) >= 1);
    });
  });
});
