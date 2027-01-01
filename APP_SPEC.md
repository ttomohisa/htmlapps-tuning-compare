# APP_SPEC.md — Tuning Compare / 音律聞き比べ

## 1. Product identity

- **Name:** Tuning Compare / 音律聞き比べ
- **Version:** 1.0.4
- **Purpose:** Compare tuning A and B by ear and by frequency/cents, edit a short score, export WAV audio, and save the full project locally.
- **Release artifacts:** `dist/index.html`, `dist/index.self-extract.html`, and repository-root `tuning-compare.html`.

## 2. Template contract

The app continues to follow the current `htmlapps-template` shell:

- app name and controls in the template header, version in the desktop footer and Help
- APP / HELP markers
- canonical favicon/app-icon pipeline
- dialogs and Toast pattern
- mobile bottom navigation
- local-only CSP and single-HTML build

No third-party runtime dependency is added.

## 3. v1.0.0 release baseline

v1.0.0 retains the release-candidate interaction fixes and defines them as the formal release baseline.

### Runtime initialization

All multi-element listeners must use the app's `$$` helper rather than calling array methods on the single-element `$` helper.

Initialization must reach:

- tuning-control option population
- A/B reference note / tonic option population
- saved-state restore
- score playback event binding
- final render

A JavaScript listener-registration error must not stop the remainder of app initialization.

## 4. A/B tuning controls

Each A/B slot keeps independently editable:

- tuning type
- reference note
- reference frequency
- just-intonation tonic
- custom frequencies

Reference note, reference frequency, and tonic remain selectable even when the current tuning type does not use all of them. This lets users prepare the next tuning setting before switching type.

The independent Tuning inspector requires a reference frequency from 20 through 20,000 Hz. While the field is empty or out of range, show a local error and dashes for unavailable values, including after a language change. Block table auditions, note shortcuts and copying to Custom. Keep the previous single-note value and custom frequencies intact. Correcting the field recalculates the table. Manual frequency entry and A/B comparison remain independent.

## 5. A/B playback

The Compare page has only:

- **Play A**
- **Play B**
- **Stop**

The previous Switch A/B and automatic A → B controls are removed.

While A is playing:

- Play A has the active visual state
- the existing “playing” indicator displays A

While B is playing the same applies to B.

Stop and natural playback completion clear the active state.

## 6. Score length

The score starts at **four measures** and can be changed from **1 to 16 measures** without changing the app version.

- the user can decrease / increase the measure count with dedicated − / + controls
- increasing adds empty measures
- decreasing keeps events in the remaining range
- if decreasing would remove notes or rests, the app asks for confirmation first
- measure-count changes participate in Undo / Redo
- project JSON and local autosave persist the measure count
- older saved projects without a measure count continue to open as four measures

Desktop displays two measures per system.

Smartphone displays one measure per system.

No page-level horizontal scrolling is required.

## 7. Duration-aware horizontal input

Horizontal note/rest positions are snapped using the selected duration.

In 4/4:

- whole note → 1 valid start per measure
- half note → 2 primary starts
- quarter note → 4 starts
- eighth note → 8 starts
- sixteenth note → 16 starts

The same rule is applied when dragging an event horizontally.

An entered duration is constrained to start inside its current measure rather than silently creating the previous “eight quarter-note positions” behavior.

## 8. Nearby pitch input

Existing score events must not reserve a tall transparent selection rectangle spanning the chord.

Selection/drag targets are attached to:

- the visible note head
- a narrow target centered on the note head
- a compact target around a rest

This keeps adjacent staff positions available for adding nearby pitches.

When a chord is selected, a narrow vertical pitch lane is shown around its start position. Tapping/clicking the lane at a staff height adds that pitch to the selected chord while existing note heads remain directly draggable.

## 9. Chord notation

A chord is one score event with multiple notes.

Chord rendering uses:

- one note head per pitch
- horizontal note-head offset for adjacent seconds
- one shared stem per chord
- one shared eighth-note flag when needed
- one selection outline around the chord

The previous “one stem per note” appearance is removed.

## 10. Drag editing

A visible note can be dragged.

- for a single note, drag can change pitch and start position
- for a chord, drag direction locks after the movement threshold
- horizontal chord drag moves the whole event while preserving every note's pitch
- vertical chord-note drag changes only the grabbed note's pitch
- horizontal movement uses duration-aware snapping
- movement into an occupied start position does not merge or overwrite the other event
- accidental type is preserved when the dragged note changes staff position
- the move is one Undo operation

Long-pressing a chord for about half a second duplicates the full chord, including duration, accidentals, and voicing, to the next available snapped position after it. Duplication is one Undo operation.

