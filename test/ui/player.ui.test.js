// Real-UI tests for the sleep timer and the output-device picker.
const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert');
const { startServer, launchBrowser, openApp, rowCenter } = require('./harness');

describe('sleep timer & output device', () => {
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
  const open = async (seed, extra) => ({ page, errors } = await openApp(browser, server.url, seed, extra));

  const isPlaying = () => page.evaluate(() => document.getElementById('play').classList.contains('playing'));
  const startPlaying = async () => {
    const { x, y } = await rowCenter(page, 0);
    await page.mouse.click(x, y);
    await page.waitForFunction(() => document.getElementById('play').classList.contains('playing'));
  };
  const openPopover = () => page.click('#opts');
  const chip = (label) => page.locator('#sleep-chips .opt-chip', { hasText: label });

  const outputs = (list) => ({
    script: (devices) => {
      window.__sinks = [];
      AudioContext.prototype.setSinkId = async function (id) { window.__sinks.push(id); };
      navigator.mediaDevices.enumerateDevices = async () => devices;
    },
    arg: list,
  });
  const D = (kind, deviceId, label) => ({ kind, deviceId, label, groupId: 'g' });
  const two = [
    D('audiooutput', 'default', 'Default - Speakers'),
    D('audiooutput', 'communications', 'Communications'),
    D('audiooutput', 'dev-a', 'Speakers'),
    D('audiooutput', 'dev-b', ''),
    D('audioinput', 'mic', 'Microphone'),
  ];

  describe('popover', () => {
    it('opens from the moon button and closes on outside click and Escape', async () => {
      await open();
      const hidden = () => page.evaluate(() => document.getElementById('opts-pop').classList.contains('hidden'));
      assert.ok(await hidden());
      await openPopover();
      assert.ok(!(await hidden()));
      await page.mouse.click(300, 600);
      assert.ok(await hidden(), 'outside click closes it');
      await openPopover();
      await page.keyboard.press('Escape');
      assert.ok(await hidden(), 'Escape closes it');
      assert.deepStrictEqual(errors, []);
    });

    it('is opaque: nothing from the library shows through the popover', async () => {
      await open({ tracks: 40, queued: 8 }, outputs(two)); // with devices listed the popover is tall enough to reach the library rows
      await openPopover();
      await page.waitForSelector('#out-row:not(.hidden)');
      await page.waitForTimeout(300); // let the open state settle
      const box = await page.locator('#opts-pop').boundingBox();
      // Inset past the rounded corners and the drop shadow, where the library legitimately shows.
      const inset = 14;
      const clip = {
        x: Math.ceil(box.x) + inset,
        y: Math.ceil(box.y) + inset,
        width: Math.floor(box.width) - inset * 2,
        height: Math.floor(box.height) - inset * 2,
      };
      const withLibrary = await page.screenshot({ clip });
      await page.evaluate(() => { document.getElementById('library').style.visibility = 'hidden'; });
      const withoutLibrary = await page.screenshot({ clip });
      // Identical pixels means the library contributes nothing inside the popover's area.
      // (Hit-testing can't check this: the library's heart icons ignore pointer events but still paint.)
      assert.ok(withLibrary.equals(withoutLibrary), 'library content is visible through or on top of the popover');
    });
  });

  describe('sleep timer', () => {
    it('arming a timer shows the countdown and highlights the button; Off clears it', async () => {
      await open();
      await openPopover();
      await chip('15 min').click();
      assert.match(await page.textContent('#sleep-left'), /^1[45]:\d\d left$/);
      assert.ok(await page.evaluate(() => document.getElementById('opts').classList.contains('on')));
      assert.strictEqual(await chip('15 min').getAttribute('aria-pressed'), 'true');
      await chip('Off').click();
      assert.strictEqual(await page.textContent('#sleep-left'), '');
      assert.ok(!(await page.evaluate(() => document.getElementById('opts').classList.contains('on'))));
    });

    it('when time is up the music fades out and pauses, and the timer resets', async () => {
      await open();
      await startPlaying();
      await page.clock.install();
      await openPopover();
      await chip('15 min').click();
      await page.clock.runFor(15 * 60 * 1000 + 1500);
      assert.strictEqual(await page.textContent('#sleep-left'), 'fading out…');
      assert.ok(await isPlaying(), 'still playing during the fade');
      await page.clock.runFor(5000);
      assert.ok(!(await isPlaying()), 'paused after the fade');
      assert.strictEqual(await page.textContent('#sleep-left'), '');
      assert.strictEqual(await page.inputValue('#vol'), '0.5', 'volume slider untouched');
      assert.deepStrictEqual(errors, []);
    });

    it('touching the volume during the fade means you are awake: the sleep is cancelled', async () => {
      await open();
      await startPlaying();
      await page.clock.install();
      await openPopover();
      await chip('15 min').click();
      await page.clock.runFor(15 * 60 * 1000 + 1500);
      assert.strictEqual(await page.textContent('#sleep-left'), 'fading out…');
      await page.locator('#vol').fill('0.7');
      await page.clock.runFor(8000);
      assert.ok(await isPlaying(), 'playback continues');
      assert.strictEqual(await page.textContent('#sleep-left'), '');
    });

    it('"End of track" stops after the current song and cues the next one, paused', async () => {
      await open({ audioSeconds: 2 });
      await startPlaying();
      await openPopover();
      await chip('End of track').click();
      assert.strictEqual(await page.textContent('#sleep-left'), 'after this track');
      await page.waitForFunction(
        () => !document.getElementById('play').classList.contains('playing') && document.querySelector('#q-now .q-item-title')?.textContent === 'Song 2',
        null,
        { timeout: 8000 },
      );
      assert.strictEqual(await page.textContent('#sleep-left'), '', 'timer clears itself once it has fired');
      assert.ok(!(await page.evaluate(() => document.getElementById('opts').classList.contains('on'))));
    });
  });

  describe('output device', () => {
    const lastSink = () => page.evaluate(() => window.__sinks[window.__sinks.length - 1]);

    it('lists real outputs (not mics or virtual entries), with fallback names for unlabeled ones', async () => {
      await open({}, outputs(two));
      await openPopover();
      await page.waitForSelector('#out-row:not(.hidden)');
      assert.deepStrictEqual(await page.locator('#out-select option').allTextContents(), ['System default', 'Speakers', 'Audio output 2']);
    });

    it('choosing a device routes audio there and remembers it across restarts', async () => {
      await open({}, outputs(two));
      await openPopover();
      await page.waitForSelector('#out-row:not(.hidden)');
      await page.selectOption('#out-select', 'dev-a');
      assert.strictEqual(await lastSink(), 'dev-a');
      await page.reload();
      await page.waitForSelector('#q-up-list .q-item');
      await page.waitForFunction(() => window.__sinks.includes('dev-a'));
      await openPopover();
      await page.waitForSelector('#out-row:not(.hidden)');
      assert.strictEqual(await page.inputValue('#out-select'), 'dev-a');
      await page.selectOption('#out-select', '');
      assert.strictEqual(await lastSink(), '', 'back to system default');
    });

    it('a remembered device that is no longer plugged in falls back to the default', async () => {
      await open({}, outputs(two));
      await page.evaluate(() => localStorage.setItem('vibewin.outputDevice', 'unplugged-id'));
      await page.reload();
      await page.waitForSelector('#q-up-list .q-item');
      await page.waitForFunction(() => window.__sinks.includes(''));
      assert.strictEqual(await page.evaluate(() => localStorage.getItem('vibewin.outputDevice')), '');
    });

    it('is hidden when there is only one output to choose from', async () => {
      await open({}, outputs([D('audiooutput', 'default', 'Default'), D('audiooutput', 'dev-a', 'Speakers')]));
      await openPopover();
      await page.waitForTimeout(300);
      assert.ok(await page.evaluate(() => document.getElementById('out-row').classList.contains('hidden')));
    });
  });
});
