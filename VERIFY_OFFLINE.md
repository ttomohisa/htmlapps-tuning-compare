# Offline Verification

1. Run `build-standalone.bat`.
2. Open `dist/index.html` and `dist/index.self-extract.html` directly.
3. Open browser developer tools and clear the Network panel.
4. Enable offline mode or disconnect the device.
5. Reload the local HTML.
6. Exercise every core input, editing, preview, worker, and export flow.
7. Confirm there is no failed external resource request and no console error.
8. Change the suggested output filename, export, and confirm both the filename and file contents are correct.
9. If the app can replace its primary input while processing, change the input mid-process and confirm no stale result from the old input appears.
10. Confirm output files still open correctly.

For GitHub Pages, one initial request downloads the HTML. Clear the Network panel after the page has loaded, then test the complete app flow.

## Tuning Compare release smoke check

Run these steps on the readable HTML and the self-extracting variant, in both Japanese and English. Use the 320 px smartphone layout as well as desktop.

1. Compare A = equal temperament with B = just intonation. Play A, Play B and Stop, including quick repeated presses; an earlier pending sound must not start after Stop.
2. Change an A/B reference frequency to an invalid value. The comparison must not silently substitute 440 Hz. Restore a valid value.
3. Enter or load a short score with notes, a chord and an explicit rest. Try to place another event over an existing event; the old event must remain. Switch between 4/4 and 3/4 and check the confirmation and Undo behavior if a note would no longer fit.
4. Export WAV with **A only**, **B only** and **A → B** targets. Change the filename, open the output and check RIFF/WAVE, mono PCM16 and the chosen 44.1/48 kHz rate. A-only export must not require a valid B reference frequency.
5. On the **Tuning** page, check that **Save or load a project** is folded initially. Expand it, edit the JSON filename and export. Change a few settings, import the JSON and confirm the restoration. Test cancel, malformed JSON and a file larger than 1 MiB without changing the current project.
6. On a phone, visit Compare, Score, Tuning and Sound using the bottom bar. Confirm no horizontal page overflow or covered final controls. Expand the project section and verify that import/export buttons are reachable above the bottom bar when scrolled into view.
7. Check language changes, the Help dialog's last paragraph, keyboard focus, the top-right controls, and the offline Network panel. Generated WAV and JSON files must never be uploaded by the application.

### Tuning and score regressions

- Set the Tuning reference to 432 Hz and audition A4. Clear the field or enter 0, 19 or 20001, then switch languages. Check the inline error and dashes. The row, note shortcut and copy-to-custom actions must be disabled and the single-note value must stay at 432. Re-enter 435 and check A4.
- With A set to 10000 Hz and B to 440 Hz, enter A4 and C6 at the same beat. A playback and WAV export including A must reject the whole chord without changing it. Play and export B alone. Enter `test.wav` next to the fixed suffix and verify the saved name is `test.wav`.
- In a copy of the exported JSON, extend the first event over the next one. Check that import is rejected before confirmation and the current project survives a reload. An event ending exactly at the next start must import. If testing a legacy autosave with overlaps, use a fresh browser profile. Verify the warning and disabled playback and WAV controls until the overlap is repaired, including after Undo.
- On desktop and at 320 × 640 and 360 × 740, select a note, chord and rest in turn. Change the input duration and check the selection is unchanged. Change the selected duration, undo and redo. A collision or measure overrun must leave the duration unchanged and explain why. On a phone, check the selected notes stay above the editor even at the bottom of the staff.

The repo's optional WebRTC component is **not used by Tuning Compare** and is not part of this application's release test.


## Self-extracting variant

Open `dist/index.html` first and confirm that the browser favicon and upper-left application brand icon use the same artwork from `assets/favicon.svg`. Then open `dist/index.self-extract.html` directly, confirm that the loading screen text is readable, the same favicon as `dist/index.html` is visible, and the loading screen disappears. Repeat the same offline checks and verify that the browser console contains no decompression or CSP errors. `scripts/verify-self-extract.ps1` also enforces an ASCII-only loader and byte-for-byte restoration of the readable HTML.
## Optional WebRTC QR pairing component

The starter does not enable WebRTC by default. If the application copies `components/webrtc-qr-pairing.html`, verify the connection behavior separately in addition to the normal no-CDN/API checks:

1. Confirm `RTCPeerConnection` is created with `iceServers: []`.
2. Confirm no signaling server, STUN, TURN, WebSocket, fetch/XHR API, or runtime CDN was added.
3. Complete a host → joining device → host QR exchange on the same reachable LAN.
4. Confirm Offer/Answer QR data is not shown until ICE gathering reaches `complete`.
5. Deny camera permission and confirm the manual copy/paste signaling fallback remains usable.
6. Test connect → disconnect → reconnect repeatedly so stale PeerConnection/DataChannel events do not corrupt the next attempt.
7. Test a pre-connect joining-side ICE failure and confirm the Answer QR is regenerated with a fresh PeerConnection/session.
8. Force a network failure (for example, a guest network or client-isolation environment) and confirm diagnostics explain candidate/route state without exposing IP addresses.

`connect-src 'none'` remains expected. The direct WebRTC DataChannel is intentional peer-to-peer application traffic, not a hidden runtime dependency.