## 11. Rest behavior

Rest input must not silently overwrite notes.

- note already at target → keep the note, select it, and show a message
- rest already at target → allow duration update
- empty target → create rest

Likewise, note input must not silently replace a rest. The rest must be deleted first.

A rest can be dragged horizontally. Rest dragging changes only its start position, uses the rest's duration-aware snapping, keeps its duration, and is Undoable.

## 12. Input tools vs selected-event editing

Changing the score input duration is a **next-input setting** and must not modify the duration of an already selected note, chord, or rest.

- desktop duration buttons update only the next input duration
- the fixed smartphone duration control updates only the next input duration
- the selected-event editor has its own duration control for explicitly changing the selected event
- selecting a new input duration while an event remains selected must leave that event unchanged
- editing a selected note, chord or rest preserves its start and pitches and creates one Undo step
- a change that would cross a measure boundary or overlap another event leaves the previous duration and history intact and explains why

Accidental tools follow the same input-tool model. The selected accidental is used for the next note and for explicit accidental application to an existing note.

## 13. Accidental priority and same-position replacement

Hit testing and note replacement prioritize an existing note / accidental over blank staff input.

- accidental glyphs have note hit targets, so tapping ♭ / ♯ selects/edits that note rather than placing a new note at the glyph coordinates
- when an event already contains a note on the same diatonic staff position, entering that position with a different accidental replaces the existing note's accidental instead of adding a second note
- changing natural ↔ flat ↔ sharp at the same staff position is one Undo operation
- the original natural note must not remain beside the newly altered note
- position remains the visual staff position; accidental semantics determine the sounding pitch for that position

## 14. Smartphone accidental and chord helpers

The fixed smartphone score-input bar includes:

- Note / Rest
- duration
- ♭ / ♮ / ♯

When a non-rest event is selected, the selected-event editor also exposes one-tap chord helpers:

- **3rd below** — adds a note two diatonic staff steps below the lowest selected chord tone
- **3rd above** — adds a note two diatonic staff steps above the highest selected chord tone

The helper uses the currently selected accidental for the added pitch, rejects out-of-range / duplicate pitches, participates in Undo, and keeps the event start and duration unchanged.

## 15. Symbol-driven score timing

Horizontal staff position determines **visual order and placement**, but an empty horizontal gap does not create silence by itself.

- score events are ordered by their visual `start` position
- playback time is then accumulated from each event's duration
- note/chord duration contributes audible time
- an explicit rest contributes silent time
- no explicit rest between two events means no silent gap, even when their visual positions are separated
- live score playback and WAV export use the same accumulated timing
- the playback cursor follows the accumulated event/rest timeline and may jump across unused visual space instead of spending time in an implicit gap

Example:

- quarter-note C, visually later quarter-note E, no rest → C for 1 beat, then E for 1 beat
- quarter-note C, quarter rest, quarter-note E → C for 1 beat, silence for 1 beat, then E for 1 beat

The visual start positions remain editable so the user can arrange notation, but silence is represented only by an explicit rest event.

## 16. Score playback

Score playback remains available for tuning A and tuning B.

The runtime-initialization fix must ensure the playback buttons are actually bound.

Before playback:

- at least one audible score event must exist
- every pitch of every sounding event must resolve to 20–20,000 Hz for the requested tuning. Live playback and WAV export reject the entire request before scheduling or rendering if even one pitch is invalid. Rests remain silent and an unused tuning never blocks a single-side request.

Playback uses the Web Audio timeline and the current timbre / volume / attack / release settings.

The playback cursor follows the configured measures and moves between systems correctly.

## 17. Sample scores

The built-in samples use four measures:

- Major third: sustained C4 + E4 across four measures
- Major triad: sustained C4 + E4 + G4 across four measures
- C major scale: ascending two measures and descending two measures
- I–IV–V–I: one whole-measure chord per measure

Loading a sample sets the score length to four measures.

Sample replacement still confirms before replacing a non-empty score and remains Undoable.

The sample-score panel is a collapsible disclosure and is **closed by default** so it does not separate the score tools from the staff during normal editing.

## 18. Smartphone score editing

On smartphone widths, the primary score input controls stay available while the user scrolls through a multi-system score.

- a compact score-input bar is fixed directly above the mobile bottom navigation while the Score page is active
- Note / Rest, duration and accidental remain reachable without scrolling back to the top of the Score page
- the fixed quick bar must not cover score content or create page-level horizontal scrolling
- playback controls keep a visible vertical gap below the score canvas
- the fixed selected-event editor stacks above the fixed quick bar, and both must avoid covering score content
- reserve space for both bars and the navigation. Keep the active input or selection visible when the editor opens, including at 320 × 640 and 360 × 740. The playback and WAV controls must scroll fully into view.

