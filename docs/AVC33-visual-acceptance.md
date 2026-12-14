# AVC 33: visual acceptance (not approved)
APK32 rejected by owner. Direction: slate editing workspace, cobalt creation action, compact sans-serif typography, scene sequence, minimal separators, no nested cards.
## Deltas
- Login: Google first, password alternative, explicit return recovery; link existing account after password confirmation.
- Creation: one pinned CTA, visible prompt/duration/style, advanced disclosure.
- Studio: history, stage track, real player when file exists, explicit preview placeholder, scene sequence, export.
- Account: grouped rows, identity, provider configuration/test disclosure, usage, notification and update screens.
- Remove screenshot policy from native app; preserve encrypted session/proof and password masks.
## Acceptance
Both themes must be captured on an emulator with representative, clearly synthetic data. Actual OAuth must be verified with the permanent signing certificate on the production app. No visual PASS from build or instrumentation alone. The owner's ui-eval skill was not present in repository/project materials; its ten criteria and two comprehension checks are not substituted by invented criteria. Pending owner review, larger fonts/windows, Google account round trip and real device tests.

## Visual review 1 — rejected
Source: 03ef14e8f04093008c6dffa29025e7ec94bb1ed3; run 49306500166; 28 actual API35 screenshots, 14 per theme, artifact 16761129955. All 12 light tests and dark screenshot test succeeded. That is a technical check, not visual acceptance.
- Login: fixture exposed missing theme surface and safe drawing insets; dark background parity incorrect. Corrected with an explicit Surface and consumed safe drawing insets.
- Create: keyboard obscured prompt and controls; navigation used space above keyboard. Hide navigation during IME, simplify headline and dismiss keyboard for resting-state evidence.
- Studio / projects: rows readable, but production too subordinate and generic. Introduce cover/primary open action, meaningful title and stage hierarchy. Projects still use compact list.
- Production / storyboard: preview area exists; placeholder is explicit, not an invented rendered video. Move production title ahead of status and clarify download requirement. Actual playback and export screenshots still required.
- Account / profile: grouped navigable hierarchy; profile has no edit controls that backend cannot support. Verify account-link panel separately.
- Providers / usage: reduce repeated vertical controls, align status with configure action. Fixture includes connected and unconfigured providers; actual API keys are never included.
- Notifications: dark capture was taken during initial loading; wait for loaded state for parity. Preferences correctly remove capture policy; updater remains disabled in debug preview by design; About shows version 33.
- Palette: WCAG relative luminance calculation, core normal text/background contrast 14.64 light and 15.22 dark, secondary 6.93 and 9.71, primary CTA 7.49 and 7.50. This does not establish whole-app accessibility conformance or dark login parity.

## Review 2
Correction commit a73dd8c8b12003ace1ae8dd8c56326f2ea8e7a6a, run 49309117885. Pending actual image inspection and owner acceptance. Never release an earlier unsigned artifact as the corrected version.
## Production OAuth root cause
Signed APK32 checks (49306500415) confirmed original package/certificate and server OAuth request state, nonce and PKCE. Both assetlinks and Android return returned HTTP 404; the deployed web callback used the old studio. Main c0e018b98e6548f119507e83eade52fb56c5f7a0 restored association and callback, validated via deployed HTTPS in 49307878912. Signed-device resolution recheck 49309471601; real account completion still requires an authorized physical sign-in. No credentials in diagnostic evidence.

## Mesa de Montagem: visual reset (owner approval pending)
The first APK33 review and the subsequent cosmetic revision are superseded, not accepted. Use the issue #7 owner criteria. The original ui-eval text is still not available from project, repo, or library; never claim its ten gates or Kid Wow/Mom Comprehension passed.
Three high fidelity concepts were created before this implementation: Create (editorial headline, film phase, idea composer and integrated CTA), Studio (featured production, truthful cover and secondary history), Production (actual monitor, transport, frame strip, distinct export). Light #F1F3F6/#FFFFFF/#1C2532/#795020; dark #191D26/#232934/#F4F1EC/#F1C486; 18dp margins, 4/8/12/16/24 spacing, 48dp action minimum, neutral contrast, active selection signaled by semantics not color alone. Functional press/focus/selection transitions 120ms, route motion disabled when system animator scale is zero; system haptic preference honored. No copied identities: CapCut/VN timeline clarity, Lightroom media prominence, Linear density and alignment. Buttons: primary filled; secondary raised tonal; tertiary outline; destructive error surface; icon 48dp; segmented and chip selectable; action bar contextual. The prototype uses a 3.3s actual synthetic AVC clip (Kokoro/Atelier, mocked provider); the native CI uses the pinned existing 5.83s Atelier fixture, verified SHA-256. Native screenshots are distinct from concept renderings. No fake project thumbnails or fictitious render availability; verified previews cached in the signed-in workspace and bounded. Project endpoint lacks reliable job/MP4 association, and episode result lacks full original outline for scene regeneration after reload. Those gaps remain release blockers, rather than inventing actions. No production publication or service changes.

### Candidate direction revision and export action

The additive backend candidate `3f1dd51c4733dbe1c3a0b41439e8214adb6436b6` completed its CI. It returns owner-scoped direction context and exact saved-board/job associations, with no production deployment. Native candidate exposes scene revisions only with validated context, retains the original job, and fixes export in the production footer. Unmatched projects continue to use honest placeholders. These changes require native CI and a fresh visual review; the original ui-eval remains unavailable and owner approval remains mandatory.
