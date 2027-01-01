import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const config = JSON.parse(read('app.config.json'));
const spec = read('APP_SPEC.md');
const en = read('README.md');
const ja = read('README.ja.md');
const html = read('src/index.template.html');
const changelog = read('CHANGELOG.md');
const offline = read('VERIFY_OFFLINE.md');

test('release version and changelog agree across documentation', () => {
  assert.match(config.version, /^\d+\.\d+\.\d+$/);
  assert.match(spec, new RegExp('\\*\\*Version:\\*\\* ' + config.version.replace(/\./g, '\\.')));
  assert.equal(changelog.match(/^## (\d+\.\d+\.\d+)\b/m)?.[1], config.version, 'latest version in the changelog');
  assert.match(config.description, /1–16 measures/);
  assert.match(config.descriptionJa, /1〜16小節/);
  for (const [name, text] of [['English README', en], ['Japanese README', ja]]) {
    assert.ok(text.includes('badge/version-v' + config.version + '-'), name + ' version badge is stale');
  }
});

test('documentation describes overlap-safe editing, not removed-note overwrite', () => {
  assert.doesNotMatch(spec, /### Covered-note overwrite/);
  assert.doesNotMatch(spec, /inserting a long note removes later events covered/);
  assert.match(spec, /overlapping note, chord and rest input is refused/);
  assert.match(spec, /changing 4\/4 to 3\/4/);
  assert.match(en, /Overlap-safe editing/);
  assert.match(ja, /既存の音符・休符と重なる入力/);
});

test('bilingual save/load and WAV documentation reflects the actual controls', () => {
  assert.match(html, /<details class="project-data-panel" id="projectDataPanel">/);
  assert.match(html, /<summary id="projectDataTitle" data-i18n="projectTitle">/);
  assert.match(en, /Save or load a project/);
  assert.match(ja, /プロジェクトを保存・読み込む/);
  assert.match(en, /selected tuning side\(s\)/);
  assert.match(ja, /選択した側の音律/);
  assert.doesNotMatch(en, /WAV exports use a snapshot of both tunings/);
  assert.doesNotMatch(ja, /WAVは開始時点の両方の音律と譜面/);
  assert.match(html, /In Tuning, expand Save or load a project/);
  assert.match(html, /プロジェクトを保存・復元するには、「音律」の/);
});

test('offline instructions, licenses, and screenshot references remain present', () => {
  assert.match(offline, /## Tuning Compare release smoke check/);
  assert.match(offline, /A only/);
  assert.match(offline, /Save or load a project/);
  assert.match(read('LICENSE'), /^MIT License/);
  assert.match(read('THIRD_PARTY_NOTICES.md'), /Noto Music/);
  assert.match(read('THIRD_PARTY_NOTICES.md'), /SIL OPEN FONT LICENSE/);
  assert.match(html, /<template id="embedded-license-notices" data-licenses="MIT OFL-1\.1">/);
  assert.match(html, /Copyright 2018 Google Inc\. All Rights Reserved\./);
  assert.match(html, /Permission is hereby granted, free of charge/);
  assert.match(html, /SIL OPEN FONT LICENSE Version 1\.1/);
  const embedded = html.match(/<template id="embedded-license-notices"[^>]*>([\s\S]*?)<\/template>/)?.[1] || '';
  assert.ok(embedded.includes(read('LICENSE').trim()), 'standalone source must contain the complete MIT license');
  assert.ok(embedded.includes(read('THIRD_PARTY_NOTICES.md').trim()), 'standalone source must contain the complete OFL notice');
  if (process.env.TEST_HTML) {
    const generated = fs.readFileSync(process.env.TEST_HTML, 'utf8');
    assert.ok(generated.includes('<template id="embedded-license-notices"'), 'generated standalone must include the license template');
    assert.ok(generated.includes(read('THIRD_PARTY_NOTICES.md').trim()), 'generated standalone must contain the complete OFL notice');
  }
  for (const asset of ['assets/screenshot.png', 'assets/screenshot-en.png', 'assets/screenshot-mobile.png', 'assets/favicon.svg']) {
    assert.ok(fs.statSync(path.join(root, asset)).size > 0, asset + ' must not be empty');
  }
  assert.match(en, /assets\/screenshot-en\.png/);
  assert.match(ja, /assets\/screenshot\.png/);
});


test('release screenshots match current desktop and smartphone targets', () => {
  for (const [name, expectedWidth, expectedHeight] of [
    ['screenshot.png', 1360, 900],
    ['screenshot-en.png', 1360, 900],
    ['screenshot-mobile.png', 393, 844],
  ]) {
    const file = fs.readFileSync(path.join(root, 'assets', name));
    assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', name + ' should be PNG');
    assert.equal(file.readUInt32BE(16), expectedWidth, name + ' width');
    assert.equal(file.readUInt32BE(20), expectedHeight, name + ' height');
  }
});
