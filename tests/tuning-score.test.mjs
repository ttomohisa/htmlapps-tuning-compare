import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, project, tick } from './helpers.mjs';

const storageKey = 'tuning-compare:settings';
const event = (id, start, duration, ...pitches) => ({
  id, start, duration, rest: !pitches.length, notes: pitches.map(note => ({ note, display: note, accidental: 'natural' }))
});

function fixture(t, autosave) {
  const app = loadApp({ beforeParse(w) {
    if (autosave) w.localStorage.setItem(storageKey, JSON.stringify(autosave));
    w.AudioContext = class {};
    w.OfflineAudioContext = class {};
  } });
  t.after(() => app.close());
  const find = selector => app.document.querySelector(selector);
  const change = (selector, value) => {
    const field = find(selector);
    field.value = String(value);
    field.dispatchEvent(new app.window.Event('change', { bubbles: true }));
  };
  return { ...app, find, change };
}

test('invalid inspector references survive redraws without changing the single note or custom tuning', async t => {
  const { api, document, find, change, errors } = fixture(t);
  const played = [];
  api.engine.play = async frequencies => { played.push(...frequencies); };
  const row = () => [...document.querySelectorAll('#tuningTableBody tr')].find(tr => tr.cells[0].textContent === 'A4');
  const reference = find('#referenceFrequency');
  const chip = find('.note-chip[data-note="A4"]');
  const single = find('#singleFrequency');
  const original = { ...api.tuningEngine.custom };
  change('#referenceFrequency', 432);
  assert.equal(row().cells[1].textContent, '432.000 Hz');
  row().querySelector('button').click();
  assert.equal(single.value, '432.000');
  for (const invalid of ['', '0', '19.99', '20000.01']) {
    change('#referenceFrequency', invalid);
    assert.equal(reference.value, invalid);
    assert.equal(reference.getAttribute('aria-invalid'), 'true');
    assert.equal(find('#referenceError').hidden, false);
    assert.match(find('#referenceError').textContent, /20,000/);
    find('#languageButton').click();
    assert.equal(row().cells[1].textContent, '—');
    assert.equal(chip.querySelector('small').textContent, '—');
    assert.equal(row().querySelector('button').disabled, true);
    assert.equal(chip.disabled, true);
    row().querySelector('button').click();
    chip.click();
    find('#copyToCustomButton').click();
    assert.equal(find('#tuningType').value, 'equal');
    change('#tuningType', 'custom');
    change('#customEditMode', 'cents');
    assert.equal(row().cells[1].textContent, '—');
    assert.doesNotMatch(find('#tuningTableBody').textContent, /NaN|Infinity/);
    assert.deepEqual({ ...api.tuningEngine.custom }, original);
    assert.equal(single.value, '432.000');
    assert.deepEqual(played, [432]);
    change('#tuningType', 'equal');
  }
  for (const valid of [20, 20000, 435]) {
    change('#referenceFrequency', valid);
    assert.equal(reference.getAttribute('aria-invalid'), 'false');
    assert.equal(find('#referenceError').hidden, true);
    assert.equal(row().cells[1].textContent, valid.toFixed(3) + ' Hz');
    assert.equal(chip.disabled, false);
    chip.click();
  }
  await tick();
  assert.deepEqual(played, [432, 20, 20000, 435]);
  assert.deepEqual(errors, []);
});

test('live playback and WAV reject a single invalid pitch anywhere on the requested side', async t => {
  const { api, change, find, window, downloads } = fixture(t);
  const played = [];
  let renders = 0;
  api.engine.playScore = async sequence => { played.push(sequence); };
  window.OfflineAudioContext = class { constructor() { renders++; } };
  api.scoreState.events = [event(1, 0, 1, 'A4'), event(2, 1, 1), event(3, 2, 1, 'A4', 'C6')];
  api.renderScore();
  const before = JSON.stringify(api.scoreState.events);
  for (const side of ['A', 'B']) {
    const other = side === 'A' ? 'B' : 'A';
    change('#ab' + side + 'ReferenceFrequency', 10000);
    find('#scorePlay' + side).click();
    assert.equal(played.length, 0);
    assert.match(find('#scoreStatus').textContent, /A\/B tuning frequency/);
    for (const target of [side.toLowerCase(), 'ab']) {
      change('#wavTarget', target);
      await api.exportScoreWav();
      assert.match(find('#wavExportStatus').textContent, /A\/B tuning frequency/);
      assert.equal(renders, 0);
      assert.equal(downloads.length, 0);
    }
    find('#scorePlay' + other).click();
    assert.equal(played.length, 1);
    assert.deepEqual(Array.from(played.pop(), item => item.frequencies.length), [1, 0, 2]);
    assert.equal(JSON.stringify(api.scoreState.events), before);
    change('#ab' + side + 'ReferenceFrequency', 440);
  }
});

