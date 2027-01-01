'use strict';
// Smoke checks against the actual generated HTML in Chromium.
// Offline browser operation, file download/import and cross-format checks run without network APIs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'test-results', 'release-smoke');
fs.mkdirSync(out, { recursive: true });

async function newPage(browser, file, lang, viewport) {
  const context = await browser.newContext({ locale: lang, viewport, hasTouch: viewport.width <= 600, acceptDownloads: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [], network = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (/^https?:/.test(request.url())) network.push(request.url()); });
  await page.goto(pathToFileURL(path.join(root, file)).href);
  await page.locator('#helpButton').waitFor();
  if ((await page.locator('html').getAttribute('lang')) !== lang) await page.locator('#languageButton').click();
  assert.equal(await page.locator('html').getAttribute('lang'), lang);
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors, network };
}

async function checkDesktop(browser, file, lang) {
  const { context, page, errors, network } = await newPage(browser, file, lang, { width: 1360, height: 900 });
  try {
    const stamp = file.replace(/[^a-z0-9]/gi, '-');
    assert.ok(await page.locator('#abPlayA').isVisible());
    assert.ok(await page.locator('#scoreSvg').isVisible());
    assert.equal(await page.locator('#projectDataPanel').getAttribute('open'), null,
      file + ': project section must start folded');
    assert.equal(await page.locator('#projectFilename').isVisible(), false);
    if (file === 'dist/index.html') {
      await page.locator('#abPreset').selectOption('majorTriad');
      await page.locator('#abPlayB').click();
      await page.locator('#abPlayB[aria-pressed="true"]').waitFor();
      await page.evaluate(() => window.scrollTo({top:0, behavior:'instant'}));
      await page.screenshot({ path: path.join(out, lang === 'ja' ? 'screenshot.png' : 'screenshot-en.png'), animations: 'disabled' });
      await page.locator('#abStop').click();
    }

    await page.locator('#projectDataTitle').click();
    assert.ok(await page.locator('#projectFilename').isVisible());
    assert.ok(await page.locator('#exportProjectButton').isVisible());

    if (file === 'dist/index.html' && lang === 'ja') {
      // JSON filename, parseability and round-trip recovery.
      await page.locator('#projectFilename').fill('調律テスト');
      const jsonPending = page.waitForEvent('download', { timeout: 30000 });
      await page.locator('#exportProjectButton').click();
      const jsonDownload = await jsonPending;
      assert.equal(jsonDownload.suggestedFilename(), '調律テスト.json');
      const jsonPath = path.join(out, 'roundtrip.json');
      await jsonDownload.saveAs(jsonPath);
      const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      assert.equal(json.kind, 'browser-kitty.tuning-compare-project');
      assert.equal(json.appVersion, require('../app.config.json').version);
      assert.ok(json.project?.score && json.project?.abCompare && json.project?.wavExport,
        'JSON project payload must retain complete state');

      await page.locator('#tuningType').selectOption('just');
      assert.equal(await page.locator('#tuningType').inputValue(), 'just');
      await page.locator('#projectFileInput').setInputFiles(jsonPath);
      await page.locator('#appConfirmDialog').waitFor({ state: 'visible' });
      await page.locator('#appConfirmCancel').click();
      assert.equal(await page.locator('#tuningType').inputValue(), 'just', 'cancel must preserve existing project');
      await page.locator('#projectFileInput').setInputFiles(jsonPath);
      await page.locator('#appConfirmDialog').waitFor({ state: 'visible' });
      await page.locator('#appConfirmOk').click();
      assert.equal(await page.locator('#tuningType').inputValue(), 'equal', 'import must restore saved tuning');

      // A-only WAV should work even with an invalid B reference frequency.
      await page.locator('#scoreSamplesTitle').click();
      await page.locator('[data-score-sample="majorThird"]').click();
      assert.ok((await page.locator('#scoreSvg .note-head').count()) > 0, 'example must create score notes');
      await page.locator('#abBReferenceFrequency').fill('0');
      await page.locator('#abBReferenceFrequency').dispatchEvent('change');
      await page.locator('#wavTarget').selectOption('a');
      assert.equal(await page.locator('#wavFilename + .filename-extension').textContent(), '.wav');
      await page.locator('#wavFilename').fill('単独Aテスト.wav');
      const wavPending = page.waitForEvent('download', { timeout: 45000 });
      await page.locator('#exportWavButton').click();
      const wavDownload = await wavPending;
      assert.equal(wavDownload.suggestedFilename(), '単独Aテスト.wav');
      const wavPath = path.join(out, 'a-only.wav');
      await wavDownload.saveAs(wavPath);
      const buf = fs.readFileSync(wavPath);
      assert.ok(buf.length > 44, 'WAV must contain audio samples');
      assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
      assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
      assert.equal(buf.readUInt16LE(20), 1, 'PCM codec');
      assert.equal(buf.readUInt16LE(22), 1, 'mono channel');
      assert.equal(buf.readUInt16LE(34), 16, '16-bit samples');
      assert.ok([44100, 48000].includes(buf.readUInt32LE(24)), 'supported sample rate');
      // B-only should ignore invalid A; the A/B combination should encode at both rates.
      await page.locator('#abBReferenceFrequency').fill('440');
      await page.locator('#abBReferenceFrequency').dispatchEvent('change');
      await page.locator('#abAReferenceFrequency').fill('0');
      await page.locator('#abAReferenceFrequency').dispatchEvent('change');
      await page.locator('#wavTarget').selectOption('b');
      await page.locator('#wavSampleRate').selectOption('44100');
      await page.locator('#wavFilename').fill('b-only-test');
      const bPending = page.waitForEvent('download', { timeout: 45000 });
      await page.locator('#exportWavButton').click();
      const bDownload = await bPending;
      assert.equal(bDownload.suggestedFilename(), 'b-only-test.wav');
      const bPath = path.join(out, 'b-only.wav');
      await bDownload.saveAs(bPath);
      const bBuffer = fs.readFileSync(bPath);
      assert.equal(bBuffer.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bBuffer.readUInt16LE(22), 1);
      assert.equal(bBuffer.readUInt16LE(34), 16);
      assert.equal(bBuffer.readUInt32LE(24), 44100);

      await page.locator('#abAReferenceFrequency').fill('440');
      await page.locator('#abAReferenceFrequency').dispatchEvent('change');
      await page.locator('#wavTarget').selectOption('ab');
      await page.locator('#wavSampleRate').selectOption('48000');
      await page.locator('#wavFilename').fill('ab-comparison-test');
      const bothPending = page.waitForEvent('download', { timeout: 45000 });
      await page.locator('#exportWavButton').click();
      const bothDownload = await bothPending;
      assert.equal(bothDownload.suggestedFilename(), 'ab-comparison-test.wav');
      const bothPath = path.join(out, 'ab-comparison.wav');
      await bothDownload.saveAs(bothPath);
      const bothBuffer = fs.readFileSync(bothPath);
      assert.equal(bothBuffer.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bothBuffer.toString('ascii', 8, 12), 'WAVE');
      assert.equal(bothBuffer.readUInt16LE(22), 1);
      assert.equal(bothBuffer.readUInt16LE(34), 16);
      assert.equal(bothBuffer.readUInt32LE(24), 48000);
      assert.ok(bothBuffer.length > bBuffer.length, 'A/B WAV includes both sides and the separator');
    }
    await page.locator('#projectDataTitle').click();
    assert.equal(await page.locator('#projectFilename').isVisible(), false, 'project drawer re-closes');
    assert.deepEqual(errors, [], file + ' ' + lang + ' console errors');
    assert.deepEqual(network, [], file + ' ' + lang + ' runtime network');
    console.log('PASS desktop ' + stamp + ' ' + lang);
  } finally { await context.close(); }
}