## 19. Mobile score control deduplication and selection dismissal

On smartphone widths, controls duplicated by the fixed score-input bar are hidden from the upper score toolbar:

- Note / Rest
- duration
- flat / natural / sharp

Tempo remains in the upper toolbar because it is not duplicated in the fixed input bar.

The fixed duration selector uses symbol-appropriate labels:

- Note mode: Whole note / Half note / Quarter note / Eighth note / Sixteenth note
- Rest mode: Whole rest / Half rest / Quarter rest / Eighth rest / Sixteenth rest

When a score event is selected and the user taps an empty staff position:

- the current selection is cleared
- the fixed selected-event editor closes
- that tap does not add a new score event
- a subsequent tap can be used for normal note/rest input

Tapping another existing note/rest selects that event normally.

## 20. Existing features retained

- 12-tone equal temperament
- 5-limit just intonation
- custom tuning in Hz / ratio / cents
- A/B numeric comparison and listening guidance
- Japanese / English
- local autosave
- project JSON export/import
- WAV export
- four-page smartphone navigation
- Undo / Redo
- no runtime network dependency

## 21. RC UX polish

Additional v0.9.0 hands-on fixes:

- score playback uses the same Play A / Play B / Stop labels and active-button state as the A/B comparison
- sample-score replacement and project import use the template `AppConfirm` dialog; native `window.confirm` is not used
- mobile bottom navigation scrolls the active page to just below the actual sticky-header height, with a small gap, so content from the previous page does not peek above the selected card
- the Sound Settings card uses a stacked, roomier form layout with a separated Advanced Settings panel and playback-state block
- on smartphone widths, the template confirmation dialog presents as the template bottom-sheet variant

### Treble-clef pitch geometry

The score uses standard treble-clef vertical placement:

- bottom staff line: E4
- second line: G4
- middle line: B4
- fourth line: D5
- top line: F5
- C4: first ledger line below the staff

With 12 px between staff lines, adjacent natural-note staff positions are 6 px apart.

Rendering, pointer-to-pitch conversion, dragging, and ledger-line drawing must use the same origin. C4 is `systemTop + 60`.

### Independent comparison target

The notes being compared are visually separated from tuning A and tuning B.

The comparison-target workspace is a sibling of the A/B tuning comparison workspace and contains:

- note combination: Major third / Perfect fifth / Major triad
- root note

These controls remain one shared comparison target for both A and B. The entire comparison-target workspace is structurally and visually independent from the A/B tuning comparison workspace.

### Score clear confirmation

Clearing the whole score requires the template `AppConfirm` dialog.

- empty score: no confirmation is shown
- non-empty score: show title, explanation, Cancel, and destructive Clear action
- after confirmation, the clear operation is still added to Undo history
- the existing Toast + Undo remains available after clearing
- native `window.confirm` is not used

### Stable playback-button geometry

Play A / Play B controls reserve the triangular play icon in both idle and active states. The current side is shown with a solid accent background and `aria-pressed`; the buttons must not shift width when playback starts or stops. Stop controls remain visually secondary.

### Rest engraving and accidental click editing

Score notation follows these additional rules:

- whole rest hangs from the fourth staff line (second line from the top)
- half rest sits on the middle staff line
- quarter and eighth rests use standard music-rest glyphs, displayed larger than the previous v0.9.0 sizing
- staff lines extend behind the treble clef and time signature so both symbols are visually part of the staff
- staff lines are drawn before clef/time-signature glyphs so the symbols remain legible
- no system-start barline is drawn immediately to the right of the clef/time signature; only measure-end barlines are drawn
- the score header does not show the redundant "4 measures / event count" badge
- clicking an existing note without dragging applies the currently selected accidental to that staff position
- flat / natural / sharp click edits participate in Undo history
- dragging still changes pitch/time and does not also apply the currently selected accidental on pointer release

### Overlap-safe score editing (v1.0.2)

A new note, chord, or rest must not silently overwrite an existing event whose duration occupies the same time interval. An overlapping input is rejected without removing or changing the original event.

The same collision rule applies to dragging and duplicating events. A new event beginning at the exact end of an existing event is permitted when it fits the measure. Notes and rests must stay within measure boundaries; a four-beat whole note/rest cannot be inserted into 3/4.

Changing the time signature preserves relative event positions within each measure. When an existing event no longer fits, the app asks before deleting it, and the confirmed operation is Undoable.