test('JSON overlap checks precede confirmation, preserve the project and allow adjacent events in any order', async t => {
  const app = fixture(t);
  const { api, find, window } = app;
  api.addScoreInput(0, 1);
  window.dispatchEvent(new window.Event('pagehide'));
  const original = JSON.stringify(api.currentSettings());
  const stored = window.localStorage.getItem(storageKey);
  let confirmations = 0;
  window.AppConfirm = { ask: async () => { confirmations++; return true; } };
  const doc = project(app);
  doc.project.referenceFrequency = '432';
  const importFile = () => api.importProjectFile(new File([JSON.stringify(doc)], 'score.json'));
  for (const events of [
    [event(1, 0, 2, 'C4'), event(2, 1, 1, 'E4')],
    [event(2, '1', 1), event(1, '0', '2', 'A4', 'C5')],
    [event(1, 0, 1), event(2, 0, 1, 'G4')],
    [event(2, .25, .5), event(1, 0, 2)]
  ]) {
    doc.project.score.events = events;
    await importFile();
    assert.equal(confirmations, 0);
    assert.ok(find('#projectDataStatus').classList.contains('error'));
    assert.equal(JSON.stringify(api.currentSettings()), original);
    assert.equal(window.localStorage.getItem(storageKey), stored);
    assert.equal(api.scoreState.undo.length, 1);
  }
  doc.project.score.events = [event(2, '2', 1), event(1, '0', '2', 'C4', 'E4')];
  await importFile();
  assert.equal(confirmations, 1);
  assert.equal(find('#referenceFrequency').value, '432');
  assert.deepEqual(Array.from(api.scoreSequenceForSide('a'), e => e.visualStartBeat), [0, 2]);
});

test('an overlapping legacy autosave stays editable but silent until repaired, including after Undo', async t => {
  const events = [event(2, 1, 1), event(1, 0, 2, 'C4')];
  const { api, find, window, downloads } = fixture(t, { referenceFrequency: '432', score: { events } });
  assert.equal(find('#referenceFrequency').value, '432');
  assert.equal(api.scoreState.events.length, 2);
  const guarded = blocked => {
    assert.equal(find('#scoreOverlapWarning').hidden, !blocked);
    for (const id of ['scorePlayA', 'scorePlayB', 'exportWavButton']) assert.equal(find('#' + id).disabled, blocked);
  };
  guarded(true);
  let renders = 0;
  window.OfflineAudioContext = class { constructor() { renders++; } };
  await api.exportScoreWav();
  assert.equal(renders, 0);
  assert.equal(downloads.length, 0);
  api.scoreState.selectedId = 2;
  api.renderScore();
  find('#scoreDelete').click();
  guarded(false);
  find('#scoreUndo').click();
  guarded(true);
  find('#scoreRedo').click();
  guarded(false);
});

test('selected duration is independent of the input tools and edits notes, chords and rests in one undo step', t => {
  const { api, find, change, window } = fixture(t);
  const state = api.scoreState;
  const desktop = '#scoreSelectedDuration', phone = '#scoreMobileSelectedDuration';
  assert.equal(find('#scoreDurationEdit').hidden, true);
  api.addScoreInput(0, 0);
  find('#scoreDurationGroup [data-duration="2"]').click();
  assert.equal(state.events[0].duration, 1);
  change(desktop, .5);
  assert.equal(state.duration, 2);
  assert.equal(find(phone).value, '0.5');
  assert.equal(state.events[0].duration, .5);
  api.addScoreInput(0, 2);
  const chord = JSON.stringify(state.events[0].notes);
  change('#scoreMobileQuickDuration', .25);
  assert.equal(state.events[0].duration, .5);
  const history = state.undo.length;
  change(phone, 2);
  assert.equal(state.undo.length, history + 1);
  assert.equal(find(desktop).value, '2');
  assert.equal(state.duration, .25);
  assert.equal(state.events[0].start, 0);
  assert.equal(JSON.stringify(state.events[0].notes), chord);
  find('#scoreUndo').click();
  assert.equal(find(phone).value, '0.5');
  assert.equal(state.events[0].duration, .5);
  find('#scoreRedo').click();
  assert.equal(state.events[0].duration, 2);
  find('#scoreModeRest').click();
  api.addScoreInput(2, 0);
  assert.equal(find(desktop).selectedOptions[0].textContent, 'Sixteenth rest');
  find('#scoreModeNote').click();
  change(phone, 2);
  assert.equal(state.events[1].duration, 2);
  assert.equal(find(phone).selectedOptions[0].textContent, 'Half rest');
  assert.equal(find('#scoreMobileQuickDuration').selectedOptions[0].textContent, 'Sixteenth note');
  window.dispatchEvent(new window.Event('pagehide'));
  const saved = JSON.parse(window.localStorage.getItem(storageKey));
  assert.deepEqual(saved.score.events.map(item => item.duration), [2, 2]);
  find('#scoreUndo').click();
  assert.equal(state.events[1].duration, .25);
});