async function checkMobile(browser, lang) {
  const { context, page, errors, network } = await newPage(browser, 'dist/index.html', lang, { width: 393, height: 844 });
  try {
    assert.ok(await page.locator('.app-mobile-bottom-bar').isVisible());
    if (lang === 'ja') {
      await page.locator('[data-mobile-key="score"]').tap();
      await page.locator('#scoreSamplesTitle').tap();
      await page.locator('[data-score-sample="scale"]').tap();
      await page.locator('#scoreSamplesTitle').tap();
      await page.locator('#scoreSvg .score-note-hitbox').nth(1).tap();
      await page.locator('#scoreMobileThirdAbove').tap();
      await page.locator('#scoreMobileSelectedDuration').selectOption('0.5');
      await page.locator('#appToast.show').waitFor({ state: 'hidden' });
      await page.locator('#scorePlayA').evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
      await page.screenshot({ path: path.join(out, 'screenshot-mobile.png'), animations: 'disabled' });
    }
    for (const target of ['score', 'tuning', 'sound', 'compare']) {
      await page.locator('[data-mobile-key="' + target + '"]').click();
      assert.equal(await page.locator('[data-mobile-key="' + target + '"]').getAttribute('aria-current'), 'page');
    }
    await page.locator('[data-mobile-key="tuning"]').click();
    assert.equal(await page.locator('#projectFilename').isVisible(), false);
    await page.locator('#projectDataTitle').click();
    const exportButton = page.locator('#exportProjectButton');
    await exportButton.scrollIntoViewIfNeeded();
    assert.ok(await exportButton.isVisible());
    // Scrolling to the bottom must expose the last action above the fixed nav.
    // scrollIntoViewIfNeeded() alone ignores overlays because they are still inside the viewport.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.waitForTimeout(80);
    const btn = await exportButton.boundingBox();
    const nav = await page.locator('.app-mobile-bottom-bar').boundingBox();
    const bottomGeometry = await page.evaluate(() => ({ scrollY, scrollHeight: document.documentElement.scrollHeight, innerHeight }));
    console.log('MOBILE PROJECT POSITION ' + lang + ' ' + JSON.stringify({ btn, nav, bottomGeometry }));
    assert.ok(btn && nav && btn.y + btn.height <= nav.y + 1,
      'project export button must be reachable above the fixed bottom bar at the end of scrolling');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
    assert.deepEqual(errors, [], 'mobile ' + lang + ' console errors');
    assert.deepEqual(network, [], 'mobile ' + lang + ' runtime network');
    console.log('PASS mobile ' + lang);
  } finally { await context.close(); }
}