Apply the same non-overlap rule to project JSON before asking for confirmation, regardless of event order. A chord occupies one interval. Adjacent intervals may share an endpoint. If an older autosave contains overlaps, keep all events available for repair, display a warning and block score playback and WAV export until the conflicts are resolved. Undoing a repair restores the warning and the block.

## Release acceptance criteria

- A/B reference-note and tonic dropdowns are populated and selectable
- only Play A / Play B / Stop remain in A/B playback
- playing side is visually identifiable
- initialization reaches the final app render without listener-registration exceptions
- quarter-note input in 4/4 exposes four starts per measure
- eighth-note input in 4/4 exposes eight starts per measure
- adjacent staff positions remain clickable next to existing notes
- C4 / E4 / G4 / B4 / D5 / F5 render at standard treble-clef positions
- pointer input and dragging use the same treble-clef pitch origin as rendering
- comparison target is visually independent from tuning A/B setting cards
- A/B tuning comparison and comparison target are sibling sections at the same workspace hierarchy
- chords use a shared stem
- score playback works for A and B
- the score starts with four measures and supports 1–16
- note dragging changes pitch/time and is Undoable
- rest input does not silently overwrite notes
- sixteenth-note and sixteenth-rest input use quarter-beat snapping in 4/4
- horizontal chord drag preserves all chord pitches
- vertical chord-note drag does not move the chord start
- long-pressing a chord duplicates it to the next available snapped position
- selected chords expose a pitch lane for easier targeted note addition
- rests can be dragged horizontally without changing duration
- score layout works on desktop and smartphone
- clearing a non-empty score uses the AppConfirm dialog before deletion
- clearing remains Undoable after confirmation
- A/B and score playback buttons do not change width when the playing indicator appears
- whole and half rests render at standard staff positions
- quarter and eighth rests use enlarged standard music-rest glyphs
- treble clef and time signature appear on the staff rather than outside the staff lines
- treble clef is enlarged/repositioned to span the staff in a conventional engraving-like placement
- no redundant vertical barline appears immediately after the clef/time signature
- redundant score-header measure/event-count badge is absent
- clicking an existing note applies the selected flat/natural/sharp without dragging
- quarter and eighth rest glyphs are visibly larger than the previous sizing
- overlapping note, chord and rest input is refused without deleting existing events
- drag and duplication honor the same non-overlap and measure-boundary constraints
- exact-end-boundary event positions remain valid
- a whole note/rest extending outside 3/4 is rejected
- changing 4/4 to 3/4 preserves relative positions where possible and confirms any required event deletion; Undo restores the previous state
- standalone build and repository validation pass
- the generated UI and project metadata use the version in `app.config.json`
- the selected duration can be changed independently on desktop and smartphone, including Undo and Redo
- the inspector never substitutes 440 Hz for an invalid reference and playback never drops invalid pitches
- JSON import rejects overlapping events without replacing the project and autosave recovery allows repair
- both languages provide localized accessible names for score and audition tools and manual version copying
- WAV and JSON filenames show a fixed suffix and accept a typed extension without duplicating it
- Japanese and English UI complete the core compare → score → WAV / JSON flow
- release screenshots include current Japanese desktop/mobile and English desktop UI
- favicon and header app icon use the same canonical SVG
- runtime CSP keeps external connections blocked

## Post-v1.0 roadmap

Future additions are optional and must not weaken the v1.0.0 local-first comparison workflow.

## v1.0.1 reliable local project and audio export

- Project JSON has an editable filename, saved in autosave and exported project state. Unicode is preserved; path/control characters are replaced, reserved device names are prefixed, and the `.json` extension remains intact. WAV names use the same extension-safe rules.
- Project import validates supported schema, settings, score event IDs/timing/pitch spelling, and bounded arrays before changing any state. Files larger than 1 MiB are rejected before reading. Invalid files or canceled confirmation leave the project unchanged.
- Older valid schema-v1 projects may omit newer optional fields, including `measureCount` and `projectFilename`. Missing fields receive clean application defaults rather than values from the previously edited project; missing measure count means four measures.
- A newer file selection invalidates older pending reads and confirmations. Import replacement clears prior score Undo/Redo history only after validation and confirmation.
- WAV export captures A and B frequencies, timing, timbre and gain together before asynchronous rendering. Edits during rendering affect the next export; the current file consistently uses its starting snapshot. Duplicate export remains disabled through score/language rerenders and recovers after completion or failure.
- PCM remains mono 16-bit, at 44.1 or 48 kHz, with the same shared gain and 0.6-second A/B gap. Explicit-rest timing and tuning algorithms are unchanged.
- The desktop footer shows the current version. Language destinations use EN / JA, with current-UI-language accessible labels and titles describing the destination. Language and Help controls have at least 44 × 44 CSS-pixel hit targets, and these controls stay visible while the title may truncate at narrow widths. The existing local-processing badge remains accurate.
- The permanent regression suite runs with `npm ci --prefix tests && npm test --prefix tests`; no npm package is loaded by the released app.

