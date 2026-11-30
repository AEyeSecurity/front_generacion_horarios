import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const output = mkdtempSync(join(tmpdir(), 'shift-story-refinement-'));
const url = process.env.LANDING_URL || 'http://localhost:3000/home';
const browser = await chromium.launch({ headless: true });
const errors = [];
const results = [];
const sizes = [[1920, 1080], [1366, 768], [1240, 860], [768, 1024], [390, 844], [360, 640], [1920, 640]];
const scenes = [['empty', 0, 0], ['complexity', .23, 1], ['conflicts', .39, 2], ['engine', .64, 3], ['optimization', .73, 4], ['resolution', .98, 5]];
const watch = page => {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
};
async function seek(page, progress) {
  await page.locator('[data-schedule-story]').evaluate((el, p) => {
    const top = el.getBoundingClientRect().top + scrollY;
    scrollTo(0, top - 64 + (el.offsetHeight - el.firstElementChild.clientHeight) * p);
  }, progress);
  await page.waitForTimeout(1100);
}
async function geometry(page) {
  return page.locator('[data-schedule-story]').evaluate(el => {
    const board = el.querySelector('[data-story-board]');
    const cards = [...el.querySelectorAll('[data-story-card]')].filter(c => getComputedStyle(c).display !== 'none');
    const rect = board.getBoundingClientRect();
    const chip = el.querySelector('[data-processor]');
    const cr = chip.getBoundingClientRect();
    return {
      animated: el.dataset.animated,
      electric: el.dataset.electric,
      cards: cards.map(c => c.dataset.storyCard),
      ratio: board.offsetWidth / board.offsetHeight,
      firstOpacity: Number(getComputedStyle(cards[0]).opacity),
      chipOpacity: Number(getComputedStyle(chip).opacity),
      chipOverlap: cards.filter(c => { const r = c.getBoundingClientRect(); return r.left < cr.right && r.right > cr.left && r.top < cr.bottom && r.bottom > cr.top; }).map(c => c.dataset.storyCard),
      boardInViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 64 && rect.bottom <= innerHeight,
      overflow: document.documentElement.scrollWidth > innerWidth,
      pulse: getComputedStyle([...el.querySelectorAll('[data-network]')].find(n => getComputedStyle(n).display !== 'none').querySelector('[data-pulse]')).strokeDashoffset,
    };
  });
}
try {
  for (const [width, height] of sizes.filter(([width]) => !process.argv.includes('--mobile-only') || width < 600)) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'es-AR', reducedMotion: 'no-preference', hasTouch: width < 600, isMobile: width < 600 });
    watch(page);
    await page.goto(url, { waitUntil: 'networkidle' });
    await seek(page, 0);
    await page.waitForFunction(() => document.querySelector('[data-schedule-story]')?.dataset.animated === 'true');
    const initial = await geometry(page);
    assert.equal(initial.cards.length, width < 600 ? 5 : width < 1024 ? 8 : 12);
    for (const [name, progress, caption] of scenes) {
      await seek(page, progress);
      const state = await geometry(page);
      assert.equal(state.animated, 'true');
      assert.deepEqual(state.cards, initial.cards);
      assert.ok(Math.abs(state.ratio - 2) < .025, JSON.stringify(state));
      assert.ok(state.boardInViewport, `${width}x${height} ${name}: cropped board ${JSON.stringify(state)}`);
      assert.equal(state.overflow, false);
      assert.equal(await page.locator('[data-caption]').nth(caption).evaluate(el => getComputedStyle(el).visibility), 'visible');
      if (name === 'empty') assert.equal(state.firstOpacity, 0);
      if (name === 'complexity' || name === 'engine') {
        assert.equal(await page.locator('[data-duration]').first().evaluate(el => getComputedStyle(el).opacity), '1');
        assert.equal(await page.locator('[data-assigned]').first().evaluate(el => getComputedStyle(el).visibility), 'hidden');
      }
      if (name === 'engine' || name === 'optimization') {
        assert.equal(state.chipOpacity, 1);

        assert.equal(state.electric, 'true');
        await page.waitForTimeout(400);
        assert.notEqual((await geometry(page)).pulse, state.pulse, 'Pulses must continue without scrolling');
      }
      if (name === 'resolution') {
        assert.equal(await page.locator('[data-assigned]').first().evaluate(el => getComputedStyle(el).opacity), '1');
        assert.equal(await page.locator('[data-duration]').first().evaluate(el => getComputedStyle(el).visibility), 'hidden');
        assert.equal(state.firstOpacity, 1);
        assert.equal(state.chipOpacity, 0);
        assert.notEqual(state.electric, 'true');
      }
      await page.screenshot({ path: join(output, `${width}x${height}-${name}.png`) });
    }
    const transforms = () => page.locator('[data-story-card]').evaluateAll(cards => cards.map(c => getComputedStyle(c).transform));
    await seek(page, .82);
    const completed = await transforms();
    const assignedLabels = () => page.locator('[data-assigned]').evaluateAll(labels => labels.map(el => [el.textContent, getComputedStyle(el).opacity]));
    const completedLabels = await assignedLabels();
    for (const progress of [.85, .9, .95, .99]) {
      await seek(page, progress);
      assert.deepEqual(await transforms(), completed, 'Cards must not move during reveal');
      assert.deepEqual(await assignedLabels(), completedLabels, 'Assigned times must remain unchanged during reveal');
      await page.screenshot({ path: join(output, width + 'x' + height + '-departure-' + progress + '.png') });
    }
    await seek(page, .42);
    assert.equal(await page.locator('[data-duration]').first().evaluate(el => getComputedStyle(el).opacity), '1');
    assert.equal(await page.locator('[data-assigned]').first().evaluate(el => getComputedStyle(el).visibility), 'hidden');
    const docking = await transforms();
    for (const progress of [.5, .56, .62]) {
      await seek(page, progress);
      assert.deepEqual(await transforms(), docking, 'Docking must not displace cards');
    }
    for (const progress of [.73, .64, .39, 0]) {
      await seek(page, progress);
      assert.deepEqual((await geometry(page)).cards, initial.cards);
    }
    assert.equal((await geometry(page)).firstOpacity, 0);
    for (const progress of [6.5 / 12, 7 / 12, 7.5 / 12, 8.5 / 12, 9 / 12, 9.5 / 12]) {
      await seek(page, progress);
      await page.screenshot({ path: join(output, `${width}x${height}-docking-${progress}.png`) });
    }
    await seek(page, 0);
    await page.screenshot({ path: join(output, `${width}x${height}-reverse.png`) });
    // A resize/orientation change rebuilds geometry but preserves DOM identities and scene progress.
    await seek(page, .64);
    await page.setViewportSize({ width: height, height: width });
    await page.waitForTimeout(900);
    await seek(page, .64);
    assert.equal((await geometry(page)).animated, 'true');
    assert.ok((await geometry(page)).boardInViewport);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(500);
    assert.equal(await page.locator('[data-caption]:visible').count(), 6);
    assert.equal((await geometry(page)).animated, undefined);
    assert.equal(await page.locator('[data-pulse]').first().evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.ok(Math.abs((await geometry(page)).ratio - 2) < .025);
    await page.locator('[data-schedule-story]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(output, `${width}x${height}-reduced.png`) });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await seek(page, .64);
    assert.equal((await geometry(page)).animated, 'true');
    if (width < 600) {
      const client = await page.context().newCDPSession(page);
      const before = await page.evaluate(() => scrollY);
      const startY = Math.floor(height * .7);
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: width / 2, y: startY }] });
      for (let delta = 20; delta <= 200; delta += 20) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: width / 2, y: startY - delta }] });
        await page.waitForTimeout(30);
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(800);
      assert.ok(await page.evaluate(start => scrollY > start + 50, before), 'Native touch scrolling must advance the story');
      await client.detach();
    }
    results.push({ width, height, cards: initial.cards.length, scenes: 6, reverse: 'pass', resize: 'pass', reducedMotion: 'pass' });
    console.log('PASS', width, height);
    await page.close();
  }
  const coldReduced = await browser.newPage({ reducedMotion: 'reduce', locale: 'en-US' });
  watch(coldReduced);
  await coldReduced.goto(url, { waitUntil: 'networkidle' });
  assert.equal(await coldReduced.locator('[data-caption]:visible').count(), 6);
  assert.ok((await coldReduced.locator('[data-caption]').last().textContent()).includes('You have the final say.'));
  assert.deepEqual(errors, []);
  writeFileSync(join(output, 'results.json'), JSON.stringify(results, null, 2));
  console.log('Screenshots and results:', output);
} finally { await browser.close(); }