async function checkPhoneScore(browser, lang, width, height) {
  const { context, page, errors, network } = await newPage(browser, 'dist/index.html', lang, { width, height });
  try {
    await page.locator('[data-mobile-key="score"]').tap();
    // Put the bottom staff at the edge of the visible area before opening the editor.
    const staff = page.locator('#scoreSvg .score-hitbox').last();
    await staff.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    const box = await staff.boundingBox();
    await page.touchscreen.tap(box.x + box.width * .06, box.y + box.height * .86);
    await page.locator('#scoreMobileEditor').waitFor();
    const checkSelection = async () => {
      const [header, selection, editor, quick, nav] = await Promise.all([
        '.app-header', '#scoreSvg .chord-selection', '#scoreMobileEditor', '.score-mobile-quick-tools', '#appMobileBottomBar'
      ].map(selector => page.locator(selector).boundingBox()));
      assert.ok(header.y + header.height <= selection.y && selection.y + selection.height <= editor.y,
        'selected notes must be visible between the header and editor');
      assert.ok(editor.y + editor.height <= quick.y && quick.y + quick.height <= nav.y && nav.y + nav.height <= height + 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow');
    };
    await checkSelection();
    await page.locator('#scoreMobileQuickDuration').selectOption('0.5');
    const duration = page.locator('#scoreMobileSelectedDuration');
    assert.equal(await duration.inputValue(), '1', 'input duration must not resize a selected note');
    await page.locator('#scoreMobileThirdAbove').tap();
    await duration.selectOption('2');
    assert.equal(await page.locator('#scoreSvg .note-head.open').count(), 2);
    await checkSelection();
    await page.locator('#scoreMobileDelete').tap();
    await page.locator('#appToastAction').tap();
    assert.equal(await page.locator('#scoreSvg .note-head.open').count(), 2, 'Undo restores the chord');
    await page.locator('[data-mobile-key="tuning"]').tap();
    assert.equal(await page.locator('#scoreMobileEditor').isVisible(), false);
    await page.locator('[data-mobile-key="score"]').tap();
    // Returning to the score redraws the staff on the next frame.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await checkSelection();
    await page.locator('#scorePlayA').tap();
    await page.locator('#scorePlayA[aria-pressed="true"]').waitFor();
    await page.locator('#scoreStop').tap();
    await page.locator('#wavTarget').selectOption('a');
    const download = page.waitForEvent('download');
    await page.locator('#exportWavButton').tap();
    assert.ok((await download).suggestedFilename().endsWith('.wav'));
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log('PASS phone score ' + lang + ' ' + width + 'x' + height);
  } finally { await context.close(); }
}

async function main() {
  const browser = await chromium.launch();
  try {
    for (const file of ['dist/index.html', 'dist/index.self-extract.html', 'tuning-compare.html']) {
      for (const lang of ['ja', 'en']) await checkDesktop(browser, file, lang);
    }
    for (const lang of ['ja', 'en']) {
      await checkMobile(browser, lang);
      await checkPhoneScore(browser, lang, 360, 740);
      await checkPhoneScore(browser, lang, 320, 640);
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