WAV allocation is preflighted before creating any OfflineAudioContext. Limits are five minutes of score per tuning and a conservative 256 MiB estimate covering both mono AudioBuffers and Float32 copies, combined output, PCM16 buffer and possible Blob copy. The memory limit uses the actual selected 44.1/48 kHz rate and A/B target; combined output can reach the limit earlier. Exceeding either limit leaves the project editable and asks the user to shorten the score, select one tuning, or lower the sample rate.

## Informational footer on smartphones

At the existing 600px smartphone navigation breakpoint, hide only the informational page footer. Keep the functional bottom navigation and its actions unchanged. The existing local-processing label remains `Fully local processing` in English.

## v1.0.2 reliability and interface contract

- Keep A and B independent. Invalid A/B reference frequencies remain visibly invalid rather than silently falling back to 440 Hz. One-sided WAV exports validate and render only their selected side.
- Cancel pending audio starts after Stop or a newer play request. WAV exports retain an immutable snapshot of the selected tuning side(s), score timing and audio settings until completion; user edits affect the next export.
- Support keyboard score input on the focused staff (arrows to position, Enter/Space to insert) in addition to pointer and touch input.
- On smartphones at widths up to 600 px, use the four-tab bottom navigation; hide the introductory line after the first tab tap and hide the informational footer while keeping functional controls visible. At up to 520 px, A/B headings and form fields have identical left edges.
- Keep the first-level workspace boundaries. Within them, use lightweight dividers rather than repeated nested cards for A/B tuning, learning information, WAV export and advanced settings. Margin, padding and gap pixel values follow an 8 px grid.
- The title formerly above the introduction is removed. Keep the short Japanese/English lead; align the local-processing indicator with that lead on desktop.
- Playback buttons communicate active state with stable play triangles and the accent color; stop and secondary tools are quieter. Keyboard focus remains visible and mobile tap targets remain usable.
- The project JSON export/import UI lives under the collapsed-by-default `<details id="projectDataPanel">` in the Tuning section. Expanding it exposes the editable filename, export/import actions, status messages and import confirmation. Existing project format and autosave behavior remain unchanged.
- The one-file readable and self-extracting builds must remain offline-capable. The application does not send user data to an external server; preserve `connect-src 'none'` and retain the Noto Music glyph notice in `THIRD_PARTY_NOTICES.md`.
- Keep user-facing READMEs and in-app Help in sync with the supported workflows. Regenerate representative Japanese desktop/mobile and English desktop screenshots after UI changes before public release.
- After a merge to `main`, the release workflow must verify the stable SemVer from `app.config.json`, rebuild, run regression tests, create an immutable version tag on the validated commit and attach both standalone HTML variants to GitHub Release. Do not tag or publish from the PR branch.

## Offline application information

- Keep the app title, language switch and Help in the header. Use the desktop footer for the version, the app license and the configured GitHub link. At 820 CSS pixels or less hide the informational footer, preserving controls and operational notices.
- Finish Help with a collapsed **アプリ情報 / About this app** section. Show the same release version, a UTC build timestamp and the original license. Keep the source address readable offline. A repository link opens only at the user's request.
- Copy only the public app name, version, build time, variant and source revision when available. If clipboard access fails, offer the same text for manual copying. Never read the clipboard or include file paths or user input in this operation.
- Test both languages with a keyboard, a narrow viewport and a clean offline browser. Verify the last line of the license is reachable, Escape closes Help and keyboard focus returns to the trigger.
- Keep `src/app-info.json` aligned with `LICENSE`, the repository configuration and the actual distributed components. The builder reads these files locally through `scripts/expand-app-info.ps1`. Review the original attribution, license, notice, applicable source and distribution terms before changing a component or its recorded digest. Bundled text hashes use UTF-8 without BOM, trimmed and with LF line endings.

## v1.0.3 — Interaction requirements

Pending project edits are saved on exit. If storage fails, retry or download your project as JSON. The app name stays available as the main heading while you work. Listening tips and the A and B slots now have distinct names for assistive technology. Press Tab to focus the frequency table and scroll with the keyboard.