test('rejected duration changes restore the selector and preserve history and the next event', async t => {
  const { api, find, change } = fixture(t);
  const state = api.scoreState;
  state.events = [event(1, 0, 1, 'C4', 'E4'), event(2, 2, 1)];
  state.selectedId = 1;
  api.renderScore();
  const before = JSON.stringify(state.events);
  change('#scoreSelectedDuration', 4);
  assert.match(find('#scoreStatus').textContent, /overlap/);
  assert.equal(find('#scoreSelectedDuration').value, '1');
  state.selectedId = 2;
  api.renderScore();
  change('#scoreMobileSelectedDuration', 4);
  assert.equal(find('#scoreMobileDurationError').hidden, false);
  assert.match(find('#scoreMobileDurationError').textContent, /measure/);
  assert.equal(find('#scoreMobileSelectedDuration').value, '1');
  assert.equal(JSON.stringify(state.events), before);
  assert.equal(state.undo.length, 0);
  state.selectedId = 1;
  api.renderScore();
  change('#scoreSelectedDuration', 2);
  assert.equal(state.events[0].duration, 2, 'touching the next start is allowed');
  assert.equal(state.undo.length, 1);
  await api.setScoreTimeSignature('3/4');
  change('#scoreMobileSelectedDuration', 4);
  assert.equal(state.events[0].duration, 2);
  assert.equal(state.undo.length, 2);
  assert.match(find('#scoreStatus').textContent, /measure/);
  find('#scoreUndo').click();
  assert.equal(find('#scoreMobileQuickDuration option[value="4"]').disabled, false);
});

test('the input duration stays usable when restoring a score with another meter', async t => {
  const app = fixture(t);
  const { api, find, window } = app;
  const whole = find('#scoreMobileQuickDuration option[value="4"]');
  const checkMeter = blocked => {
    assert.equal(whole.disabled, blocked);
    assert.equal(find('#scoreDurationGroup [data-duration="4"]').disabled, blocked);
    assert.equal(find('#scoreMobileQuickDuration').value, String(api.scoreState.duration));
    if (blocked) assert.notEqual(api.scoreState.duration, 4);
  };
  api.setScoreDuration(4);
  const doc = project(app);
  doc.project.score.timeSignature = '3/4';
  window.AppConfirm = { ask: async () => true };
  await api.importProjectFile(new File([JSON.stringify(doc)], 'waltz.json'));
  checkMeter(true);
  find('[data-score-sample="scale"]').click();
  checkMeter(false);
  api.setScoreDuration(4);
  find('#scoreUndo').click();
  checkMeter(true);
  find('#scoreRedo').click();
  checkMeter(false);
});

test('score, sound and manual copy labels follow language changes', t => {
  const { document, find } = fixture(t);
  const labels = {
    '.score-tool-input [role="group"]': ['入力', 'Input mode'],
    '#scoreDurationGroup': ['音価', 'Duration'],
    '#scoreAccidentalGroup': ['臨時記号', 'Accidental'],
    '#scoreMobileSelectedDuration': ['選択中の音価', 'Selected duration'],
    '.quick-notes': ['音名で試聴', 'Quick frequencies'],
    '.engine-state': ['再生状態', 'Playback state'],
    '[data-bk-select]': ['バージョン情報', 'Version info']
  };
  for (const index of [0, 1]) {
    find('#languageButton').click();
    for (const [selector, names] of Object.entries(labels)) {
      assert.equal(find(selector).getAttribute('aria-label'), names[index], selector);
    }
    assert.equal(find('#scoreTimeSignature').labels[0].querySelector('span').textContent, ['拍子', 'Time signature'][index]);
    document.querySelectorAll('.chord-enabled').forEach((input, i) => {
      assert.equal(input.getAttribute('aria-label'), index ? 'Enable chord note ' + (i+1) : '和音の第' + (i+1) + '音を有効にする');
    });
  }
});

test('WAV filename shows a fixed suffix and normalizes saved and typed extensions', t => {
  const { api, find, window } = fixture(t, { wavExport: { filename: 'saved.WAV' } });
  const input = find('#wavFilename');
  assert.equal(find('#wavFilename + .filename-extension').textContent, '.wav');
  assert.equal(input.value, 'saved');
  input.value = '比較.wav';
  assert.equal(api.sanitizeWavFilename(input.value), '比較.wav');
  input.dispatchEvent(new window.FocusEvent('blur'));
  assert.equal(input.value, '比較');
  assert.equal(api.sanitizeWavFilename(input.value), '比較.wav');
  assert.equal(api.sanitizeWavFilename('name.WAV.wav'), 'name.wav');
});
