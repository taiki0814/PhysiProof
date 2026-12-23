# App-colored external running and Runkeeper CSV (2026-12-03)

- [x] Define app labels/colors and bounded CSV import contracts; keep reference records private and outside game scoring.
- [x] Add provider-isolated snapshot replacement and consented Runkeeper CSV preview/save without erasing Health Connect records.
- [x] Verify parsing, revisions/rollback/withdrawal, app colors and mobile UI; types/build/tests, commit/push/deploy.

Acceptance: no invented activities or fake direct Nike/Runkeeper connections. Health Connect still requires source app exercise+distance sharing. Runkeeper CSV is explicitly file import, no routes uploaded,30-day window,500 combined records, account-bound operations, stable duplicate handling. All original game metrics remain unaffected.

Implemented app labels/colors for Nike/Runkeeper/Garmin/Samsung/Strava/Fit/Fitbit with package fallback, method labels and filters. Runkeeper CSV has2MB/10k-row bounds, strict dates/durations, explicit timezone/units, stable hash IDs, dedup and confirmation; parsed minimal fields only are sent. Existing consent now supports file-only/Web users, native permission requested on explicit sync. Provider-specific atomic replacement preserves the other provider; combined500 ceiling guarded inside revision update; reserved file source rejected in HC. User/account generations, pinned authorization and duplicate-action locks prevent stale submissions. No migration/native change.

Verified so far: full1344 tests/67files and frontend production build; targeted30 tests (before adding2 further withdrawal order cases); real workerd/D1/KV122 checks including actual CSV+HC coexistence/privacy/withdrawal. Synthetic browser: Nike orange/Garmin blue/Samsung green; filter1 record; upload5.3km fixture removes1 duplicate+1walking; CSV save total15.2→20.5 and cyan Runkeeper; subsequent HC sync preserves CSV and app filter showsCSV method.320/390px no horizontal overflow. Current task deployment follows.

Final results:62094e6 implementation and8cdac79 fixture typing fix pushed. Final verification47025634434 and deployment47025634609 succeeded. CI1346 tests/67files plus10startup, root/backend types/build, actual storage compatibility and API122 passed. Local final root types also passed;16 external SQL cases include both CSV-withdrawal ordering races. The first CI found a malformed-input fixture typed too narrowly; helper uses unknown[] for deliberately invalid request data, no production behavior change. Browser additionally verified unchecked consent rejects save, checked consent reveals CSV/sync controls. Public production page200, entry /assets/index-C2N2fUwI.js and Dashboard-GUE-3yPW.js include app labels, colors and CSV provider. No production health/GPS writes, no native permission or APK changes; QA servers stopped. Actual Nike/other-vendor Health Connect writing and physical Android file-provider behavior remain device checks, not proven by synthetic fixtures.

# Android physical Google account selection failure (2026-12-03)

- [x] Locate generic error and check public production client ID against Android constant.
- [x] Verify configured Android package/certificate and Google OAuth account settings.
- [x] Confirm the reported physical-device failure after retrying the updated build: user reported Google sign-in succeeded.
- [x] Fix credential-format compatibility and missing safe error categories; verify without weakening nonce/signature checks, commit/push/deploy and package same-key APK.

User reports failure after choosing a Google account. FoopeApp maps all non-cancel native errors to the reported generic Japanese message, so the old message does not identify a provider/configuration failure. Public production client ID matches GoogleAuthFlow.CLIENT_ID. After user reauthentication, actual Google Cloud registration package/SHA1 matched the certificate independently extracted from the distributed0.3.4 APK. Basic-scopes exception means testing/zero test users is not treated as the cause. MutableContextWrapper is officially recommended and unchanged. No cloud setting changed.

48505f4 adds handling of Google's documented SiWG response type through the same typed SDK parser, plus fixed sanitized G01–G07 categories, whitelist tests and stale-failure tests;0.3.5/code9. Web44 boundary tests, root types and frontend production build passed. Final Android47015308979, Web/runtime47015308978 and deployment47015309234 all successful. Web1325+startup10, realWorker/KV71+legacy71+API112. JVM35 and API35instrumentation26 pass;API26 has15 pass/11 skipped. Download digests verified and SDK extraction/category tests confirmed in actual emulator XML. Same-key output/android/foope-0.3.5.apk v2/v3 verified, SHA256 da8c56c5228eff27950bd3e8723f6ee6fbbf9f025c00dbd3403af077fcc80635; install guide prepared. Original physical-device root cause remains unconfirmed: need actual updated-build outcome/code, not a claim that a synthetic test reproduced their phone. Report: docs/android-google-login-20261203.md.

# Performance baseline and lighter startup (2026-12-02)

- [x] Measure reproducible production-build entry/route payload and APK size; audit native GPS/network/wake behavior.
- [x] Split route loading without changing run lifecycle, authorization or game rules; compare before/after.
- [x] Add administrator whole-device battery experiments with automatic/manual endpoints, durable local records, charging exclusion and JSON export.
- [x] Verify build/types and route loading, research official comparison guidance, record physical-device measurement limits and protocol; commit/push/deploy.

Acceptance: distinguish measured bytes from code-derived request budgets and unmeasured battery/CPU/RAM. No fabricated rankings against famous apps, no production load testing or synthetic GPS, no change to GPS accuracy/anti-cheat/offline policy.

Measured: gzip9 static JS/CSS closure login425499→128915B (-69.7%), dashboard425499→365878B (-14.0%), administrator425499→260661B (-38.7%). Excludes fonts/tiles/API/dynamic map engine; not actual wire bytes or battery savings. APK5829722B. Split route imports only, providers remain outside Suspense. Native GPS3s/network5s,20s or4s upload+heartbeat, renewable60s partial wake lock audited but unchanged pending physical-device evidence. No local adb/phone profiling available.

Verification: full1315 tests/66 files, final root types and frontend production build passed. Browser synthetic battery80%→manual76%, start→reload→finish persisted; fixture owner isolated from real account storage.320/390px no horizontal overflow. Added correction for restored metadata and hide hourly rate under5minutes. Ten battery logic cases cover elapsed suspended time, charging, clock reversal, corrupt data and short/zero readings. Manual-only missing data and restored metadata checked; manual75→74 with declared charging excluded; auto-observed charging blocks start even with manual residual79. Physical battery/CPU/RAM comparison with Strava/NRC/Maps remains unmeasured. Report: docs/performance-20261202.md.

Results: implementation9296d6c and charging guard40c7785 pushed/deployed. CI exposed a pre-existing30ms real-timer push drain test race;374aef4 pins the clock after first stalled synthetic request and all52 push tests pass locally onNode22. Final verification46805155375 and deployment46805155371 both succeeded, including actual Worker/KV, legacy compatibility and full disposable API checks. Public production GETs confirm lazy entry /assets/index-3yXRdQcR.js and administrator chunk /assets/AdminDashboard-CWukXk0D.js contain the battery feature and charging guard. No new APK required, no native accuracy/rules/permissions changed, no production test writes. Temporary QA server stopped.

# Android background runs and battle operations (2026-12-02)

- [x] Audit existing Android tracking, invitation notifications, frozen rosters and score settlement.
- [x] Keep online native tracking alive with screen off / another app open, restore UI state safely; verify native lifecycle.
- [x] Notify invited team leaders with a direct action to review invitations; clarify Android system delivery.
- [x] Let the current host leader end an active battle and freeze scoring at the authoritative server cutoff.
- [x] Let each participating team leader approve/reject current members who joined after roster freeze; count only eligible activity after approval.
- [x] Verify permissions, races, scoring, Android/Web UI; build, same-key APK, commit/push/deploy and document real-device limits.

Acceptance: no offline backfill or retroactive team reassignment; existing scores remain unchanged before cutoff. Early finish is host-only and terminal, rejected late members can still use ordinary individual/team activity, and one team's leader cannot approve the other's members. No billing/card/Google Play or iPhone work. Existing distribution signing identity is preserved.

Working notes: implemented native0.3.4/code8 background GPS even without a step sensor, authoritative service acknowledgement, route restoration and visible-only Web snapshots/health checks. FCM uses a consented, binding-only native client and owner/session-checked outbox; three Worker secrets are installed after explicit permission. A dedicated FCM-only identity is configured; the unused downloaded key was removed after user approval. Actual OAuth succeeds; validate_only rejects a synthetic device token without delivery. No billing change.

Battle operations use guarded server-time updates and atomic decisions/admissions. Early finish preserves the original holding coefficient and excludes later/unfinished scores. Found and fixed legacy second-versus-millisecond cutoff writes/status and ISO timestamp parsing. Late admissions exclude older started runs from distance, selected battle territory and shared spot bonuses. Real initial UI revealed epoch1970 approval labels; original rosters now display an ordinary participation label.

Final verification: full1304 tests/65 files, root/backend types, production build and the final real workerd/D1/KV112 checks passed. Browser: real disposable invitation→recipient bell→highlighted card→approval;320/390px fit. Global notification ownership stays bound through dashboard/admin transitions and clears on logout, using a synthetic native bridge plus actual local API. Android CI46789662001 succeeded:34 JVM tests and25/25 instrumentation tests on API35;14 supported tests passed on API26 with11 skipped for old WebView/unsupported fixture conditions. The notification-tap helper now uses the observed System UI title bounds; no background launch privilege was added to the app. Web/runtime46789661994 and deployment46789661949 succeeded for d5651d8; migrations0047–0049 applied. Production page/health and current bundle were checked. Same-key signed output/android/foope-0.3.4.apk (code8) has SHA256 5f751fb434266a4ed7cbf20fce9455aeb3f059b25237e510b3c8322d0974ce23; v2/v3 and existing certificate match verified. Installation guide prepared. Temporary QA servers stopped. Physical outdoor runs, OEM battery behavior and actual FCM receipt remain unverified. See docs/android-background-and-battle-operations.md.

# Team battle invitation button response (2026-12-01)

- [x] Reproduce the inactive/silent submission and distinguish form validation, prerequisites and API failure.
- [x] Fix the cause with explicit visible feedback while preserving battle rules and server validation.
- [x] Verify the actual team screen, mobile layout and successful disposable invitation; tests/build, commit/push/deploy.

Acceptance: pressing the invitation action either submits a valid invitation once or tells the user what to correct. Shared/isolated modes and spots on/off must remain supported. No synthetic battle invitations or GPS are sent to production. Preserve unrelated output files and avoid billing changes.

Findings: spots default ON, region initially null, and the submit disabled condition silently blocked selected opponents until location/region preparation. The disabled button retained full opacity/gradient and looked active. Other failures were rendered above the long form, offscreen on phones. The five-minute default start could also elapse while users filled the form.

Changes: keep the action clickable unless a request is busy; validate opponents/dates/region explicitly with feedback adjacent to the action and an always-visible prerequisite note. Add GPS/preparation/submission progress, completion notice, decimal-lifetime invalid callback, noValidate with explicit date validation, and a ref lock preventing duplicate submissions. Server/gameplay rules and location privacy remain unchanged. Synthetic QA now stubs location and region preparation and can hold/fail requests; it never obtains actual GPS or sends invitations to production.

Verified so far: actual TeamSection at390px, authenticated disposable runner and real workerd/D1/KV, successfully submitted to2 fixture teams and saw approval0/2 with5h lifetime; invitation persisted after page reload. At320px all controls fit214px form width with0 overflows; the missing-region alert is wholly above the bottom navigation. UI fixture: missing opponents/region sends0 requests and shows why; isolated/spotsON with preparation succeeds; shared/spotsOFF sendsnull lifetime; invalid lifetime sends0 additional requests; held submit disables action and shows progress; API error appears next to it. Full1140 tests/57 files, root types and production build pass. API runtime91checks passed. Final deployment check follows. Native code is unchanged; no APK update is needed. The reported physical Android device cannot be controlled here, so its exact failure is not asserted beyond the reproduced shared Web UI defect.

Results: fix1c44c0a committed/pushed. Cloudflare deployment46582678525 and Web/runtime verification46582678584 both succeeded. Production serves /assets/index-wO0wzqMf.js with prerequisite, current-location progress and invitation-success messages. No DB migration, native code or gameplay changes; reopen the Android app/page to load the updated hosted UI. Temporary QA servers stopped and test tabs closed. Screenshots are in local visualization folder battle-invitation (actual screen with synthetic accounts, not a production battle).

# Google sign-in and Android confirmation clarity (2026-12-01)

Scope update after user explicitly approved the recommendation: implement standard native Credential Manager Google account choice in Android0.3.3; remove manual confirmation from the new app's primary path. Retain the existing device handoff only for older APKs, with clear code-first/no-email guidance. Native bridge/client tests and OAuth Android registration must use the same project/stable signing certificate, no billing or extra Google scopes.

- [x] Confirm production Google sign-in/config and distinguish the app confirmation code from Google account verification.
- [x] Register Android OAuth for the existing stable APK certificate in the same Google project, without billing or new scopes.
- [x] Implement native Credential Manager account choice, server verification and explicit sign-out clearing; retain clarified old-APK fallback.
- [x] Verify asynchronous/cancel behavior, UI and auth tests; Android API26/35 build/device tests and same-key signed APK.
- [x] Commit/push, confirm production deployment and document installation / remaining actual Google device verification.

Acceptance: new Android0.3.3 uses the standard Google account picker without manually transferring an8-digit code. Existing Web login and ID/password login stay available, and old APKs show their app code before the browser. Existing-account linking, one-use challenge, server audience, nonce and provider signature verification remain enforced. No fees, billing changes or native permission expansion. Google may independently request its normal account security checks.

Working notes: actual production Web Google login succeeded for an existing linked user. Android OAuth client610074930398-khbj2tscv70akpbbm4k0g47sib1t206c.apps.googleusercontent.com registered for com.physiproof.runner and SHA1 01:3C:9F:AA:7B:67:38:34:98:15:10:AD:C1:DA:77:56:F5:D5:B6:61, derived from the public signed0.3.2 APK without exposing private keys. Server accepts only this additional azp, with the existing Web-client audience and Google signature+nonce checks. No automatic email-based account merging. Native/web bridge shares one reply handler, bounded timeouts and per-request cancellation; credentials stay in memory and HTTPS request bodies.

Verification so far: native commit0e435e8, Android workflow46557939873 API26/35 successful,27 JVM cases and real-WebView instrumented boundary tests (synthetic Google provider, no real device account). Stable-key signed output/android/foope-0.3.3.apk SHA256 ca828b64562beeeaeb2db774046075ab45e4858fc71f0fa0c43f8335d2bdbb66; v2/v3 signature/certificate match existing distribution. Actual native Google account authentication still needs a Google-equipped physical device; it is not proven by synthetic tests. Existing Web Google sign-in was actually completed. UI QA confirms explicit-click-only native requests, cancel/retry, ignored stale challenge/credential and duplicate reply, legacy code-first/no automatic browser and one-time synthetic approval, no live credentials or API writes. Controls fit390px; focused auth44 tests, root/backend types and production build pass. Full suite passed before the final field-whitelist regression was added; final CI reruns all tests.

Results: Web/API commit969e01a pushed and deployed successfully by46558873314. Verification46558873237 passed1138 tests/56 files,10 startup tests, root/backend types, production build, real workerd/D1/KV68, legacyR2 compatibility68 and fullAPI91. Production bundle /assets/index-C7nb8W6z.js includes native capability/sign-in/cancel commands and old-APK no-email guidance. Production config remains enabled; the actual Google-authenticated Web session survives the update and displays the dashboard. Mobile QA at320/390px fits the controls. Cancelled legacy exchange no longer blocks a new attempt; a late old response does not add another sign-in. Installation guide: output/android/インストール手順-0.3.3.txt. New native functionality requires updating the APK; routine hosted Web updates alone cannot add the native bridge. No billing/card/Play signup or iPhone work performed. Google-native real-device account selection through completed session remains explicitly unverified.

# Treasure chest map visibility (2026-12-01)

- [x] Add a show/hide control that clears/restores chest markers and their circles without changing the selected/run chest.
- [x] Verify cached re-show, in-flight loading and active-run behavior, including mobile layout.
- [x] Build, commit/push, and confirm successful production deployment.

Acceptance: a displayed chest layer can be hidden and shown again without another location lookup. Hiding must preserve selection, run telemetry and reward behavior, clean up all Leaflet layers, and prevent hidden results from moving the map. Use synthetic preview data for UI checks; no production GPS/battle/reward writes.

Implementation: MapTreasureChests adds a pressed-state display button after search/selection (including during loading and tracking). The visibility flag gates Leaflet layers, fitBounds and dropdown flyTo; effect cleanup removes markers and selected circles. Selection, cached catalog, expiry, preview polling and game APIs remain independent. An explicit new search opens visibility; a late response does not override a hide made while loading. Visibility/cache are local to the current map mount.

Verified with the actual React component and Leaflet in qa/map-chests.html:3 pins+1circle ->0+0 ->3+1 with unchanged GPS/API counts and selected chest; active-run display and medium preview hide/reappear; restored selected-only run with no catalog yields1+1 ->0+0 ->1+1; a held API response completed while hidden causes0 pins and no camera movement, and hidden dropdown changes do not flyTo. All coordinates, API replies and run state in this page are synthetic, not actual GPS/telemetry/persistence. Widths320/390/1280 fit without control overflow. Screenshots: local visualization folder chest-toggle.

Results: full automated suite1108/55 files and production/frontend builds pass. Implementation aaf4726 pushed; Web verification CI46554523919 and deployment46554523715 both succeeded. Production returns200 and the current app bundle contains the hide control and hidden-state notice. No Android native changes; the hosted Web UI update requires reopening/reloading the app rather than reinstalling the APK.

# Team battle settings responsive overflow (2026-12-01)

- [x] Reproduce horizontal overflow in the real team screen and identify the overflowing controls.
- [x] Apply a scoped responsive layout fix without changing battle rules or submitted values.
- [x] Verify 320/360/390px mobile widths and desktop, then build, commit/push and verify deployment.

Acceptance: the battle settings and long labels fit the available width; datetime/select/input controls remain usable, including the spots-enabled and shared-map states. Preserve the gameplay/API behavior and unrelated local output files. Use disposable QA data for writes.

Working findings: native fieldset/control intrinsic minima, content-box widths and fixed two-column datetime fields made narrow nested cards unreadable (the old datetime fields were about95px wide at320px). Body-level overflow hiding masked inner layout problems. Added scoped border-box/min-width/grid constraints, adaptive one/two-column dates, compact panel padding and shorter select captions. Long opponent names and sibling team names wrap instead of imposing a width floor. No API/gameplay changes.

Verified locally: real dashboard connected to disposable workerd/D1 at320/360/390/768/1280px. Panel/form/main clientWidth equals scrollWidth; no control outside the panel. Datetime fields are214px at320px and remain16px text; desktop uses two columns. Shared map/spots on/off, a50-character team name and an actual synthetic invitation (1.5h lifetime) all worked. Screenshots are in the local visualization folder team-layout; complete production build passes.

Results: implementation commit63b8147 pushed. Web verification CI46552741245 and production deployment46552741120 both succeeded. The public page returns200 and its current CSS contains both the scoped battle settings and adaptive date layout rules. No native Android code or gameplay/API behavior changed; the shared hosted UI receives this update. Safari/physical-device rendering was not directly exercised, so responsive evidence is from the browser at the listed sizes.

# Web and Android functional verification (2026-11-27)

- [x] Run the complete automated suite, both type checks and production build; inventory feature coverage.
- [x] Verify real local Worker/D1/KV persistence and public production availability without production writes.
- [x] Exercise the real Web dashboard/admin and representative save/readback/error paths at desktop/mobile widths.
- [x] Rebuild and exercise Android permissions, bridges, navigation, lifecycle and app UI in an emulator; verify the distributed APK signature.
- [x] Resolve reproduced defects, rerun affected checks and deliver a feature matrix with evidence and explicit unverified field tests.

Acceptance: every current feature group has an explicit observed result (automated runtime test, browser/emulator operation, failure or not verified). Passing the unit suite alone is not proof of every screen/device behavior. Use only synthetic local/test data for writes; no production battle invitations, rewards, profile changes, health reads or GPS injection. No fees, billing enrollment or iPhone work. Preserve unrelated presentation/output files and private signing material. Physical running, battery use, real Google account consent and wearable data require user/device-assisted checks if unavailable.

Working notes: baseline main is dcd525f, with no tracked edits before this audit. Reuse the existing isolated workerd storage harness and exact production Android origin. New emulator tests must never fabricate real-user activity or broaden production access.

Results finalized 2026-12-01: repaired profile visibility mapping, atomic mission/XP awards, team membership/leader integrity, Android pending-start/finish cancellation and online network continuity, and misleading placeholder/health displays. Full Web CI 45929067796 passes 1,108 tests plus 10 startup tests, type/build checks, actual workerd KV68/R2-compat68/API91 checks. Production deployment 45929067792 succeeded. Final Android CI45929067764 passes 16 JVM and 8 API35 instrumentation cases. API26's bundled Chrome69 cannot run the hosted app; version0.3.2 shows a verified update guide (2 passed,6 explicitly unsupported/skipped). Modern-WebView Android8 full operations remain unverified, rather than counted as passed.

Retrieved Android artifacts and matched GitHub ZIP SHA-256 before repackaging. The same private update key signed output/android/foope-0.3.2.apk; v2/v3 verified, APK SHA-256 bdf14542f073782fa3e8805866849e6cd5f5b0c642ab2f28e040313957e2b43f. Full feature matrix: docs/verification-2026-11-27.md, with representative real browser save/reload checks, mobile390px/admin13 sections, actual emulator screenshots, and explicit physical-run/HealthConnect/Google/keyboard/battery limitations. No fees or iPhone work. Production was read-only for QA; only approved application deployment changed production code.

# Installable Android pilot (2026-11-19)

- [x] Inspect the existing runner, native measurement bridge and free build/distribution options.
- [x] Prepare an installable foope APK with replaceable launcher artwork, safe navigation and app-compatible sign-in.
- [x] Verify login handoff security, native unit tests, Web type checks/build and Android APK build.
- [x] Commit/push, obtain the APK and document installation, updates and remaining physical-device checks.

Acceptance: an Android 8+ pilot opens the current hosted foope and can enter the same account through password or browser-based Google login. Existing online-only tracking, measured steps and Health Connect behavior remain. No billing, Play registration, paid plan, card entry or new data-sharing permissions. Web changes remain remotely updateable; native updates require a newer APK. Launcher artwork is temporary and replaceable.

Working notes: reuse the existing Java `runner` rather than the excluded Kotlin prototype. Google GIS cannot run in WebView. Use a five-minute, single-use browser approval with an app-generated secret proof; never place Google tokens or foope bearer tokens in URLs, exported intents or logs. Browser approval explicitly shows the account and matching confirmation code; only the initiating app can exchange the proof for a normal session. Preserve unrelated untracked presentation/output files. Real running and battery behavior require a physical Android device.

Results: all 1,088 Web tests, root/frontend type checks and the Web build pass. The local real Worker/D1 path passes public preparation and a browser approval -> one-time session exchange -> logout of only the new test app session, using a synthetic local account; real-user data and production sessions were not changed. Production deployment run 44464608693 succeeded, including migration 0046, and the production preparation endpoint returns 200/no-store with the exact approved CORS origin.

Android build, native unit tests, APK signature checks and Android 15 instrumentation all pass in run 44465979056 (commit ffa1fa3). The smoke test waits for layout/compositor paint and verifies real visible colored controls; its retrieved screenshot was visually inspected. Fixes retain the screenshot outside the app data removed by Gradle. Foreground-service promotion failures are caught, native heartbeats are not duplicated by Web timers, cancelled requests cannot cancel a replacement Web run, and native course/chest telemetry uses the existing server-compatible four-second interval.

Retrieved artifact 14502735876 and checked archive SHA-256 against GitHub metadata. The local `android:package` command reused a private, ignored signing key and verified the output APK's v2 signature/certificate. Output: `output/android/foope-0.3.0.apk` (2,332,689 bytes), SHA-256 `7b449987f442836651901496ad5de6754499a1c8c9da194ec5f8eca1e2e5ed58`; installation instructions and checksum are beside it. Repackaging preserves the same key and deterministic APK. No billing/paid plan/card/Play enrollment occurred. Physical-device Google account selection, permissions, file picking, actual running, sensor accuracy and battery behavior remain explicitly required field checks, not claims from the emulator test.

# Google sign-in (2026-11-19)

- [x] Add server-verified Google identities, one-use challenges and explicit links to existing accounts.
- [x] Add Google sign-in and first-use profile completion to the current login page.
- [x] Verify signatures, replay prevention, concurrent registration/linking, legacy login and build.
- [x] Configure the project OAuth client and verify real Google sign-in (user-confirmed login and observed linked profile/dashboard).

Acceptance: Google authentication enters the same existing account after explicit linking, while first-time users provide a display name and age. Provider email alone never links accounts.

All 1,072 tests, both TypeScript checks and the production Web build passed. The minified Worker dry run also builds. Created the approved foope-auth-20261119 project and Web OAuth client, configured production/localhost origins, and activated the public client ID in the Worker. The live login page displays Google's official button. The user reported Google login and Chrome's profile shows the linked account; the in-app browser also reaches the authenticated dashboard. The Android browser handoff is documented and verified in the pilot section above; physical-device Google account selection remains a field check.

The final identity checks also reject a mismatched authorized party or future-issued token. A failed Google account-link verification returns a request error while retaining the valid foope session. The focused signed-JWT/SQLite regression suite passes.

# Live personal chest rarity (2026-11-17)

- [x] Validate the current target with the existing chest award geometry and fresh online GPS.
- [x] Show the same estimate on the selected pin and by the finish button, with replaceable tier artwork.
- [x] Verify the estimate stays private and expires, does not award loot by itself, and agrees with completion.

The SQLite integration tests use an open loop, a closed loop, departure, stale GPS, and weekly rollover. Both TypeScript checks, all 1,063 tests, and the production Web build passed. Real-world phone GPS has yet to be verified.

# Treasure chest reward administration (2026-11-17)

- [x] Add a managed reward pool and preserve the contents of awarded rewards.
- [x] Add the admin tab, reward-only artwork selection, and player access to acquired artwork and titles.
- [x] Verify authorization, lottery, asset ownership, deletion, type checks, and build.

All 1,061 tests passed, including SQLite coverage for management, incremental migration, awards and equipment. Team buff definitions are editable; battle grants and live rarity previews are separate design decisions.

# Restore treasure chest visibility during map-provider outages (2026-11-12)

- [x] Reproduce timeouts and identify why a failed lease kept returning “preparing”.
- [x] Extract and verify eligible public walking loops for all 47 prefectures.
- [x] Draw and save weekly chests from the bundled catalogue, recovering failed and empty weeks.
- [x] Verify stable placement, old-row recovery, type checks, tests, and the Web build.

The bundled OpenStreetMap snapshot has 2,393 candidates (266 in Tokyo and 108 in Kanagawa). The SQLite test restores both a failed lease and an already marked empty week with all fetches disabled, and confirms concurrent users receive the same placement. All 1,057 tests pass.

# Foope and personal map treasure chests (2026-11-12)

- [x] Identify existing GPS, prefecture, uniform, and design-document integration points.
- [x] Implement prefecture-scoped shared placement, a target frozen at run start, and per-account reward claims from online GPS.
- [x] Connect reward inventory to the personal uniform editor and change user-facing app names to Foope.
- [x] Verify GPS geometry, duplicate/retry behavior, ownership, type checks and build.
- [x] Rewrite the 14-chapter specification and verify the resulting document.

Acceptance: closing a valid loop around the selected chest awards one persistent cosmetic of the correct tier per player and box. Other players can still claim that chest. Team battle items remain a design item.

Verified 1,056 tests, root and frontend type checks, production-configured Web build, and 14 Google Docs headings and body content. Live Tokyo Overpass probes timed out from the workstation; provider failover and candidate parsing were exercised using fixtures. Phone GPS performance remains to be tested in the field.

# Local / production administrator screen parity (2026-10-16)

### Acceptance criteria / plan
- Compare the actual local and production admin routes and served code. Do not treat the isolated, in-memory Uniform Studio fixture as the full administrator application.
- Restore the local API and apply pending migrations only to local D1. Keep local D1/KV, credentials and sessions isolated from production; do not copy real users, tokens or production images, grant roles, or redirect local writes to production.
- Make the ordinary admin route easy to find from the diagnostic page and clearly identify synthetic data. Provide a reproducible one-command local startup that runs migrations and both required servers without logging secret bindings.
- Verify navigation/layout, fail-closed admin access, local persistence and startup errors; run regression tests/typecheck/build. This task does not authorize a new production deployment or commit/push.

### Checklist
- [x] Diagnose: local tab points at /qa/uniform-studio.html, which mounts only the component fixture; 5173 is running, 8787 is stopped. Local migrations 0033-0035 are pending. Both environments use the same AdminDashboard source; there is no DEV/PROD admin layout fork.
- [x] Clarify fixture entry, restore real local startup/migrations and normal admin route.
- [x] Verify API/proxy/storage/auth, fixture link, regression tests/typecheck/build and document results.
- [x] Human-assisted visual comparison completed after the user logged in locally. No production session copied or roles granted.

### Results / evidence
- Added npm run dev: applies pending migrations with --local, starts the real Worker and Vite, checks readiness and stops owned servers together. Uses process.execPath/argument arrays, loopback fixed ports, no production API override, no secret-binding startup output and no unrelated-process termination. Existing separate startup scripts remain available.
- Applied local migrations 0033-0035 without replacing users/designs. Local frontend/API now run at 127.0.0.1:5173/8787; Vite proxy uses the same IPv4 address. Public local catalogue reports KV ready, 3 standard models, zero local image usage; unauthenticated admin remains 401. No production data is imported or modified.
- The fixture now visibly says it is component-only/in-memory, warns that reload loses fixture data, and links to /admin?tab=uniform-templates and the actual workshop. It does not impersonate an administrator or acquire a real session.
- 811 tests (12 new), typecheck, normal and production-equivalent frontend builds passed. Production-equivalent JS exactly matches deployed index-ByDF0Ac1.js, SHA-256 3765C4F5A263AE09AC0BB3C8DBA5A9ED813657230BE07CDAADE0BFD5DA7300C8. Existing large-chunk/mixed-import warnings remain. Actual duplicate startup exits 1 without stopping the existing API; ownership/valid-PID shutdown logic is separately tested without terminating real unrelated processes.
- Native in-app browser confirmed the new fixture notice/link, real local app loading, and general-user redirect rather than an admin bypass. The user then logged in locally. Actual local/production UI comparison matches all 11 admin menus, selected tab, background and both uniform sections; local shows 3 models / 6 completed templates. Aggregate counts differ because DBs are intentionally separate.
- Imported an owned synthetic SVG through the real local file picker, saved ローカル保存確認_20261016 as a private local draft, navigated to a fresh full page, and re-fetched its 244×480 image / 98×192 thumbnail from local D1/KV. Local writes increased from 0 to 2; no other existing records were modified. Screenshot: OS temporary directory physiproof-local-admin-fixed-20261016.png. This is the ordinary app, not the in-memory fixture.
- Local changes only, not committed/pushed/deployed. Production test material from the preceding request stays a private draft; this fix performs no production writes.

# Card-free uniform image storage via Workers KV (2026-10-16)

### Acceptance criteria / plan
- User approved replacing unactivated R2 with Workers KV on the Free plan; never enter card details, activate R2, or change to a paid plan.
- Preserve D1 metadata, immutable versions, admin session checks, legacy uniforms, running and scoring. Storage adapter adds KV without reinterpreting pre-existing R2 keys.
- Represent storage/provider/usage in shared contracts; reserve upload/storage budgets atomically in D1 before KV writes. Never publish a partially uploaded version.
- Treat existing-version KV misses as temporary propagation (503, no-store, Retry-After), not permanent public 404 cache entries. Keep draft edits on failed uploads.
- Verify real workerd/D1/KV persistence, concurrency/quota/failure/privacy cases and mobile UI; provision a dedicated namespace, deploy and confirm actual remote storage.

### Checklist
- [x] Inspect implementation, previous pending changes and official KV limits/consistency.
- [x] Shared status contracts, append-only budget migration and KV adapter/API.
- [x] UI for storage readiness/limits and transient retry; preserve existing behavior.
- [x] Real KV persistence: 52 workerd checks, same 52 for legacy R2 fallback, quota/concurrency/privacy tests; dedicated free namespace created and binding configured.
- [x] Commit/push, deploy and confirm actual production KV binding, migration and frontend delivery.
- [x] Human-assisted final production upload/readback completed after the user's administrator login: created private draft 本番保存テスト_20261016, reloaded the page, re-fetched 976×1920 PNG / 98×192 thumbnail and drawing source, and matched the saved layer coordinates. Public search returns zero draft items; 45,692 stored bytes / 3 writes. No other existing production records changed.

### Working evidence
- Created only the dedicated KV namespace `my-app-backend-UNIFORM_ASSETS_KV` (ac3d9ea43b8f4d1fbb7d35a05f76b1ba) using existing approved OAuth. No R2 activation, billing change, card registration or paid plan.
- Reservations count ambiguous/failed writes conservatively and are committed with metadata in the same D1 batch. Unique keys and stored provider prefixes preserve old versions and concurrent winner objects.
- Workerd caught the installed Miniflare's older minimum cacheTtl (60 seconds); use 60 for provider caching while client retries every 30 seconds. Browser failures were not marked as completed verification.
- Final verification: 799/799 tests, typecheck, production frontend build and whitespace checks passed. Native in-app browser synthetic QA at 390px verified loaded PNG, editable image, new revision, immediate thumbnail, persistent save notice and in-bounds storage help. Runtime persistence was checked separately against real on-disk D1/KV, not inferred from the memory UI fixture.
- Current OAuth can create/list this KV namespace but direct value writes return 10000; temporary Worker deploy also lacked script-deployment access, so no temporary Worker or remote test values were created. These were bounded diagnostics only. Do not broaden permissions silently; use the established CI deployment token for the production binding and clearly separate local upload evidence from production upload evidence.
- Delivery: ffa2947e867fa902cf2d0beb4922bfc5edba9d8e pushed normally to main with the previous author. GitHub Actions run 38837667820 succeeded through D1 migration 0035, Worker and Pages deployment.
- Production public catalogue reports storage_ready:true, provider:kv, capacity_bytes:900000000 and daily_object_write_budget:900; API health is online, admin without authentication is 401, dashboard is 200 and serves index-ByDF0Ac1.js with the new storage/retry UI. Live browser confirmed the workshop and three standard models without saving/changing the current user's design.
- Storage uploads/readback/restart were verified locally in the real Worker runtime (52 checks each for KV/R2) and browser persistence flows only in the explicitly synthetic fixture; a real production administrator upload is not claimed. No subscription, card registration or existing production user-data mutation occurred.

# Uniform image registration activation (2026-10-16)

### Acceptance criteria / scope
- Enable actual image/thumbnail/editable-source persistence and subsequent reload, not only the memory-based QA fixture.
- Reuse the existing Hono Worker/D1 and versioned R2 adapter. Do not introduce an unrelated hosting service or change running/scoring/legacy uniforms.
- User approved adding workers:write for project image storage and related settings. Stop before a new paid subscription/payment registration.
- Verify PNG upload, versioned image/source retrieval, private draft access, unchanged previous versions, regression tests and deployment configuration.

### Checklist
- [x] Inspect clean baseline, implementation, cloud connection and repository lessons/rules.
- [x] Refresh approved Cloudflare authentication. First browser consent timed out; the authorization link reopened in Codex completed successfully with the approved workers:write and existing scopes.
- [x] R2 activation was blocked by 10042; user rejected card registration. Superseded by the approved card-free KV plan above; R2 activation is no longer required.
- [x] Replaced the proposed R2 production configuration with the KV plan above.
- [x] Verify local actual registration/reload (51 workerd/D1/R2 checks), all 788 regression tests and typecheck; record the external blocker.

### Working notes / evidence
- Added scripts/verify-uniform-storage.mjs: full production Worker bundled into workerd, all real migrations applied to fresh on-disk D1, R2 images and source persisted in a unique OS temporary directory. No external network requests or real users.
- Actual API verification passed 51 checks: password-issued proof, draft privacy, PNG upload/readback, source readback, full runtime restart, persistence of token/metadata/images, publication, conflict handling and old-version retention after hiding.
- This verifies the runtime/storage code, not production Cloudflare provisioning. Do not mark remote R2 connected until account/bucket/binding and actual remote access succeed.
- Cloudflare authentication successfully refreshed 2026-10-16. Read-only bucket listing then returned account activation error 10042, not the previous missing-scope 10000. Opened the account's R2 Overview for the human to complete the subscription/checkout flow. Existing production Worker, D1 data and Wrangler bindings are unchanged.

# Uniform Studio integration (2026-10-13)

### Acceptance criteria and working notes
- Integrate the friend's SVG garment renderer, front/back patterns, fabrics, lettering and administrator drawing workflow into PhysiProof. Do not copy credentials, data/admin.json, logs, ZIPs or friend-only server authentication.
- Add an explicit new design version while retaining exact legacy records/rendering. Keep personal/team separation, leader-only common edits, member-only own lettering and optimistic revisions.
- Administrators can add garment MODEL definitions as well as pattern/emblem images. Assets use immutable versions; hiding/updating a catalogue entry cannot change already-saved uniforms. Keep completed-outfit presets separate from component assets.
- Store image/thumbnail/editable-source objects in R2 and small metadata/settings in D1. Catalogue reads are paginated and exclude image payloads; only selected version resources are fetched. No new purchases/subscription changes without permission.
- Scope styles and use >=16px mobile inputs. Preserve the existing bottom-navigation keyboard behavior, running/map/scoring functionality and unsaved drafts on failed updates.
- Existing local Wrangler OAuth has account/read + D1/write but no R2 permission. Inspect the connection and request only the necessary user action while completing independent work.

### Checklist
- [x] Inspect friend code, current contracts/permissions, tests, deployment and clean Git baseline.
- [x] Define versioned shared contracts and additive immutable asset storage/migration; missing R2 fails closed.
- [x] Implement paginated APIs, source privacy, password-authenticated administrator proof and personal/team/preset reference validation.
- [x] Integrate renderer/editor and administrator asset/model/drawing UI; retain legacy renderer unchanged.
- [x] Verify actual SQLite transactions, fake R2 uploads/rollback/concurrency, PNG and renderer boundaries; 788 tests pass.
- [x] Typecheck and production build pass. Synthetic browser QA verifies pattern selection/save, model clone/publish, drawing/PNG/source reload, 390px no clipping and 16px inputs, and 1280px preview.
- [ ] Provision/bind production R2: renewal requesting workers:write was rejected by safety review; explicit permission question pending. No OAuth renewal, bucket, purchase or payment registration occurred.
- [x] Commit/push and verify deployment; image uploads remain disabled without R2.

### Verification record
- Feature commit: cbe0820715f955720d796d49568756b798f642cc, main pushed without force; same author as previous commit.
- GitHub Actions run 38350747146 succeeded, including typecheck/build, D1 migrations, Worker and Pages deploy.
- Production /dashboard returns 200, serves index-B8Y02XAE.js and index-y4DAWKbm.css; API health returns online:true.
- Local working tree matched origin/main after feature push. Test results: 788/788 passed; no old designs or running/scoring rules migrated.
- Production image uploads are NOT ready: no R2 bucket or binding has been created; explicit broader-scope permission still pending. No purchase/payment step was performed.

# Prefecture-wide battle spots (2026-10-09)

### Acceptance criteria and working notes
- Resolve the creating leader's fresh GPS to a Japanese prefecture on the server. Fix that prefecture and random public-walking-path spots per invitation; participants share the same saved layout.
- Cover the prefecture, including mapped islands, rather than the old 2km circle. Public permission and reasonable spacing remain mandatory; never fabricate spots in the sea/private land.
- Persist reusable prefecture candidate data, with bounded provider attempts, expiry and cooldown. Preparing a region must not create invitations or contact opponents.
- Additive migration and explicit scope preserve all old invitations, scoring, captures and map separation. GPS is used to resolve the prefecture, not exposed as the leader's exact location in new battle summaries.
- Keep a bounded number of well-distributed spots for mobile/scoring performance; counts may vary with public-path coverage. Do not cap territories.

### Checklist
- [x] Inspect current schemas, map/scoring services, migrations, provider constraints and repository rules.
- [x] Define contracts/migration and implement region resolution, cached candidates and saved placement.
- [x] Update leader GPS preparation UI, region labels and map overview without changing scoring.
- [x] Add real SQLite, geometric, cache/network and client regression coverage.
- [x] Verify full tests/typecheck/build and a bounded real Tokyo preparation without production invitations.
- [x] Review diff, commit/push with preceding author identity and verify normal deployment.

### Results
- Added shared region/scope contracts and additive migration 0033. A leader-only preparation endpoint resolves fresh GPS against all 47 pinned, attributed prefecture polygons; public walking-node candidates are persisted per prefecture with a daily cache, seven-day outage fallback and owned D1 leases/cooldowns.
- The invitation rechecks fresh GPS and the confirmed prefecture, then atomically fixes random county-wide spots (up to 512, minimum 500m separation). Spatial binning preserves mainland/island coverage, and 25-spot SQL chunks stay under D1's 100-bind limit. New summaries expose the prefecture/spot bounds, not exact leader GPS. Old radius invitations and scoring are unchanged.
- Updated GPS preparation/region labels, collapsed rule help and map overview. Typecheck, workspace build, whitespace checks and all 764 tests pass, including 94 actual SQLite integration cases. Existing mixed-import/large-chunk frontend warnings remain. Worker bundle verification measured about 1.56MB gzip; boundary data is not included in the browser bundle.
- Live verification with actual Tokyo public map data returned 36,362 walking nodes, 7,180 stored candidates and 467 generated spot positions spanning mainland to Ogasawara in 29 seconds; a second preparation reused storage without another map query. Each invitation's random count/layout may differ. Only public coordinates and :memory: SQLite were used, with no production invitation or DB writes.
- A live primary-provider empty-area inconsistency was caught and covered by a backup regression test. Production smartphone GPS/form submission and visual browser QA are not verified.
- Feature commit 9b3d709 was pushed to main with the preceding author identity. Deployment run 37869628388 succeeded, including typecheck/build, remote migration 0033, Worker and Pages deployment. Public dashboard returned HTTP 200 with index-BCnmYncb.js containing the region workflow; backend health remained online and the new unauthenticated region request returned HTTP 401. No real opponents were contacted for verification.

# Spot map retrieval reliability (2026-10-09)

### Acceptance criteria and working notes
- Preserve spot placement, public-access filtering, spacing, immutable battle rules and existing invitations. No schema/DB migration is needed: the shared invitation contract is unchanged.
- Reduce map query/output size, use at most two sequential public Overpass providers, and respect 406/429 cooldowns instead of rapid retries.
- Reuse fresh walking data for one hour and a last successful map for at most 24 hours during outages. Never invent coordinates, silently disable spots, or save a partial invitation on failure.
- Reject partial/error JSON, ignore corrupt/failed optional caches, and coalesce concurrent identical map lookups.
- Verify regression tests, full tests/typecheck/build, one bounded live public-park map lookup, then commit/push main and check the existing deployment workflow. Do not create invitations against real teams as a diagnostic side effect.

### Checklist
- [x] Inspect reported 504 failure, shared contract, current service and provider policies.
- [x] Implement resilient retrieval and update rule/help copy.
- [x] Add regression coverage and verify real map retrieval without production DB writes.
- [x] Run full verification, review the exact diff and record lessons/results.
- [x] Commit/push with the preceding author identity and verify deployment (f27e7ef; main deployment succeeded).

### Results
- Replaced the single broad Overpass query with an explicitly-public small query and two sequential, 15-second-bounded providers. Fresh/last-success caches, cooldowns, malformed/partial-response rejection and same-area in-flight coalescing preserve existing spot placement and battle rules. Added compact help copy; no schema, migration or existing data changes.
- Added 25 service regression cases and one actual Hono/SQLite invitation case proving fallback, atomic saving and fixed spot coordinates. All 725 tests, typecheck, workspace build and whitespace checks pass; existing mixed-import/large-bundle build warnings remain.
- Executed the changed generator against real public-park map data without saving a production invitation: HTTP 200 from Private.coffee, six valid spots, minimum spacing 658m, 2.6 seconds and one external query. Real production-browser submission is not verified because the browser helper was unavailable in the preceding diagnostic turn.
- Commit SHA, push and deployment outcome are reported in chat after execution. The existing main CI handles deployment; no manual production DB writes or migration are required.

# Dashboard ink-street visual pass

## Goal and acceptance criteria
- Restyle the dashboard home with a vivid, playful ink-street game atmosphere without using Splatoon logos, characters, or copied assets.
- Preserve all current actions, API calls, data, and responsive behavior.
- Keep text readable, add visible keyboard focus, and respect reduced-motion preferences.
- Run the frontend build and show the changed dashboard in the local preview.

## Working notes
- Scope: dashboard shell, home hero, home cards, and navigation styling only.
- Existing baseline: frontend build passes with existing chunk-size and mixed dynamic/static import warnings.
- Local preview at `127.0.0.1:5173` was not responding; start Vite after the edit.
- No backend, database, dependency, or asset changes.

## Checklist
- [x] Inspect current dashboard, home component, project rules, and Git status.
- [x] Run the baseline frontend build and check preview availability.
- [x] Implement the dashboard visual refresh in existing components/styles.
- [x] Verify the frontend build and HTTP preview response.
- [x] Record results and remaining warnings.

## Results
- Replaced the home brand-only header with a Japanese field-report hero and added ink-street styling to the dashboard shell, HUD cards, quick actions, and mobile navigation.
- Kept actions, API calls, and data logic unchanged; added visible keyboard focus and reduced-motion handling.
- `npm run build --workspace=@my-app/frontend` passes. Existing warnings remain for mixed static/dynamic imports and the large JS bundle.
- `git diff --check` passes. `http://127.0.0.1:5173/dashboard` responds HTTP 200; the preview was queued in the Codex panel. Automated screenshot capture was unavailable because the computer-use helper failed to start.
- No backend, D1, dependency, or deployment changes. Changes remain uncommitted.

## Multi-team battle implementation

### Goal and acceptance criteria
- A team leader can select one or more opposing teams for a single period-based battle.
- Each invited team leader responds independently; any decline rejects the event, and scoring begins only after every invited team accepts.
- Battle results show each team's raw point total; team-size normalization is intentionally not performed.
- Only verified live push-up records during the battle window count, with roster snapshots per team's acceptance.
- Local D1 only; no Cloudflare remote migration, deployment, or Git commit.

### Working notes
- Preserve the already-applied `0024_add_team_battles.sql`; add an additive `0025` migration for participant invitations and legacy backfill.
- The legacy `team_battles.team_b_id` remains as a compatibility field; new behavior uses participant rows.
- The current local implementation has user changes in dashboard/design files; avoid unrelated edits.

### Checklist
- [x] Update the shared Zod contract for multiple opposing teams and participant score/status summaries.
- [x] Add a D1 migration for participant invitation state and backfill existing battles.
- [x] Update create/respond/list APIs and keep realtime-only score accounting.
- [x] Update the team UI to multi-select opponents and show a per-team scoreboard.
- [x] Add schema regression tests and run typecheck, tests, build, local migration, and preview checks.

### Results
- Added participant-based invitations. All invited team leaders must accept before the event is scheduled; one decline cancels the event.
- The team tab now uses checkboxes (up to 50 opponents) and shows each team's raw points and invitation state. No team-size normalization is performed.
- `0025_add_multi_team_battle_participants.sql` was applied to local D1 only, with a backfill for existing two-team battles.
- `npm run typecheck`, `npx vitest run` (12 tests), `npm run build`, and `git diff --check` pass.
- Local API smoke checks passed for multi-team listing, staged acceptances, and cancellation on decline. Temporary test rows were removed.
- The local dashboard responds HTTP 200. No remote D1, deployment, or Git commit was changed.

## Running-first activity modes and team territory battles

### Goal and acceptance criteria
- A run is recorded once with its personal/team mode and the team selected at that time; later membership changes never reassign it.
- Every valid run contributes to the runner's personal distance. Only team-mode runs contribute to the snapshotted team's cumulative distance.
- Personal and team territory layers are separate. Team polygons from different members merge geometrically, with overlap counted once and member attribution retained in run records.
- Team battles use only online-accepted activity during the battle window. Distance and territory net change are reported separately; pre-existing area is not carried into the battle score.
- Existing territories become personal territories. Existing run distance is carried over only as a clearly marked best-effort estimate; it is never backfilled as team activity.
- The app displays an online-required state offline, and offline queues are not replayed as team or battle contributions.
- Local migration, typecheck, tests, build, and local-preview checks pass; no remote D1 or deployment changes.

### Working notes
- User approved battle territory scoring as team area change from battle start to end, including losses, with old area excluded.
- User approved treating all existing territories as personal and best-effort migration of existing distance.
- User wants the app itself unavailable offline. Current app stores offline run/push-up/meal queues; these must not auto-sync under the new policy.
- Current territory distances are aggregated into mutable territory polygons; add run-level records as the authoritative source for distance.
- Current territory updates can change ownership geometry; keep the personal and team layers isolated so personal mode cannot alter team battle area.
- Team battle scoring coefficients are adjustable but must be snapshotted per battle so an active battle's rules cannot change mid-event.
- Personal distance includes runs in either mode; team distance and battle eligibility are based on mode/team snapshots.

### Checklist
- [ ] Define shared Zod schemas for activity modes, run summaries, distance/area battle scores, and adjustable scoring settings.
- [ ] Add additive D1 migrations for run-level distance records, battle score events/baselines, and legacy territory/distance treatment.
- [ ] Implement authenticated online run recording with immutable mode/team attribution and idempotency.
- [ ] Separate personal and team territory mutations; preserve same-team cross-member union and unique area accounting.
- [ ] Implement battle distance and net-area scoring restricted to the accepted roster and battle window; remove push-up battle scoring.
- [ ] Add APIs for home/team profile distance summaries, current uniforms, battle score rates, and member visibility.
- [ ] Update run-mode/uniform UI, home and team member summaries, and battle scoreboard; de-emphasize strength-training UI without destructive data deletion.
- [ ] Add an app-wide online-required gate and prevent legacy offline queues from syncing.
- [ ] Add schema, API, territory, scoring, privacy, and offline regression tests.
- [ ] Apply migrations to local D1 only; run typecheck, tests, build, and preview checks.
- [ ] Record results and remaining caveats.

## Running-only missions and territory fortification removal

### Goal and acceptance criteria
- Daily missions are created and progressed only by completed online running sessions with positive distance.
- A running mission grants XP only; exercise and meal-analysis features remain usable but grant no XP, achievements, or mission rewards.
- Territory overlap always uses the same normal area subtraction, regardless of legacy fortification values.
- Remove fortification UI and claim flow without deleting the legacy database column or existing user records.
- Preserve running, team battles, territory merging, and the pending ranking text-search changes.

### Checklist
- [x] Update shared mission contract and backend mission lifecycle.
- [x] Remove fortification-dependent territory capture and merge behavior.
- [x] Remove fortification and non-running reward UI; keep exercise and meal analysis available.
- [x] Add/adjust regression tests and run typecheck, tests, build, and preview checks.
- [ ] Review diff, commit with the existing author metadata, push, and verify deployment workflow.

### Results
- Daily mission progress now comes only from a completed online run with positive distance. Claiming it grants 100 XP; push-up logging and meal analysis remain available but do not grant XP, achievements, or mission progress.
- Removed fortification effects and related UI. Territory overlap/capture follows the normal geometry rules; legacy DB columns and historical user records are preserved.
- Preserved the in-progress ranking text search and included its files in the same pending change set.
- `npm run typecheck`, `npx vitest run` (28 tests), `npm run build`, and local preview HTTP checks pass. Build reports the existing mixed-import and large-chunk warnings. No schema change was required, so no D1 migration was added.
- `packages/backend/wrangler.toml` contains a plaintext API-key-like setting. It was not changed or included; if that value has been pushed to a public remote, rotate it.

## Lifetime running titles

### Acceptance criteria and working notes
- Use personal lifetime distance, including completed personal/team runs and the existing legacy-distance carryover.
- Award the agreed 12 titles at 1, 5, 10, 25, 50, 100, 200, 300, 500, 750, 1,000, and 2,000 km.
- Before 1 km, show no earned title and progress toward the first title. Keep the highest title beyond 2,000 km.
- Show the current title, next target, and progress on Home; show member titles and their profile progress within the existing team visibility scope.
- Derive titles from the already-persisted lifetime distance; no new D1 migration or reward changes are needed.
- Commit and push using the preceding commit's author identity, then propose higher titles without implementing unapproved thresholds.

### Checklist
- [x] Inspect repository rules, lifetime-distance aggregation, and profile UI.
- [x] Implement shared title schemas/definitions, progress logic, and responsive profile displays.
- [x] Verify all milestone boundaries, initial/max states, typecheck, build, tests, and UI rendering.
- [x] Review the verified change set for delivery. Commit/push and workflow status are reported with the delivery.

### Results
- The shared definitions drive both Home and team-member views from persistent lifetime distance. No database migration is required.
- Initial typecheck, build, and all 61 tests passed, including 33 title/progress tests.
- Headless browser checks cover initial titles, exact milestones, maximum/above-maximum distance, 12-title expansion, info hints, and viewport widths 320/390/768/1365.
- Visual review caught a member-profile dialog positioned relative to a filtered ancestor; moved that dialog to a body portal and retained viewport-bounded scrolling.
- Final typecheck and full workspace build passed after the dialog correction. The existing mixed-import and bundle-size warnings remain.
- The final browser checks passed for six distance states, all four widths, expanded milestones, hint open/close, team badges, profile open/close, and vertical close-button bounds at 320px. No page JavaScript errors were recorded.

## Upper running titles

### Acceptance criteria
- Extend the agreed ladder with 3,000 km / 超越のランナー, 5,000 km / 神話のランナー, and 10,000 km / むげんのランナー.
- Preserve the existing titles. At 2,000 km, continue toward 超越; keep むげん as the highest title beyond 10,000 km.
- Home, milestone lists, and team-member profiles must show the 15-stage ladder using the same shared definitions.
- Propose further upper tiers separately from this implementation.

### Checklist
- [x] Review the compatible shared schemas, definitions, progress logic, and displays.
- [x] Extend the title definitions and boundary/progress tests.
- [x] Verify typecheck, tests, build, and responsive browser scenarios.
- [x] Review the verified changes for delivery.

### Results
- The shared ladder now contains 15 titles. The existing views automatically use the new stage count and next-title targets.
- Typecheck, full workspace build, and all 70 tests passed, including 42 title tests. Build retains its existing mixed-import/bundle-size warnings.
- Browser checks passed for 12 distance states and widths 320/390/768/1365, with all 15 milestones, member badges, profile and hint open/close, and no page JavaScript errors.

## Running titles through 30,000 km

### Acceptance criteria
- Add the approved titles at 15,000 km / 次元のランナー, 20,000 km / 宇宙のランナー, and 30,000 km / 創世のランナー.
- Continue progress beyond 10,000 km and retain 創世 as the current highest title beyond 30,000 km.
- All existing title views must use the 18-stage shared ladder without changing distance accounting.
- Commit and push the verified implementation; separately propose further thresholds and titles through 100,000 km.

### Checklist
- [x] Review current definitions, compatible schemas, and automatic title displays.
- [x] Add the three titles and update milestone/progress verification.
- [x] Verify typecheck, tests, build, and mobile/desktop browser displays.
- [x] Review the change set for delivery.

### Results
- The shared ladder now has 18 titles. Existing Home and team-member views automatically follow the new stage count and next-title targets.
- Typecheck, full workspace build, and all 79 tests passed, including 51 title tests. Existing mixed-import and bundle-size build warnings remain.
- Browser verification passed for 18 distance states and widths 320/390/768/1365, all 18 milestones, the new next-title targets, maximum-title display, hint and member-profile open/close, and viewport bounds. No page JavaScript errors were recorded.

## Running titles through 100,000 km

### Acceptance criteria
- Add the approved tiers at 40,000 km / 万象のランナー, 50,000 km / 至高のランナー, 75,000 km / 究極のランナー, and 100,000 km / 走りの化身.
- Continue progress beyond 30,000 km. At and beyond 100,000 km, retain 走りの化身 with no further target.
- Home, title milestones, and team-member profiles must use the same 22-stage ladder and existing lifetime-distance accounting.
- Deliver the verified changes with the established commit/push workflow.

### Checklist
- [x] Review compatible schemas, definitions, tests, and title displays.
- [x] Add the four title tiers and update milestone/progress coverage.
- [x] Verify typecheck, tests, build, and responsive browser scenarios.
- [x] Review the verified change set for delivery.

### Results
- The shared ladder now contains 22 titles. Existing Home, milestone, and team-member views automatically use the new stage count and next-title targets, without changing distance accounting.
- Typecheck, full workspace build, and all 91 tests passed, including 63 title tests. Existing mixed-import and bundle-size build warnings remain.
- Browser checks passed for 26 distance states and widths 320/390/768/1365, all 22 milestones, the new next-title targets, and the highest-title display at and beyond 100,000 km. Hint and member-profile open/close and viewport bounds passed, with no page JavaScript errors.

## Uniform editor

### Acceptance criteria
- Add an accessible, responsive uniform tab with original presets, separate selectable parts, colors, bounded emblem placement, name/number, front/back previews, save, and re-edit.
- Persist one personal uniform and one team common uniform in D1. Only the current team owner edits the common design; members edit their own team name/number.
- Display the selected activity uniform on Home and during running, and both uniforms on same-team member profiles. Keep avatars, map identification colors, distance and scoring unchanged.
- Use shared Zod schemas, authenticated Hono RPC, additive migrations, stable versioned assets, and revision conflict protection. No uploads or third-party brand copies.

### Checklist
- [x] Inspect existing schemas, auth, navigation, team ownership, and displays.
- [x] Implement schemas, D1 persistence, and permission-checked API.
- [x] Implement original SVG renderer, editor tab, and display integration.
- [x] Verify schemas/API authorization, persistence, conflicts, typecheck, tests, build, and responsive UI.
- [x] Summarize results and local preview; do not push/deploy without a new request.

### Working notes
- Existing app authentication uses test-token UID headers; reuse this interface without broadening this task into auth migration. This is not production-grade identity verification.
- One saved design per personal/team scope, with independent member lettering. No history/scoring changes or live run data migration.

### Results
- Added a uniform tab and six original presets; three bases, eight patterns, six line options, nine emblem choices (including none), seven editable colors, bounded emblem placement/size, three fonts, and name/number. SVG IDs are per-instance; version-1 artwork remains stable.
- Added personal/team/member-lettering persistence with authenticated identity-derived owners, same-team member viewing, leader-only common edits, guarded UPSERTs, and revision-conflict rejection. Local D1 migration 0029 applied successfully; no remote migrations/deployments or commits/pushes performed.
- Home and the running map show the activity-mode uniform; team profiles show individual/team uniforms. Avatars, distance accounting, scoring, and territory identification colors remain unchanged. Admin menu visibility now includes uniforms.
- Typecheck, workspace build, and all 234 tests passed (143 new uniform schema/API cases). Existing mixed-import and bundle-size warnings remain.
- Browser verification using the actual uniform router and an isolated SQLite database passed save/reload, personal/team separation, name/number independence, owner/member permissions, conflict preservation, validation, member galleries, and existing offline gate/reconnection. Widths 320/390/768/1365 passed; no page JavaScript errors. Mobile/desktop screenshots were inspected.
- Built-in browser automation could not start because of its Windows sandbox helper error; headless browser verification was used with synthetic identities/data, never existing user data. Preview: /dashboard?tab=uniform.

## Admin uniform template catalog

### Acceptance criteria
- Manage complete designs in Admin: create/edit/copy, metadata/category, draft/published/hidden, display order, front/back thumbnails and previews.
- Persist the catalog in D1, seed the existing six designs, show only published items to users, and support search/category/pagination for growing catalogs.
- Copy selected design values into user/team uniforms; template edits or hiding must never alter saved uniforms. No uploads/new artwork registry in this phase.
- Check admin role in the backend, validate shared schemas, reject stale updates, and retain drafts after errors. Preserve previous uniform editor work.
- Verify typecheck/tests/build, real SQLite SQL and responsive UI, then commit/push the scoped editor and catalog work using the previous author identity.

### Checklist
- [x] Review existing editor, admin routes, schemas, and deployment workflow.
- [x] Implement schemas, migration and catalog APIs.
- [x] Implement admin management and published catalog integration.
- [x] Verify permissions, publishing, copies, saved-design stability, conflicts, pagination and responsive UI.
- [x] Review the complete editor/catalog change set and prepare the verified commit/push delivery.

### Working notes
- Existing test-token auth remains a known production limitation; use DB-backed admin role checks without changing unrelated identity flows.
- main push triggers the established Cloudflare migrations/Worker/Pages workflow; do not perform separate remote data writes.

### Results
- Added DB-backed complete-design administration with create/edit/duplicate, name/category/description, draft/published/hidden states, sort order, front/back previews, filtering and pagination. The existing six designs are seeded by additive migration 0030, applied locally.
- Uniform workshop now reads only the published catalog with search/category/page controls and explicit refresh. Selection copies design values; subsequent editing/hiding of the source leaves saved personal/team designs unchanged.
- DB-backed admin checks and guarded writes protect management endpoints within the existing authentication interface; optimistic revisions reject conflicts and preserve the editing draft.
- Typecheck, workspace build, git diff whitespace checks and all 373 Vitest cases passed (139 new catalog/schema cases). Existing mixed-import and bundle-size warnings remain.
- Real SQLite verification executed the actual migrations/routers and passed seed equality, published-only visibility, literal search, ordering, pagination, revisions, duplicates and personal/team snapshot independence.
- Isolated browser checks passed new/save/publish/hide/duplicate, metadata-only save, user selection/persistence and conflict draft preservation at widths 320/390/768/1365 with no page errors. Existing uniform/team/offline checks also passed. Mobile/desktop screenshots were inspected.
- Delivery includes the previously uncommitted uniform editor and catalog work. main push uses the existing GitHub Actions Cloudflare D1 migrations/Workers/Pages workflow; the delivery SHA and deployment result are reported in the chat.

## Unified application icons (local trial)

### Acceptance criteria
- Replace mixed emoji UI decoration with the existing Lucide SVG family: consistent stroke/size, currentColor, subdued inactive state and existing neon active/recording state.
- Keep readable labels, navigation, keyboard/focus, help behavior, recording state, notification/badge meanings and map actions intact.
- Cover main dashboard/Home/map/team/rankings and secondary app/admin chrome; preserve personal avatars, user-authored content, uniform artwork, maps, API data and scoring.
- Use frontend-only presentation changes: no shared data schema/DB change or new dependency required.
- Show the local trial and inspect mobile/desktop views; do not commit, push or deploy without a new request.

### Checklist
- [x] Inspect existing icons, available dependency and repository state; propose the visual direction.
- [x] Implement the common icon language and scoped screen replacements.
- [x] Verify accessibility, navigation/actions, recording state, popover bounds, responsive rendering, typecheck/tests/build.
- [x] Inspect screenshots, request the local preview and summarize the reversible trial.

### Working notes
- Existing lucide-react 0.395 is installed; use exported Home and LineChart (not newer House/ChartLine aliases).
- This trial changes presentation only. Existing stored achievement icon strings are translated when rendered, not rewritten.

### Results
- Added a shared Lucide SVG component and replaced emoji-based UI decoration across dashboard navigation, Home/map/team/rankings, notifications/help, secondary features and admin chrome. Consistent 2px strokes and currentColor retain neon active/recording accents. Improved mobile navigation label readability; avatars, message text, uniform artwork, map data and all scoring/API behavior remain unchanged.
- Existing achievement icon metadata is translated only at rendering time, with safe own-property lookup and a neutral fallback. No shared schema, DB data or dependency change.
- Typecheck, workspace build and whitespace checks passed; all 498 Vitest tests passed, including 125 new icon SSR/accessibility/metadata regression cases. Existing mixed-import and bundle-size warnings remain.
- Isolated browser tests passed SVG rendering, accessible controls, notification text preservation, navigation, help bounds/Escape, milestone icons and red recording indicators at widths 320/390/768/1365, with no page errors. The existing actual-router/in-memory SQLite uniform suite also passed save/reload, conflicts, team permissions, member galleries and offline/reconnection behavior.
- Inspected before/after mobile navigation and mobile/desktop/admin screenshots. Native browser automation could not start due to its helper process error; verification used an isolated headless browser with synthetic data, not a physical phone or existing user records. Local frontend/API restarted; preview requested at http://127.0.0.1:5173/dashboard (Codex returned queued).
- Local trial only: no commit, push, production deployment or remote DB mutation.

## Deliver approved icon update

### Acceptance criteria
- Commit only the reviewed icon presentation changes, regression tests and task notes, using the preceding commit's author identity.
- Push main without rewriting history; the existing GitHub Actions Cloudflare workflow is triggered by that push.

### Checklist
- [x] Confirm the user's approval, scoped diff, author identity and existing deployment trigger.
- [x] Recheck tests and remote branch state, stage and review the exact delivery.
- [x] Prepare the approved normal commit/push and post-push remote/working-tree verification; report execution results in chat.

### Results
- Rechecked typecheck and all 498 tests successfully. main and origin/main matched before delivery; the staged whitespace check passed and the exact scope is 27 frontend/test/task-note files, with no generated screenshots, dependencies, backend changes or migrations.
- The earlier local-trial result describes the state before this explicit approval. The resulting commit SHA, push and remote verification are reported in chat after execution; no separate manual production deployment is requested.

## Battle-only retained territory holding points

### Acceptance criteria
- New battles score distance + signed final net territory gain + accumulated holding of positive net gain above battle-start area. Previously earned holding survives loss; loss stops future accrual and reacquisition resumes it without crediting the lost interval.
- Server-time area changes and the accepted battle window are authoritative. Old territory has no initial holding credit; no area cap, offline run upload or retrospective team reassignment is introduced.
- Normalize holding area-time by the battle's full duration; default 1,000 sqm held for the full period = 1 point. Admin-adjustable rate is snapshotted at creation alongside existing rates.
- Preserve existing battles under version 1; apply version 2 to new invitations only. Personal/team lifetime distances, territories, titles, membership, history visibility/cancellation and existing online validation remain intact.
- Persist an additive, battle-scoped area-change ledger automatically for every real team territory change, including attacks, merges and deletions. Read-only score calculation must freeze at battle end and never duplicate earned time across refreshes.
- Verify shared math/schema, real SQLite migrations/triggers/API, responsive UI and full tests/typecheck/build; apply migration locally, commit/push using prior author. Existing main CI performs production migrations/deployment.

### Checklist
- [x] Inspect scoring paths and define/export shared contracts and pure holding calculation.
- [x] Implement additive migration, authoritative event accounting and battle API integration.
- [x] Add battle breakdown/help/refresh and administrator coefficient controls.
- [x] Verify boundary/loss/recapture/concurrency/legacy/privacy cases and responsive UI.
- [x] Record verification, prepare the scoped commit/push and post-push checks; report delivery execution results in chat.

### Working notes
- Initial main/origin/main is 34ac1b90; workspace clean. This is battle-only; no new map item mechanic or general score changes.
- A holding score is earned by server-side territory ownership, not by leaving the app open. Offline recordings still cannot add distance or territory.
- At simultaneous merge events, sum area changes at the same server second before integrating; temporary row reorganization must not create holding credit.
- Area-loss audit found pre-existing partial capture writes and completed-session replay. Scope-relevant hardening: defer all opponent/own writes until validation succeeds and use a unique per-session claim in the same transaction. Notifications follow successful commit. Broader geometry hole/fragment representation and old roster/territory attribution issues remain separate follow-up work.

### Results
- Implemented shared v2 score contracts and positive-net-area holding integration, additive migration 0031 with ownership-change triggers, rule/rate snapshots, separate distance/territory/holding API fields, compact help, 30-second visible-only refresh for pending/scheduled/active battles and admin rate controls. Existing invitations/history stay v1 with zero holding points; no retrospective scoring or changes to normal running statistics/titles.
- Local D1 migration 0031 applied successfully. Team captures now atomically finalize a unique run-session claim with both sides' territory mutations; rejected captures and concurrent duplicate requests cannot leave a defender carved or duplicate ledger entries. Existing geometry representation and roster attribution are not redesigned in this task.
- Final full verification passed: all 664 tests (including 61 actual-migration/SQLite/route cases), typecheck, workspace build and whitespace checks. Real-route tests cover admin coefficient permissions/validation/persistence, frozen invitations, loss/recapture, privacy, legacy compatibility and atomic concurrent claim rollback. Existing mixed-import and bundle-size warnings remain.
- Isolated headless browser checks passed the three-part score display, legacy-rule label, help bounds/Escape, 30-second refresh, long team names/huge totals and admin save payload at 320/390/768/1365 widths, with no page errors. Inspected mobile and desktop screenshots. The computer-use browser helper failed to start; browser QA used synthetic fixtures and did not modify existing user data. Real outdoor GPS running and a physical phone are not tested.
- Local frontend responds 200 and API health reports online. The dashboard preview was requested in Codex (queued); use its Team tab to see battle cards. main and origin/main matched before delivery. The exact resulting commit SHA, push and post-push verification are reported in chat after execution; production migration/deployment uses the existing main GitHub Actions workflow, without a separate manual deployment.
## Smartphone administrator UI (2026-10-16)

### Acceptance criteria
- All 11 management sections remain reachable at 320/390/768/1280px without document-level horizontal overflow. Mobile navigation identifies the current section; desktop navigation remains visible.
- Uniform component assets and completed templates are clearly separated without discarding unsaved edits. Image import, drawing and drawing-source import remain available with unchanged validation/versioning/storage.
- Forms use readable 16px mobile inputs and touch-sized controls. Wide audit tables scroll inside labelled regions; filters and modal close/actions stay reachable.
- No API, schema, database, scoring, authentication or production data changes. Preserve preceding uncommitted local-start/QA changes. No commit/push/deployment requested this turn.

### Checklist
- [x] Read repository rules, inspect current components and reproduce the cramped 390px administrator layout.
- [x] Implement responsive shell/navigation, contained tables/forms/dialogs and clearer uniform editing workflow.
- [x] Add regression coverage and run tests, typecheck and build.
- [x] Verify actual local admin at mobile/tablet/desktop widths, capture screenshots and report remaining limitations.

### Working notes
- Presentation-only: shared Zod contracts and Hono RPC handlers remain unchanged.
- Baseline: long horizontal menu, browser-default material buttons, fixed-width summary grids and oversized table/filter rows. Local admin authentication exists; no production mutation needed for QA.
### Results
- Added a compact mobile section selector and desktop sidebar, a two-column mobile summary, labelled/keyboard-scrollable table regions with filters outside the scroll area, 16px mobile fields, 44px action controls and viewport-bounded scrolling dialogs with visible close controls.
- Separated component materials from completed templates while keeping both editors mounted; verified a synthetic unsaved material name survives switching views. Grouped all three existing image/drawing/source import methods, styled the material editor and added direct scroll/focus to opened editors. Storage, validation, publication, legacy rendering and API contracts are unchanged.
- All 824 tests in 25 files passed (13 new navigation/table/workspace checks); root typecheck and frontend production build passed. Existing mixed-import/large-bundle warnings remain.
- Actual authenticated local-admin browser QA passed 44 section/width combinations (320/390/768/1280px), with no document horizontal overflow or mobile fields below 16px. Verified the user table can scroll to fully visible rightmost actions, help bounds at 320px, material draft preservation, completed-template editing, drawing-editor opening and notification/user-edit dialog closure at 320x420. No real notification, deletion, publication or account edits were submitted.
- Physical iOS/Android keyboard behavior is not device-tested. Existing admin map background tiles display an API-key-required watermark; this separate, pre-existing provider issue was not altered or mistaken for a responsive-layout failure. Some local audit/API lists are empty; populated production data was not changed for QA.
- No commit, push or deployment performed. Earlier uncommitted local-start/QA changes remain intact; local dev servers stay available for review.
## Deliver administrator UI and repair basemap (2026-10-20)

### Acceptance criteria
- Replace the administrator-only unauthenticated CARTO tiles causing the API-key watermark, using the already-installed Leaflet/MapLibre/OpenFreeMap stack. Preserve territory overlays, filtering, popups and pan/zoom; do not modify running or battle calculations.
- Handle load failure/retry and component disposal safely, including switching tabs and responsive resizing. Preserve attribution and avoid new credentials or paid services.
- Reverify the pending responsive-admin and local-start/QA changes, then commit using the preceding author, push main without history rewriting and verify the existing Cloudflare deployment and production bundles.

### Checklist
- [x] Inspect repository rules, pending files, existing user-map integration and deployment workflow; verify provider documentation.
- [x] Repair and test the administrator basemap.
- [x] Run regression tests, typecheck/build and local visual checks.
- [x] Review/stage the approved changes and prepare normal commits/push; verify deployment and production after execution and report those results in chat.

### Working notes
- CARTO's current official documentation confirms the API-key watermark requirement. OpenFreeMap's official guide supports the Leaflet adapter already in this repository and requires no API key.
- Presentation/provider repair only: no shared schema, DB migration, identity or scoring changes required. No Cloudflare R2 activation, billing or credential expansion is needed.

### Verification before delivery
- Reproduced the API-key watermark on the existing authenticated production administrator map. Replaced administrator-only CARTO raster tiles with the existing Leaflet/MapLibre/OpenFreeMap Positron stack, simplifying building/POI clutter without changing the running map or territory overlay/filter/popup logic.
- Bundled Leaflet replaces the unowned CDN script/global. Background loading is abortable, has a 15-second failure notice and manual retry, and disposes its own listeners/layer on tab removal. A ResizeObserver keeps the canvas sized to the responsive container; attribution remains visible.
- All 837 tests in 26 files, including 13 new basemap success/failure/timeout/disposal/retry cases, passed. Root typecheck and production-equivalent Vite build passed; existing mixed-import/large-bundle warnings remain. Added tracked-line credential-pattern scan and whitespace checks passed.
- Actual local admin shows the Tokyo basemap at desktop and 390px width, with no watermark or document overflow, and survives zoom and switching tabs. Local D1/KV remain separate from production and no pending local migrations were needed. Deployment/production post-push results will be reported after execution.
## Original Studio uniform collection (2026-10-20)

### Acceptance criteria
- Add six visually distinct version-2 uniform templates: velocity, wave, sunset, contour, pinstripe and pixel motifs, with original emblems and editable colors/front-back/lettering.
- Preserve existing version-1 artwork, the original six templates, saved uniforms, uploaded assets and all run/battle data. No branded logos, image-generation dependency, external images or new storage costs.
- Additive shared-schema choices first, then additive catalog migration; use the actual template picker/admin preview rather than a separate replacement editor.
- Verify schemas, immutable old SVG output, new front/back rendering, actual SQLite seed preservation/idempotency, API listing/saving and local mobile/desktop visuals. No new commit/push/deployment requested this turn.

### Checklist
- [x] Inspect current studio schema, SVG renderer, catalog and repository rules; choose six original styles.
- [x] Implement additive shared definitions, original SVG artwork and catalog entries.
- [x] Add regression tests, run typecheck/build/tests and apply the local-only migration.
- [x] Visually verify the real local catalog/editor and present the designs for review.

### Results
- Added VECTOR EDGE, TIDAL FLOW, DUSK RUN, TERRAIN CLUB, MONO PACE and PIXEL RUSH as published v2 completed-template records in additive migration 0036. New six basic patterns/four emblems are editable bounded SVG, requiring no uploads, external assets or storage service changes.
- Migration 0036 applied to local D1 only; the real authenticated local administrator catalog lists 12 records (original six plus new six). No real saved user/team designs were edited. Browser test edits were restored, with the save button disabled again.
- All 871 tests in 28 files passed. New checks cover shared schema/metadata, front/back SVG IDs and safe output, SHA-256 equality with pre-change artwork for all three old model front/back fixtures, actual SQLite preservation/replay, catalog search and personal/team save/authorization APIs. Root and frontend typechecks passed; final Vite build passed with pre-existing bundle-size/mixed-import warnings.
- Actual 1280px catalog/editor and 390px administrator editor checked through computer-use. Back-only pattern changes, lettering, accent color and new emblems update the preview correctly. Found and fixed narrow vertical labels caused by inherited administrator flex rules; large choice sets now use a scoped grid (146×44px buttons at 390px) with no horizontal overflow.
- Added read-only local `/qa/uniform-collection.html` comparison using the actual collection/preview components, with sample back lettering clearly identified. It is not a production entry point. No production migration, commit, push or deployment performed this turn.

## Release Studio collection under standing Git authorization (2026-10-20)

- User authorizes future commits/pushes of requested project changes without asking again. This does not authorize unrelated changes, history rewriting, billing, destructive operations or broader access permissions.
- Scope: the preceding six-uniform collection only, including its tests, additive seed, documentation and read-only QA preview. Keep the preceding commit's author information.
- Verification: all 871 tests and root typecheck passed again; production-equivalent Vite build passed. The expected staged files are the collection implementation/tests/docs only, with no new credentials.
- Delivery steps: create a normal commit and push main without force; verify local/remote SHA. Check the existing automatic Cloudflare deployment and deployed bundle/catalog; report their actual post-commit status in chat without creating a bookkeeping-only redeployment.
## Per-part colors for uploaded uniform artwork (2026-10-20)

### Acceptance / invariants
- Administrators can prepare named color regions for uploaded PNG/JPEG/SVG patterns/emblems, using local color clustering plus connected fill, brush/erase and undo. Same-colored disconnected areas can be assigned different parts. Automatic regions are suggestions, not semantic AI recognition; no external image transfer/new paid service.
- Users independently recolor named parts of front/back patterns and emblems, reset to the original image, and save personal/team designs under existing permissions. Original alpha and unassigned pixels remain unchanged. Existing assets/designs without regions render unchanged.
- Store bounded 512px indexed region maps with the existing immutable source sidecar, privately retain drawing originals, expose only region maps for published versions, and reuse current KV reservations/limits. No DB schema or blanket rewrite needed.
- Model JSON describes garment geometry, not printed artwork; retain required model functionality and explain its purpose, without silently removing import/export.

### Checklist
- [x] Inspect schemas/storage/editor/renderer and choose a backward-compatible design.
- [x] Implement shared schemas/region algorithms and protected source/API persistence.
- [x] Implement administrator region editing and user palettes, preview/export and reset handling.
- [x] Test validation, same-color separation, alpha/immutable-version preservation, API permission/propagation and storage quotas; typecheck/build; actual mobile/desktop visual checks.
- [x] Review release scope and prepare a normal commit/push under standing authorization. Report the actual automatic deployment result after push, without a bookkeeping-only redeployment. No real user's saved kit or production artwork is overwritten for QA.

### Results / release checkpoint (2026-10-21)
- All 896 tests in 29 files passed; root and frontend TypeScript checks and the production-API Vite build passed. The build retains existing chunk-size/mixed-import warnings. Isolated real workerd with on-disk D1/KV passed 58 persistence/privacy/quota checks, including restart; the R2-compatible adapter also passed 58 checks earlier. External requests were disabled in both storage fixtures.
- Actual authenticated local administrator import showed named auto-regions for PNG and SVG. Saved one clearly named local-only draft `QA_部位カラー_20261021` (SVG compass, 6 regions) and verified names/map after a page reload, not just from client cache. Other user/team designs and production artwork were not changed. An expired admin session was handled with ordinary human re-login, never a forged proof.
- Actual administrator checked at 390px and 1280px: no horizontal overflow, 16px text inputs, 44px region tool buttons and an entirely in-bounds help popover. The separate in-memory QA page verified splitting initially identical blue stripes, independent front/back and emblem colors, reset and successful synthetic user saves; those fixture writes are not real user data.
- Images/maps are additive immutable revisions; old v1/v2 artwork tests remain passing. Private drawing originals are unwrapped only for administrators, never included in published map responses. Region summaries remain separate from pixel data; quota accounting remains 3 objects even with both drawing and map. No migration, new package, cloud provisioning, billing or image-AI service was introduced.
- Added the workflow/precision limits to `docs/uniform-studio.md` and a model-definition help button: model JSON is garment geometry and remains available as an optional advanced import/export, unrelated to artwork part colors.

## Production artwork save failure (2026-10-21)

### Acceptance / plan
- Identify the actual production failure before changing storage logic; preserve artwork, saved kits, quota accounting and password-issued administrator authorization.
- [x] Reproduce the production error and inspect the corresponding authentication/storage path.
- [x] Make the smallest safe repair, with actionable session recovery and retained unsaved artwork if the failure is authentication-related.
- [x] Add regression coverage; run tests, root/frontend types and build; verify the real authenticated save flow using a clearly named test-only draft, never overwrite existing artwork.
- [x] Review release scope and prepare a normal commit/push under standing authorization; report the actual production deployment result after push without a bookkeeping-only redeployment.

### Working notes
- Initial production material-library request displays the missing/invalid-administrator-proof error. General admin dashboard authentication is separate from the 12-hour password-issued material proof; another login rotates earlier proofs too. A 403 alone does not distinguish expiry from rotation.
- User performed ordinary production re-login after automatic credential entry was blocked by safety review; no workaround, token extraction or impersonation was used. After re-login, production listed the KV provider with ample capacity and accepted a full-size PNG with six color regions as private draft `QA_本番保存確認_20261021` v1. Existing artwork and saved user/team kits were not changed.
- Frontend-only repair adds an explicit recovery card at the failure location, a separate-tab login link, read-only recheck on button/storage/focus and a disabled save while proof is known invalid. The mounted form, image and region data are not reset. No new API, database migration, permissions or billing change.
- In-memory UI QA reproduced save-time 403, confirmed the same PNG/part names and metadata remained, then rechecked and saved v2 after simulated recovery. At 390px, the recovery card fit the viewport and both actions had 44px minimum height. These synthetic responses are not production authentication.

### Results / release checkpoint
- All 900 tests in 30 files passed; root/frontend typechecks and the production-API build passed. Existing bundle-size and mixed-import warnings remain unchanged.
- Regression covers an expired image save causing no KV/R2 writes or storage reservation, followed by successful persistence of the identical region-bearing payload after an isolated fresh proof. Component tests cover the separate-tab link, preserved-draft guidance, pending state and cleanup of cross-tab/focus rechecks.
- Production accepted and, after an actual page reload, returned private draft `QA_本番保存確認_20261021` v1 including its PNG and six-region map. The test draft is deliberately not published or deleted. No existing artwork, user/team kits, runtime auth policy, quotas, database schema or cloud settings changed.

## Region label layout repair and emblem usability review (2026-10-21)

### Acceptance / plan
- Repair the region-overlay checkbox text collapsing into a narrow vertical column in the actual administrator layout, at desktop and phone widths. Keep the label accessible and toggle functional, without altering artwork or saved designs.
- Actually change emblem colors in the user editor without saving real user/team uniforms, inspect the preview at phone/desktop sizes, and report usability findings and suggested improvements. This review does not authorize implementing a new zoom/editor workflow yet.
- [x] Reproduce the checkbox geometry in the real parent styles and inspect actual user color-preview behavior.
- [x] Apply the smallest scoped label/input repair and regression coverage.
- [x] Verify toggle operation, label wrapping, mobile/desktop geometry, tests/types/build; review and prepare a normal commit/push under standing authorization. Report the actual deployment result after push without a bookkeeping-only redeployment.
- No schema/API/data migration is expected for this layout-only repair; do not publish production draft emblems just to make them selectable for QA.

### Findings / checkpoints
- Actual local administrator: checkbox width 411.2px, label height 480px before repair. A scoped grid plus explicit wrapping span and fixed 18px checkbox reduced the row to 44px. At 390px and 1280px, the checkbox remained 18px with respectively 279.6px and 538.4px available for text, no document overflow; direct checkbox and label-text clicks both work. Overlay restored to checked; no material save performed.
- Actual production user editor, not a fixture: changed three color regions at 1280px and two at 390px, waited for the rendered PNG/SVG preview, and exercised original-color reset. The selected public emblem/kit were already present when this review started; no material was published for testing. Confirmed saved palette restoration and disabled dirty/reset buttons at the end, without saving either personal or team kits.
- Usability evidence: full-kit emblem rendered about 22.2x21.7px on desktop and 23.5x23.0px at 390px. At the mobile palette, the preview panel was entirely above the viewport (bottom about -481px), requiring scroll-back to inspect changes. Generic numbered part names and only a whole-material original-color reset also make fine tuning less clear.
- Recommendation only (not implemented): a live 240–300px emblem-only preview near the palette, retaining a small full-kit placement preview; highlight the selected region and use meaningful administrator-defined part names; consider per-region reset/undo. Avoid changing actual shirt emblem scale just to improve editing visibility.
- All 902 tests in 31 files passed, including the two new checkbox structure/CSS guards; root/frontend typechecks and the production-API build passed. Existing bundle-size/mixed-import warnings remain. Scope is only the label markup/scoped CSS, regression tests and task/lesson notes; the user emblem editor, actual logo scale, APIs, persisted colors and cloud settings are unchanged.

## Age bands, friends and private profile territory maps (2026-10-22)

### Acceptance / decisions
- Collect age (not date of birth) on new signup and in profile settings, exposing only age bands on the normal individual map. Keep all/mine views and add friends-only; never change team/battle ownership or scores with these display filters.
- Add owner current/history profile maps, accessible to accepted mutual friends only when the owner chooses friends; private is the safe default. This preference does not hide territories from the normal everyone map, and the UI must explain this limitation.
- Backfill only currently available personal territory; retain future successful personal capture snapshots atomically. Do not invent previously lost historical geometry or include raw running tracks.
- Server remains authoritative for territory/capture/scoring. A bounded short-lived public-map device cache is only a display optimization; private profile maps must not persist to device cache.
- Replace unsigned UID/JWT authentication with password-issued opaque sessions for protected APIs before offering private history. Preserve existing accounts with incremental password-hash migration and require a normal re-login. No production bypass or automatic credential entry.
- Use additive D1 migration, existing map provider/dependencies and no paid infrastructure. Standing commit/push authority applies only to this task.

### Checklist
- [x] Shared schemas, additive migration and authenticated privacy/capture APIs.
- [x] Age/privacy forms, map filters/cache and accessible profile maps from home/friends.
- [x] Migration, auth/privacy boundaries, capture preservation, UI/cache regressions, all tests/types/build and mobile/desktop synthetic UI.
- [ ] In progress: review diff, document limits, commit/push and verify existing production deployment.

### Results / release checkpoint
- All 927 tests in 33 files passed, including real SQLite/migrations and real password-issued sessions for the new privacy tests. Checked anonymous/forged/expired/revoked credentials, private/mutual/pending/teammate access, unfriend and pagination, public age-band filtering/ETag invalidation, atomic capture/history rollback/replay, legacy preservation and password-change races. Existing battle regressions still pass.
- Root/frontend typechecks and production-API Vite build passed; existing large-bundle/mixed-import warnings remain. External-network-disabled real workerd with persistent D1/KV passed 59 image-storage checks, including login/password upgrade, writes and restart. No new runtime service/package/credentials.
- Actual components in the clearly labelled memory-only QA page verified 390px and desktop: profile current/history, private denial with zero drawn polygons, age/publication input and synthetic save, public/friends/10s filtering changed 3→2→1 polygon paths. The 390px map dialog remained in bounds with 44px buttons and no document overflow. Found and fixed old map HUD crossing the profile modal using a high-z-index portal and focus containment.
- Local migration 0037 applied by the existing development launcher. Normal real-account login remains a human step; requested asynchronously, never bypassed or automated with credentials from earlier chat. No real user age, privacy preference, friendships or run/territory data changed for UI QA.
- Owner history is private by default and includes current personal backfill plus future personal captures only. Main world map still shows everyone. Public-only device cache is bounded to ~2MB/5 minutes and requires live server validation; it is not client-authoritative/offline storage. Production release result is to be reported after push, without a bookkeeping-only commit/deployment.

### Production cache follow-up
- Commit 4dce0fc deployed successfully (workflow 39716284514), including migration 0037 and both services. Production frontend bundle matched the locally built `index-VDcgwqYU.js`; health/world-map returned 200, unauthenticated profile access returned 401, and no exact ages were in the public territory response.
- Actual production response ETag was `W/"territories-1-all"`; echoing it returned 200 because the Worker compared only the strong form. The follow-up normalizes weak tags for GET and covers weak/list forms in the real SQL integration test. Verify a real production 304 after the follow-up deploy. No additional data/storage/auth policy changes.

## Standalone running trends and simpler menus (2026-10-22)

### Acceptance / decisions
- Add a standalone running-trends menu, never an ownership-map mode. Show weekday × 2-hour run-start tendencies for the previous 4/8 complete weeks of days in Japan time; explain this is app usage, not geographic/general/real-time crowd density.
- Personal completed-run statistics can use existing records. Community trends use only explicit opt-in users' completed runs started after consent, are delayed until the following day, expose only broad levels, and suppress cells with fewer than 5 distinct participants. No individual identities, tracks, locations, age/health filters or precise community counts. Opt-out excludes contributions immediately.
- Remove coach/future-prediction navigation, content entry points and administrator menu toggles; retain their existing data/backend compatibility. Preserve health/vital profile entry without those menus. No scoring, ownership or tracking changes.
- Default statistics consent is off. No real user health/preferences/consent or production runs will be altered for QA. Reuse existing services, dependency/runtime and standing scoped Git push/deploy authority.

### Checklist
- [x] Shared contracts and additive storage/API with privacy/aggregation tests.
- [x] Standalone responsive trends UI, consistent navigation/admin visibility and vital profile form.
- [x] Verify boundaries, consent suppression, navigation, profile round-trip, full tests/types/build and mobile/desktop UI.
- [ ] In progress: review, document, commit/push and check automatic production release.

### Verification / release checkpoint
- All 957 tests passed, including 30 new shared/UI/real-SQL tests. Covered JST cutoffs, 4/8-week windows, completed/positive runs, own-vs-other records, distinct participants and 5/10/20 suppression bands, consent lifecycle/no retroactivity, password-issued sessions, private vitals round-trip and unrelated-field preservation, and administrator visibility permissions.
- Root/frontend typechecks and production-API Vite build passed. Existing mixed-import/large-chunk warnings remain; no dependency, GPS collection, scoring or paid infrastructure changes.
- Actual authenticated local D1 returned the new trends screen and personal/community switches; default sharing remained off. Actual profile body-entry navigation and existing values were available without editing them. Local migration 0038 applied successfully.
- Memory-only QA with the real components passed 390px/1280px: 84 cells fit without document overflow, private body decimals saved with 16px inputs, consent save and period/error recovery worked, and the help panel stayed within the 390px viewport. Enlarged only the new help button tap area. No real user's consent, health, privacy, run, territory or battle records were changed for QA.
- Temporary browser viewport override was reset and extra QA tabs closed. See docs/running-trends.md for exact semantics/limits. Production rollout follows the existing main-branch workflow; report its actual outcome in the handoff rather than creating a bookkeeping-only deployment.

## Measured steps and consented place passage trends (2026-10-23)

### Acceptance / decisions
- Implement actual Android OS step-counter readings, not distance/height estimates. Keep measured and GPS-consistent game-eligible steps separate. Unsupported browsers continue existing distance/territory running and explicitly show unmeasured steps. No new step rewards or changes to existing battle coefficients without a rule decision.
- Existing Android files are non-buildable prototypes (no Gradle/project entry point). Add an isolated buildable runner module hosting the trusted production web origin, an origin/main-frame restricted message bridge and an online foreground tracking service. No store publication, new accounts/billing, automatic permissions or authentication. No local Android SDK/device is present: verify native build via CI, and explicitly distinguish compilation from physical-device verification. iOS native implementation remains separate.
- Server checks authenticated session ownership, fresh server-received telemetry, monotonic sequence/time/counter, bounded cadence/speed/stride, GPS accuracy, mocked fixes, stale gaps, replay/races and resets. Bad/uncertain segments never add eligible steps; GPS loss is not proof of cheating. Never claim tamper-proof client hardware attestation.
- Store no lasting raw GPS track for the new feature: only last live fix for validation, clear on completion/abandon/expiry, and consented coarse registered-place/time buckets. Do not infer places from territory polygons or backfill old runs. Default location-statistics consent OFF and separate from global anonymous statistics. Opt-out excludes/removes one's passage buckets; re-enabling begins anew.
- Place trends are authenticated historical app-participant passage tendencies, not actual public crowd occupancy or live location. Register coarse public areas via administrator UI; seed a clearly labelled Imperial Palace surroundings area after verifying public coordinates. Deduplicate users per place/time bucket, require at least 5 distinct people and 3 dates per displayed weekday/time cell, use complete prior days over 4/8 weeks, never exact counts/names/routes. No arbitrary user-selected spatial query.
- Shared Zod contracts first, additive migrations, typed Hono client, RHF+Zod forms, no unrelated API/auth/scoring rewrites. Preserve existing changes; standing scoped commit/push authority applies.

### Checklist
- [x] Shared contracts, telemetry validation and additive DB/API with real SQL privacy/replay tests.
- [x] Android runner/permissions/foreground service/secure bridge and Web integration, explicit unsupported UI, own measured/eligible totals.
- [x] Place catalogue/admin entry, separate consent and responsive historical-place UI.
- [x] Root/frontend types, production-API build, 1007 tests in 40 files and labelled memory-only 390px/1280px UI. Local migration 0039 applied. No real user runs/health/consent mutations.
- [x] Document limitations and physical-device test procedure in docs/measured-steps-and-place-trends.md and Android README.
- [x] Reviewed/committed/pushed initial implementation (3374741). Cloudflare workflow 39883218215 completed successfully, including migration 0039 and both services. Android workflow 39883218338 compiled/tested successfully and uploaded the debug APK. Compilation is not physical-device verification; no Android SDK/device is available locally.

### Verification / release checkpoint
- 50 new shared/frontend/real-SQL tests cover actual-vs-eligible separation, defaults, start-time consent epochs, withdrawal (including browser raw-fix removal), GPS/mock/counter/clock/gap and stale-fix recovery checks, replay/concurrent writes, completion races, atomic rollback, stale-run retention, expired passage deletion, ownership/admin permissions, 5-person/3-day suppression and no exact community identity/count leakage. Existing battle, map, uniform and auth tests remain passing.
- Root/frontend typechecks and production-API Vite build passed. Existing mixed-import/large-chunk warnings remain. Android CI performs actual Java/SDK compilation plus StepAccumulator tests; no store publication, paid service, new real account or automatic device permission.
- Memory-only real-component QA verified location consent save, period/search/no-results, error recovery, admin synthetic save, 84 chart cells, 16px text inputs, help within the 390px viewport and no horizontal document overflow at 390px/1280px. Screenshot values are explicitly fictitious, not sensor measurements. Finishing/polling and restored-stopped-service guards added for native lifecycle safety.
- Server retains only a latest live validation fix (cleared on completion/abandon; scheduled cleanup has up to roughly 7 minutes delay after crash) plus consented coarse passage buckets for up to 56 days plus cleanup interval. No retrospective location inference from old runs/territories. Android route/token stay in service memory; existing browser route cache is unchanged.
- Native readings are plausibility-checked, not cryptographically attested. Browsers/PWA do not gain an invented step count. iOS remains unimplemented. Real walking/shaking/background/offline/permission/battery checks remain explicitly required before treating the Android host as device-validated.
- Final review added a tested stale/future previous-fix recovery guard; its scoped follow-up push/release is checked in the handoff, without an extra bookkeeping-only deployment. Temporary viewport override reset. Android artifact: https://github.com/taiki0814/PhysiProof/actions/runs/39883218338/artifacts/12471467145 (expires 2026-10-30).

## Expiring battle territory, GPS-tolerant courses and cosmetic rewards (2026-10-23)

### Acceptance / decisions
- New isolated battle invitations accept a numeric text input in hours (decimals allowed, blank = unlimited; safety bounds 1 minute–365 days). Snapshot rules when invited; old/ongoing battles and the normal/personal world maps remain unchanged. Shared-world battles remain unlimited for this first release, clearly explained in UI/API validation.
- Replay isolated capture footprints with per-part expiry: a fresh capture subtracts overlapping fragments from every team, refreshes only its covered portion, and never resurrects an older owner's expired/stolen area. Integrate holding/buffs exactly until expiry; keep already-earned holding, distance and first-spot bonuses. Clamp/freeze at battle end; no read-time mutation/cron dependency.
- Courses are explicitly saved by the owner from a completed online loop and selected before running. Stable immutable course geometry, tolerant nearest-segment/progress matching, direction/closure/distance checks and server-accepted telemetry prevent ordinary GPS variation splitting courses or crossing/partial/replay counting as laps. No retrospective lap backfill or client-supplied lap totals.
- Course geometry/loop counts inherit private/mutual-friend profile-map permission; no general public map markers or location-statistics opt-in coupling. Browser course tracking is explicit, online-only and must not invent steps; native service uses existing telemetry. No persistent full live track collection; retain only course progress and explicit saved-course geometry.
- Cosmetic-only milestone rewards (titles, avatar frame, uniform) are server-unlocked once; no performance/points boost. Equip/revert with normal ownership/revision guards, preserve existing uniform editing. Require minimum course length plus multiple distinct running dates for rare rewards; no streak loss or pressure to run every day.
- Standing scoped commit/push/deploy authority applies. No fake real-user consent, runs, teams, invitations, territory or equipment writes for QA. Physical GPS/device validation remains distinct from synthetic tests.

### Checklist
- [x] Shared schema/rules and additive migration; deterministic expiry/course matching tests.
- [x] Transactional backend expiry capture, online course progress/completion/rewards and privacy/auth APIs.
- [x] Numeric invitation UI, course save/select/profile map and cosmetic inventory/equipment UI.
- [x] Real SQLite race/privacy/replay/rollback and existing-scoring regressions; baseline 1035 tests passed before external imports. 390px/desktop synthetic UI: decimal 2.75h invitation, invalid 0, shared unlimited, different-course save, title/frame equip, locked uniform, two map loop markers and private denial. Local migration0040 applied. No real account or run/equipment changes.
- [x] Limits/device checks documented in docs/expiring-battles-and-courses.md. Review/release proceeds together with the separate external-reference feature; actual commit/push/deploy outcomes belong in the final handoff.

## Display-only external running distance (2026-10-27)

### Acceptance / working notes
- Keep external health imports in separate owner-only tables/APIs. Never insert running sessions, movement, territories, laps, missions, team contributions, rankings or title mileage from imported records.
- First native provider: Android 14+ framework Health Connect, read exercise and distance only, explicit foreground permission/sync, no GPS route/heart/step reads, no health writes/background permission. iOS/older Android/browser cannot initiate native reads; the web can view previously synced records.
- Display app lifetime distance in blue and external last-30-day running distance in purple with text badges. Do not combine the totals. Read only completed running sessions and same-source distance; exclude manual/unknown-source distance and avoid double counting overlapping imported workouts. Do not infer running from daily walking totals.
- Explicit default-off server-storage consent is separate from location/community statistics. Revision/nonce guards prevent stale sync after withdrawal. Disconnect removes imported records; no real health data/permissions/account changes for QA. The most recently explicitly synced device supplies the bounded 30-day snapshot, including corrections/deletions on next sync.
- Preserve the preceding uncommitted course/expiry work, test and release in separately reviewable commits under standing authorization. No paid service, billing, store publication or new dependency is required.

### Checklist
- [x] Shared health import contracts, additive migration and owner-only transactional APIs.
- [x] Android read/permission bridge, bounded session-distance import and native unit tests added. Compile must be verified in Android CI, not inferred from TypeScript tests; no local Android SDK available.
- [x] Responsive personal display, consent/sync/revoke controls, source labels and unsupported states. 390px/1280px memory-only UI checked: 42.50km app vs15.20km external, 1 duplicate excluded, no horizontal overflow, 18px checkbox, >=44px buttons, help within viewport; sync, consent required, denied permission, Web read-only, two-step cancel/delete and retry recovery succeeded. Screenshot external-running-mobile-qa.png is fictitious, not wearable data.
- [x] Final real-SQL privacy/replay/withdrawal/no-game-impact and race cases: all1052 tests/48 files passed, root/frontend typechecks and final production-API build passed (index-CZnXSrja.js). Local0041 applied; no real health/consent/permission changes. Known mixed-import/large-bundle warnings unchanged.
- Course/expiry work committed separately as758853b; external-reference code is the second commit. Native compilation and automatic production rollout are verified after push and reported in the handoff rather than causing a bookkeeping-only deployment.
- [x] Documented limits/device checks and separately committed/pushed course758853b and health5aaaa0f. Cloudflare workflow40438149013 and native build/unit-test/APK workflow40438149035 both succeeded, including production migrations0040/0041 and both services. No real health mutations. Compilation does not prove physical-device sync.
- Final functional follow-up adds an indexed retention sweep (0042), checked with actual SQLite EXPLAIN QUERY PLAN to avoid scanning all health rows every five minutes. Final production read-only verification and release result are recorded in the handoff, without a bookkeeping-only redeployment.
# GPX route imports and consented community map (2026-12-03)

Acceptance: import owner-provided GPX on Web/Android without paid services; preview before explicit location-storage consent; default private, individually opt-in public routes with server-enforced 500m endpoint masking. Public feed omits identity/exact time, is viewport-bounded and capped, never used for scoring or location statistics. Preserve CSV/Health Connect and all existing territory/battle behavior. Withdrawal/deletion must stop future serving and stale imports must fail.

- [x] Shared contracts, GPX validation/geometry, additive migration and authenticated atomic API.
- [x] Responsive import/share/delete controls and separate toggleable map overlay, app colors and explanatory UI.
- [x] Verify parser/masking, real SQL authorization/races/no-game-impact, types/build, mobile UI and workerd persistence.
- [x] Document limitations, final review, commit/push and verify automatic deployment.

Results: 1363 tests/69 files passed; real workerd/D1/KV136 checks passed with isolated synthetic data. Browser actual DOMParser13/13 checks plus real component file chooser/preview/checkbox/save/share/unshare/delete/layer clear/retry;320/390/1280px checked. No real location records/settings changed. New native code, paid service and API account not required. Final root/backend types and production-API build passed. Shortened-timeout browser QA verified expiry after initial display and again after reload (paths1→0 twice). Native phone/actual Runkeeper export remain unverified.

Release: implementation0903321 pushed. Verification47031105302 and deployment47031105002 both succeeded, including migration0050. Read-only production check matched reviewed index-hr3hX0lP.js, Dashboard--Ejsihzg.js and ExternalRoutesPanel-C6kdlO8y.js; health200 and both anonymous route APIs401. No production location/consent writes. Local QA server stopped and temporary tabs/viewport override cleared.

Working notes: GPX files are user exports, not live Runkeeper API synchronization or access to unconnected Runkeeper users. No paid intermediary account/API registration. Existing distance-storage consent does not authorize storing GPS; each GPX import requires a separate explicit checkbox. Public data remains sensitive and endpoint masking does not guarantee anonymity. Retain routes at most30 days,50 routes/owner,1000 points/route; community layer fetches only on request/map movement, no continuous polling.
# Temporary distance-based running route proposals (2026-12-04)

Acceptance: request a distance and suggest an approximate start/finish-at-current-location pedestrian route. Keep one proposal in Dashboard memory across tabs, delete on next run end/cancel, logout/account change or reload; explicit delete invalidates pending work and regenerating replaces only on success. Never save proposal coordinates/routes to D1/KV/localStorage or game data. Low-load user-triggered generation only, bounded provider calls/time/size and durable shared provider/user cooldown, no background rerouting. Existing paid-service prohibition: use free FOSSGIS pedestrian routing plus distance-search, label automatic routing honestly (not generative AI). Consent to sending location to FOSSGIS must explain its provider logs.

- [x] Shared contracts, bounded routing service and authenticated API with coordinate-free rate limit migration.
- [x] Distance form, removable route/endpoint overlay and Dashboard lifetime controls including asynchronous cancellation.
- [x] Routing quality/error bounds/rate limits/privacy, real SQL/workerd and mobile UI; types/build and1371 regression tests passed.
- [x] Final form-reset/distance rounding/focus/timeout UI checks, root/backend types, production-API build, startup10 tests and implementation commit/push0545a4b.
- [x] Production release verified. User explicitly authorized D1/Pages write; OAuth completed with user/account read, Workers write, D1 write, Pages write and background access only. No billing write/plan/card changes. Delayed GitHub verification47242105244 and deployment47242105454 succeeded for0545a4b. Rechecking migrations found no pending entries and confirmed0051 in d1_migrations; no duplicate manual deployment was necessary.

Results: free pedestrian provider returned a real4641.1m/302point/walking-only route for public Tokyo station-area coordinates, not a real user's GPS. Actual workerd141checks and actual SQLite budgets/privacy/scoring isolation passed. Memory-only real component QA verified5.5km, tabs/tracking persistence, completion/deletion/reload clearing, old-result cancellation and failed regeneration retaining the existing route.320/390/1280px fit and16px distance input. Final UI rechecked preserved5.5km after tab return, difference0.00 without negative zero, account switch clears paths and consent. No real location/consent/game writes. No generative AI/billing/new native code. Local QA server/tabs stopped and viewport reset.

Working notes: first version0.5–20km, at most3 sequential provider requests and15% desired distance tolerance; label actual delta and reject wildly wrong routes. No turn-by-turn navigation or road-safety guarantee. Preserve actual GPS/scoring. Background Android process death/reload clears proposal intentionally; persistence would contradict requested no storage. A cancelled/deleted request may already have reached provider but its late response never restores the displayed route.

Release evidence: production index-Dbcm2sCi.js matches the reviewed build and Dashboard-CDcfKhe9.js includes the generation/delete/lifetime controls. HTML/script/health200; anonymous proposal POST401 with no-store. No real user's location, consent, run or game records were sent/changed for verification. OAuth confirmation tab closed. Android physical GPS/actual running remain unverified.
# Non-member route contributions and plain GPX guidance (2026-12-04)

Acceptance: a public, registration-free donor page accepts the donor's own GPX only after ownership/storage/public-sharing acknowledgements and a protected preview. Store only server-masked geometry (all endpoints500m), never raw GPX/name/health metrics/full track. Pending contributions require role-checked administrator review before the existing shared map can serve them; no scoring or app-owner attribution. A secret fragment-based management link lets donor check/withdraw without an account, with only its SHA256 stored. Explain GPX as「走った道筋を記録した走行ルートファイル」and provide export steps. Free existing infrastructure, no new external service/credentials/billing.

- [x] Shared contracts, migration0052, bounded/rate-limited APIs, moderated feed, hashed-key withdrawal and geometry-free replay tombstones.
- [x] Donor page/export explanation/manage link, administrator review and plain GPX guidance.
- [x] Actual SQL privacy/consent/moderation/races/expiry/limits/no-score tests; actual Worker155checks; synthetic-file donor/admin real UI at320/390px. Link copy verified; download completion unverified due browser tool timeout.
- [x] Build/types/regressions and implementation commit/push d82dac3. GitHub deployment47251548934 and verification47251548878 succeeded. Production index-BPGXr14_.js/page RouteContributionPage-KL_-j-RV.js match reviewed build; public page/privacy headers and invalid-upload400, admin/community401, health200 verified with no production routes submitted.

Working notes: current import policy retains completed tracks from last30days. Pending files expire at7days or original30day window; published/hidden tracks retain only the original30day window. Public upload bounded96KB JSON/1000points; raw2MB XML parsed locally. Rate metadata: global100 uploads/UTCday,5/hour per short-lived hashed network address; no raw address saved and no new third-party CAPTCHA. Donor self-declaration is not proof of identity; administrator review and global capacity bounds remain essential. Withdrawal must race safely with approval and never resurrect deleted rows. No real production donor submissions for QA.
# Supplied foope application icon (2026-12-04)

Acceptance: preserve the user's SVG artwork/colors/proportions. Add white square padding for legibility and safe Android masks. Replace Web favicon/touch icon and login/dashboard/admin brand marks, plus native adaptive/themed launcher resources. Keep package ID, signing key and auth settings unchanged. Deliver an updateable APK0.3.6 with versionCode10; no billing/store publication.

- [x] Read/inspect the provided SVG, retain canonical source and generate Web SVG/PNG/Android vectors deterministically with existing sharp.
- [x] Original SVG/raster/adaptive source inspected. Actual login/admin/dashboard with isolated synthetic D1 at320px shows intact brand, accessible controls and no overflow. Root typecheck and Web build passed.
- [x] Commit/push fe730d7. Production deploy47253342592 and regression verification47253342667 succeeded. Android47253342757 passed API26/API35 compile/unit/signature/launch/bridge checks; CI artifact ZIP/APK hashes verified. Re-signed0.3.6 with existing pilot certificate5b1c056c...b7fd2 and verified v2/v3. Deliver output/android/foope-0.3.6.apk (5833901bytes, SHA256 c640211c6b368e3517e8964b174b98d6622c7019cefe15c88a23446d0ad1fcad). Public login200 and all6SVG/PNG files match local SHA256; index-BZdQf_PA.js matches final build. No physical-device update test/store publication/billing.
# Application-wide usability and visual review (2026-12-04)

Acceptance: make the main purpose (running/territory play) and next action obvious while preserving the new icon, game rules, scoring, privacy and existing features. Reduce competing decoration, use consistent readable type, spacing and controls, and provide mobile navigation without eight compressed destinations. Keep all enabled menus reachable and preserve tracking/keyboard behavior and unsaved uniform editing. Review login, home, map, teams/battles, rankings, trends, friends, uniforms, extras, profile and administrator screens. No backend/schema/native permission changes; hosted Android receives the same UI.

- [x] Inspect actual screens and identify confusing navigation, hierarchy, controls and small-screen problems using synthetic accounts.
- [x] Implement shared visual rules, clearer home/action hierarchy, accessible adaptive navigation and focused screen improvements.
- [x] Verify320/390/768/desktop, keyboard/focus/dialogs/active tracking and representative forms with synthetic data; run relevant regressions/types/build.
- [x] Document findings/results, commit/push/deploy and verify production assets. Preserve full single-APK distribution policy; no APK rebuild needed for hosted UI-only changes.

Results (2026-12-09): 70files/1389tests, startup10, root/frontend types and final production-API build passed. Actual isolated Worker/D1/KV155checks passed. Browser: login/home/map/team/ranking/trends/friends/uniform/meal/profile/admin,320/390/768/1280px representative layouts, reduced-nav centering, Escape/focus restoration, uniform draft retention, ranking empty state and leader battle datetime fields fit at320px. Synthetic tracking HUD/follow separation verified; no actual GPS/phone keyboard or background run test and no production game/privacy writes. Findings and retained behavior: docs/ui-review-20261209.md. Existing large-chunk warning remains.

Release: implementation d7ab199 pushed. Deployment48200276460 and full functional verification48200276492 succeeded. Read-only production check matched index-6iRfgBqg.js, index-fAokkJWi.css (SHA256), Dashboard-vYxIp00m.js and LoginPage-Bu4CsyTZ.js; API health200. Existing signed-in production home visibly shows the new primary action/navigation;390px DOM width matched viewport. No production settings/game writes. Temporary browser viewport reset; UI-only hosted Android change does not need a new APK.

# Game appearance and compact map readouts (2026-12-09)

Acceptance: retain the improved navigation/layout/44px controls and readable labels; shrink map area/XP readouts, restore the green moving scan line, and add a coherent lime/cyan/pink territory-game style. Decoration must not intercept map gestures, overlap live tracking controls or change scoring/data. Honor reduced motion, add no image/service/dependency, and release under existing authorization.

- [x] Compact readouts and layered game decoration; inspect320/390/desktop and live/idle map states with synthetic values.
- [x] Run types/build and relevant navigation regressions, record results and commit/push/deploy; verify public assets and actual appearance.

Results: root/frontend types and production-API build passed;14 navigation/trends regressions passed. Actual components with synthetic values at320/390/1280px: area88x30px and idle XP73x30px at zero; restored moving scan layer has pointer-events:none and changing transform. Zoom controls below area, live values above credits and follow button above live values; idle XP also above wrapped credits. Home action56px, no horizontal overflow, menu close restores focus. No API/native/game changes or real run/health writes. CSS/SVG decoration adds no image requests; physical battery impact is not measured.

Release: 3aa15b2 pushed; deployment48203323285 and full functional verification48203323236 succeeded. Read-only check matched index-BvjRCKBl.js, index-BX9cleNp.css SHA256, Dashboard-BLLFWBVt.js and LoginPage-B0E6LRP4.js; API health200. Actual production map at390px shows compact90x29/80x29px readouts and an animated green scan line; width390, no overflow. No production run/settings writes. Viewport reset and live map retained for review; Android APK reinstall unnecessary.

# Home-PC development handoff (2026-12-09)

Acceptance: persist portable current requirements/restart instructions, relevant user/final chat records, source snapshot and current APK/artwork in the user's existing graduation-project Drive. Exclude credentials, signing secrets, DB/GPS records, internal reasoning/tool logs and unrelated chats. Do not publish chats or change sharing. Explicitly distinguish file-based continuation from restoring native chat UI, and document signing-key follow-up for future native releases.

- [x] Inspect current Git/APK/docs and read all available turns/items from five relevant chats; export only user/final messages with credential-related messages removed.
- [x] Write current implementation/limitations, local setup, resumption prompt and Android signing requirements; prepare a dedicated private Drive folder.
- [x] Verify package contents/hashes/sensitive-file exclusions, commit/push repository handoff docs and upload/read back Drive artifacts.

Results: repository handoff65ecca0 pushed without app deployment. All190 available turns from5 relevant chats paginated,436 user/final records;41 credential-related message bodies excluded. Private archive only, no chat text in Git/public share links. Portable ZIP20,590,021bytes/573entries, source snapshot65ecca0;3 source files redacted and1 questionnaire document excluded. ZIP CRC and all manifest SHA256 checks passed; known credential-pattern/sensitive-path checks passed, current APK SHA256 matched. Uploaded ZIP, start guide, resumption prompt, manifest and checksum under private graduation-project Drive folder1IyaGnMQpA9EWwOU6xs3DXXz9MU6-UjLC. Remote ZIP size and MD5 10815347aa78959ffba1dffe27a9567f match local. Sharing unchanged. Signing secrets, local DB, actual GPS, auth sessions excluded. Future native same-signature releases require separate secure key transfer; Web/local development can proceed. No app code/data/billing changes.

# Equipped uniforms in rankings and current-location pin (2026-12-09)

Acceptance: individual rows show equipped personal outfits and team rows common team outfits alongside existing names/avatars. The actual current-location marker shows the active personal/team outfit, retaining exact anchor, heading, following and GPS behavior. Use existing renderer/thumbnails/caches; no remount/image fetch per GPS fix. Missing/corrupt/nonpublished designs fall back safely. Preserve ranking scores/search/filter/privacy, no migrations or extra polling.

- [x] Shared ranking contract, bounded server enrichment and responsive thumbnails; persistent React portal for the map marker.
- [x] Verify SQL selection/fallback/draft privacy and renderer/marker lifecycle, phone/desktop appearance, types/tests/build.
- [x] Commit/push/deploy, verify production and refresh the home-PC handoff pointers for this later change.

Results: 72files/1400tests passed, actual Worker/D1/KV155checks passed; final root/frontend types and production-API build passed. Targeted final21 includes startup10, actual SQLite8 and badge3. Actual components320/1280px: personal/team, legacy/Studio and fallback outfits visible, large scores/long names fit; team Studio pin38x44 inside44x60 marker. Synthetic move kept SVG ID and marker count1 while transform changed; team switch, heading and live tracking checked. No real GPS/run/production writes. Existing MapLibre large-chunk warning remains.

Release: 08852d4 pushed. Deploy48211272120 and full verification48211272308 succeeded. Production index-CJjuf39y.js, Dashboard-BR8kMTFP.js and Dashboard-Bhlcnmbl.css match reviewed build; actual individual10/team5 API rows include uniforms without internal IDs. Both actual ranking views show10/5 outfit SVGs at390px with no horizontal overflow. No production writes. Hosted Android needs no new APK. Specs and current state included in the refreshed home-PC handoff.

# Automatic handoff Drive refresh (2026-12-09)

User follow-up: automatically refresh the handoff Drive after each completed development task. Stable existing file IDs; preserve earlier sanitized chat records; no public sharing or saved Drive credentials.

- [x] Persist the instruction in AGENTS.md and stable Drive file registry. Add portable package builder with prior-ZIP recovery, dynamic date/HEAD/current APK and sanitized per-task notes.
- [x] Build/verify latest package, replace the existing Drive ZIP and companion files, compare cloud checksum and record the result.

Results: policy/portable builder091b2e5 and final note/clean-HEAD guard79ce81e committed/pushed. Built from79ce81e using previous sanitized archive and latest task note;590 ZIP entries/20,610,367bytes, all manifest SHA256 and CRC checks passed. Preserved5 initial chats plus task update notes and current complete0.3.6 APK; sensitive file/value checks passed. Updated all6 existing Drive IDs (ZIP, start guide, prompt, manifest, checksum, update note), renamed to「最新版」without changing links/sharing. Remote ZIP MD5 ff43157cd2dfb838c063e9c013639cb3 and size match local; SHA25644145419fb81c37eb867be87540e809b27ce56ec67f79a2bf28a1bc5d45c8f6f. Receipt-only documentation commits do not require repackaging identical application source. No scheduler, billing or new credentials.

# Geographically balanced and battle treasure chests (2026-12-10)

Acceptance: choose verified public walking-loop candidates across geographic cells, including western Tokyo, without live provider dependency. Preserve existing weekly IDs/claims while supplementing sparse placement. Admin alone controls bounded personal/battle count and buff catalog; host leader selects random placement and available buff IDs, snapshotted at invitation. Battle-only holding bonuses start after verified online completion, expire, do not stack with each other or spot bonuses, and never alter distance, old area or personal play. Each team gets at most one buff per chest. Keep existing cosmetic rewards/preview and prevent cross-map claims. Search opponents by team name or mutual-friend membership with bounded pages and retained selections. No new permissions/services/billing/native release.

- [x] Shared contracts, additive migration, geographic selection and admin settings.
- [x] Host snapshots, authorized battle claims/scoring, map pins and opponent discovery.
- [x] Meaningful SQL/geographic/scoring/UI checks, types/build/full regressions.
- [x] Commit/push/deploy/production verification, updated specifications and private Drive handoff.

Verification: full73files/1408tests passed; final targeted9passed includes maximum128chests/50opponents, changed-prefecture rejection, archived-buff snapshot and all binds<=100. Root/frontend typechecks and production-API build passed (existing MapLibre large-chunk warning). Actual isolated Worker/D1/KV170checks passed, including cosmetic+buff award and idempotent retry with external providers disabled. Browser on actual components at320px/desktop: team search/friend filter preserve selected names; admin count save/reload and buff edit persist;48 battle pins render and toggle to0/back; no horizontal overflow. Corrected chest-only score-detail visibility. Synthetic accounts/GPS only; no physical run or production game writes.

Release: a2742aa pushed. Deployment48449045493 (including D1 migration0053) and verification48449045521 succeeded. CI73files/1409tests, startup10, root/backend/frontend types/build, KV75/R2compat75 and actual Worker170checks passed. Public index-Bj6GUQW0.js, Dashboard-DKzT9JPZ.js/Dashboard-v9Hij0Z-.css, AdminDashboard-DhYUOh55.js/AdminDashboard-BU7eoCZM.css match local SHA256; health200, new unauthenticated APIs401. Existing signed complete0.3.6APK retained; no reinstall/native release required. QA tabs/servers closed.

Private handoff: built source a2742aaef4da1938eeabc3a941d62c5f9c9d1874,599entries/20,644,042bytes. All manifest SHA256/ZIP CRC/sensitive-path checks passed; prior sanitized chat archive preserved plus this task note, current APK hash unchanged. Updated all6 existing Drive IDs without changing links/sharing. Read-back MD5/size match all6 local files; ZIP MD5 df4adda9e8cd0fa06997976bcdffb17f, SHA256 bebc9300e44e1e24b2591344f01d9431c8ac120e3ff3d46d9cfe7658ad3759df. This receipt-only documentation commit does not require rebuilding the identical application source package.
# Completed icon and playful foope lettering (2026-12-10)

Acceptance: retain the supplied final SVG unmodified as canonical source; remove only outer artboard whitespace/editor metadata from served art. Replace Web/header/login/admin/favicon and Android adaptive/themed launcher resources, preserving gradients and safe masks. Add original chunky lowercase foope outlines to headers/login, including320px, without a downloaded font or changing normal UI text. Keep game/privacy/auth/package/signing settings. Deliver a complete updateable0.3.7APK/code11 with the existing certificate. No new services/billing/store publication.

- [x] Inspect artwork, generate bounded Web/native assets and adjust brand/header layout.
- [x] Verify actual mobile/desktop screens, native icon masks, types/build and Android CI/package signature.
- [x] Commit/push/deploy, verify production, deliver complete APK and update the existing private Drive package.

Local verification: original SVG byte-for-byte retained (SHA256 e0bb52a830e163718c571b00334d67312119cb8b0be0b705ad3882dc8e832471). Served SVG8607bytes; gradients retained. Native432px foreground maximum radius32.04dp inside33dp safe circle; full opaque gradient background. Actual login/home/admin at320px and desktop show the new icon and accessible foope wordmark; no horizontal overflow, notification/profile/logout controls preserved, admin label below lettering on phones. Root types and production-API build passed. Android CI, signed complete0.3.7package and release follow.

Release: fe27925 pushed. Deployment48452120275, verification48452120194 and Android48452120358 succeeded. CI73files/1409tests/startup10/KV75/R2compat75/Worker170 passed. Android API26/35 compile/launch/bridge tests passed; API26 image shows expected old-WebView update guidance; API35 hosted login visibly shows the new artwork/wordmark. Production index-Cgvz7KHh.js, Dashboard-Dnhwbqjh.js, AdminDashboard-BX7syn2M.js, LoginPage-CKFRQopW.js and FoopeWordmark-BxuoZaaz.js/FoopeWordmark-D_hQIKiO.css plus all6SVG/PNG images match local SHA256. Complete0.3.7APK/code11:5854660bytes, SHA256 dbf7b186bce6141a796b7c0f689c4a615d13fa7b04593ef6a49884f370e0c3bc. Existing signer5b1c056c...b7fd2 and v2/v3 verified; all514 non-signature ZIP entries equal CI input. No physical-device update/real Google login test; no store/billing/permission changes. Handoff prompt now refers to Gradle/manifest rather than a stale hardcoded version.

Private handoff: source checkpoint ec7a1c279300c699e850d2ff19b50f839bfa799a (application fe27925),609entries/20,944,664bytes; complete0.3.7APK and exact supplied SVG included. Previous sanitized chats and treasure-chest update retained. CRC/all manifest SHA256/sensitive-file checks passed. All6 existing Drive IDs replaced without changing sharing; each remote size/MD5 matches local. ZIP MD5 76af3dffb9b1e10aceba91f421bd83f2, SHA256 510a16ea20f10707675bd2335b9dc4fc012a174a53a71292d28e9019c8c1399d. QA servers stopped; production login retained as the brand preview. Receipt-only documentation commit needs no identical package rebuild.
# Background distance verification and compact running HUD (2026-12-10)

Acceptance: prove native distance increases with valid synthetic GPS while Activity is stopped/screen asleep, survives recreation and reaches the final snapshot. Preserve rejection of mocked/inaccurate/stale/implausible fixes and no offline replay. Use native final distance/time instead of reconnecting route points across GPS gaps in Web completion; keep Web-only behavior. Reduce pace/distance/time map overlay to a compact readable strip, retain map gestures, follow controls and scan decoration. No new native permissions/game rules; existing0.3.7host should receive Web fix without reinstall if no production Java change is needed. Distinguish emulator verification from real outdoor/device accuracy. Commit/push/deploy and private Drive refresh.

- [x] Shared native snapshot timing/finish contract and authoritative completion values.
- [x] Background/screen-off distance tests plus gap/recovery/finish regression coverage.
- [x] Compact HUD visual checks on phone widths, types/regressions/CI and production verification.
- [x] Commit/push and refresh existing private Drive artifacts with complete verified APK.


Local checks: TypeScript and production Vite build passed;1415 tests/74files passed (17 focused bridge/completion tests). Synthetic MapView inspected at320/390/1280px: no page overflow, normal HUD175x42px and extreme123.46km/6000:00 HUD201x42px, follow control and wrapped attribution separate. Idle XP and scan animation preserved. Native API26/35 lifecycle CI and production deployment verification pending push; no production Java/permission/signing changes.

Verified application24607cd52207367a8b4772a8f21442d3670fbb98: CI Deploy48466752241, functional48466752335 and Android48466752298 all passed. API26/35 artifact ZIP SHA256/CRC and XML confirm hidden/recreated Activity distance+finish, screen-off distance+stop and stale-fix-gap tests actually passed (not skipped). API26 sensorless WebView bridge test is expected skipped on its old provider; API35 suite passed26tests. Functional CI1415/74files + startup10 + KV75 + legacyR2compat75 + disposable Worker170. Actual MapView end-button with memory-only transport submitted22.2m/120s to both complete and territory requests despite drawing points spanning a1km gap; no real GPS/API writes. Published entry/Dashboard/style/brand assets match local production build SHA256 and API health is good. Test server stopped. Existing signed complete APK0.3.7 SHA256dbf7b186bce6141a796b7c0f689c4a615d13fa7b04593ef6a49884f370e0c3bc retained. Real outdoor GPS and manufacturer battery restrictions remain unmeasured. Private Drive synchronization pending.

Private Drive receipt: source95fe97060e0279d6c68b42bcc6b7f5515ac537e7 (application24607cd),612entries/20,951,752bytes. Existing complete0.3.7APK, supplied icon and prior sanitized chats retained. ZIP CRC, all entry SHA256 and sensitive-source exclusions passed. All6 stable Drive IDs updated; remote sizes/MD5 all match local, original private folder/sharing retained. ZIP MD5 99518c011d4539bbdaf6c9c067611172; SHA256 cc29848337ae27390f14e776c62b4f8a84865f45fdd992fbab65479fa737a232. Receipt-only commit does not require rebuilding identical source package.

# Emblem-free uniform catalog (2026-12-11)

- [x] Add 24 Studio templates and 16 recolorable built-in patterns, with migration 0054 preserving existing edits.
- [x] Verify production deployment 48578771287 and functional workflow 48578771189. Production catalog API returned 24 templates, 16 patterns and zero emblems. The production browser displayed all 48 front/back previews at 380px without horizontal overflow.
- [x] Refresh all six existing private Drive artifacts. Package source 38f6d2d3538466c63e6d569994292ee50e520fce, 617 entries, 20,929,894 bytes. ZIP CRC and entry SHA256s verified. Preserved all 12 prior chat archive files byte-for-byte and reused the signed 0.3.7 APK. All six remote sizes and MD5 checksums matched, and the parent folder was retained. ZIP MD5 f2fa52dde996b45f4daf2a50837af5c6, SHA256 2c1a1ba0039fe374d11a847ee7cca9c3c266cf494fec9e33ddf7427108ba575a.

# Existing 16 patterns in the material library (2026-12-11)

- [x] Register the same 16 patterns as published assets in D1 migration 0055. Serve immutable revision-1 PNGs from the Worker bundle and keep the existing KV path for later administrator revisions.
- [x] Verify 36 integration cases and 95 real Worker/D1/KV checks. In production, all 16 records resolve to full and thumbnail images, and all 32 image SHA256 values match. Deployment 48582425027 passed. Authenticated administrator screen was not inspected on production.
- [x] Refresh all six existing Drive files and verify MD5 and size. Source 5b98a5899d5900f273f32f7990a82ed4b7a74fe5, 621 entries, 21,313,809 bytes. All prior sanitized notes and the signed APK remain in the package. ZIP MD5 92a19eb2ca94342e6e1d25fe1ab8fccb, SHA256 3175e7dcb2bd8b70a5ef457b4e02e936c3333b82d9c8f4c8e48f514a426f8c77.

# Football-inspired pattern assets (2026-12-11)

- [x] Add 32 original recolorable pattern assets to the football category via migration 0056. Existing template and image revisions remain intact.
- [x] Verify integration, type checks, 134 isolated Worker/D1/KV checks, deployment 48585781960 and full verification 48585782039. Production served 64 matching PNGs. The signed-in studio showed 12/12/8 choices and rendered distinct front/back textures and a second accent color. Restored the saved outfit without writing a preview design.
- [x] Refresh and verify all six existing private Drive files. Source e01a3c448b0d31d5a4a86874afc5b5d496adf525, 625 entries, 21,648,435 bytes. Prior sanitized notes and signed APK preserved. Remote MD5 and size matched all six. ZIP MD5 b6e56214bc9c70722cf64b97ad15fab0, SHA256 db38a1b03dbbcb0af436b74eba57139bf5e415ef24aa8e27e9f9ac285043cfa1.

# Web run connection and territory-save recovery (2026-12-14)

- [x] Keep online Web run state during transient outages. Resume within the 90-second heartbeat lease, excluding disconnected displacement. Use the longest uninterrupted segment for territory.
- [x] Preserve conflict contracts for confirmed retries. Verify 181 Worker/D1 cases, full verification 49314107869 and deployment 49314107766. Production health and the updated Pages bundle were read back. Physical Wi-Fi handoff and the original incident were not reproduced.
- [x] Refresh six existing private Drive files and verify remote sizes and MD5. Source 7ff698d792c1553e2cd043af43eba7470739b0a0, 628 entries, 21,656,287 bytes. Prior sanitized archive and signed APK retained. ZIP MD5 bdae1a427f308669888aef0ee9896df3, SHA256 ed7e02dc5040321afa6fe69642e329d67d8b2d6abc0b5762fb1adb323c7107a4.

# Android native run recovery (2026-12-15)

- [x] Preserve the foreground run on short disconnects and transient requests. Pause fixes and steps until confirmed online, reset their baselines and keep territory on one continuous gap-free segment. Retry finish and expire abandoned connections.
- [x] Verify Android API26 and API35 workflow 49317317664 and test XML for disconnect recovery, prolonged loss, finishing and screen-off tracking. Web deployment 49317317547 and validation 49317317586 passed. Physical-device Wi-Fi handoff remains unverified. Same-signature installation is pending access to the existing school signing key. Android CI debug artifact 16767867528 is for testing.
- [x] Refresh six existing private Drive files and verify remote sizes and MD5. Source da59f35f7b9caf89f8ef3c7439e5f45252d556a9, 629 entries, 21,659,052 bytes. Prior sanitized notes and currently released 0.3.7 APK retained. ZIP MD5 cc326d762a49f2652ec845a505d44414, SHA256 9c4db7e88f5b351bf54cbf278f422334c021cbeb6dd66df7170c6288e8a18c9e.

# Starter territories deployment and home handoff (2026-12-15)

- [x] Deploy cba2209519755c53683a8a7e434c9340fc59c675. Cloudflare deploy 49326721586 and Web/runtime verification 49326720954 succeeded.
- [x] Verify manual drawing, random preview and publication, admin authorization, and partial/full personal territory capture. Vitest 1,420 tests and Worker/D1/KV 201 checks passed. Verified the production editor and overlay bundles, HTTP 401 for anonymous admin access, and zero published starter areas.
- [x] Replace the six existing private Drive handoff files in place and verify folder, file IDs, sizes and MD5 for all six. ZIP 21675321 bytes, MD5 f12930561a84dbee02022ede9123b95d, SHA-256 914b6617b8517c688cde6602b0be01b5003e469a77c8a76961066a2f6a06045a.

# School-PC sync and same-signature Android 0.3.8 (2026-12-15)

- [x] Fetch and fast-forward dc7c4fd to bca609e; preserve unrelated untracked work. Read starter-territory and connection-recovery changes. Verify private Drive ZIP size/MD5/SHA256, CRC and all manifest entry hashes; source cba2209 contains current implementation. Its only APK remains0.3.7. No conflicting same-name sanitized chat files.
- [x] Verify da59f35 is included and both existing signing files are present without exposing them. Increment to0.3.8/code12 for a new-source build; retain application ID and existing signing key.
- [x] Verify new-version CI unit/assemble, API26/35 instrumentation and Web/runtime results. Sign the resulting complete APK with the existing key and compare old/new certificates, package and versions. Physical-device update/network handoff not performed.
- [x] Deliver complete0.3.8APK and checksum, update release guidance and refresh existing private Drive artifacts while retaining the newer home archive.

Release checks: source72e7b72bc3c82b996692c410290a455e8ac331f9; Deploy49436993873, Android49436993844 and functional49436993988 passed. API26/35 XML confirms the four recovery/screen-off/recreation/finish scenarios actually passed. API35 finished27tests; old API26 provider skips unsupported bridges. CI1420/75files, startup10, KV135/R2compat135 and Worker201 passed. Root types, focused18 and production build passed locally; production JS/CSS/brand hashes and health match. Verified official Build Tools35 distribution size/SHA1/CRC, apksigner v2/v3 and aapt metadata. Complete0.3.8/code12 APK5854660bytes SHA256e12d5cbf214996eadaa1b953f81c7a0a05b3c05778b30b321ddbea9ae07129e5. Certificate5b1c056c...b7fd2 and package unchanged from0.3.7. All558 non-signature entries equal new CI input; classes3.dex includes the new recovery fields (library DEX files remain unchanged). Supplied icon SHA256e0bb52a8...832471 retained. No physical-device install/Google login/outdoor handoff test. Latest home ZIP archive will be restored with --previous before the private Drive refresh.

Private Drive receipt: source d38a3434b6348430ebfa2e9145b515fded951f0f (build72e7b72). Updated six stable file IDs in the existing private folder; all remote sizes and MD5 match local and sharing/parents are unchanged. ZIP21,710,229bytes/639entries; MD5d198380c9faa33127080c0f11b559615; SHA256a1b9f57987753a2d3a5c79d9cc400171d17719df394aa0aa80f4252d17e8c969. CRC/all manifest hashes/sensitive-source checks passed. All18 home archive files retained byte-for-byte, plus this update note; exactly one complete APK0.3.8 in the package matches the verified local release. No secrets/real DB/GPS/signing material included. New receipt-only commit does not require rebuilding the identical release package. Unrelated local user files retained; no local test servers started.

# Road-aligned starter areas and ordinary player presentation (2026-12-15)

Acceptance: replace artificial22m octagons with bundled closed public walking-way outlines, retain OSM provenance and access exclusions, provide larger size selection without live provider dependency. Increase preview/publish to100 per request and512 published globally with additive migration, bounded SQL and overlap/concurrency/capture rules intact. Admin remains identifiable; personal map uses the ordinary non-owner style/popup without an operator marker/label or new player accounts/statistics. Keep current0.3.8APK. Verify max batches, roads/size/coverage, real Worker and responsive UI, commit/push/deploy and refresh private handoff.

- [x] Shared limits/schema, verified road catalogue and bounded server operations.
- [x] Admin selection UI, common player rendering and regression/phone checks.
- [x] Release verification and private Drive update with complete0.3.8APK.

Local checks:1427tests/77files passed; root TypeScript passed. Actual workerd/D1/KV204 checks passed, including100 genuine road-outline preview/publication and ordinary runner presentation. SQLite512-row partial/full capture,100-bind bounds, SQL trigger maximum and stale-revision rollback passed. Real admin UI at390/320px generated100 candidates, showed areas, excluded one to99, used a280px scrolling list with no page overflow; focused road outline visibly follows the mapped bends. Actual MapView with synthetic identities showed both initial/ordinary polygons in identical pink/dash styling, common popup, no operator text or extra circle pins. No real GPS or production write. Road catalogue5169loops/47prefectures,1,350,240raw/421,106gzip bytes; Tokyo657 before filters. Existing published geometry is retained by migration0058. Pending production CI/deployment and private Drive refresh; complete signed0.3.8 reused.

Release: application2b6c61fb70d7c92cc6f5ca11692827b22579c052 pushed. Deploy49448913251 and verification49448913301 succeeded:1427/77files + startup10 + KV136/R2compat136 + Worker204. Migration0058 applied successfully. Worker upload gzip2716.48KiB (deployment succeeded without a plan/billing change). Production entry/Dashboard/AdminDashboard and CSS/brand hashes match the reviewed build; API health good. Existing production browser session routes to the ordinary dashboard, so authenticated production admin preview/publication was not performed; all administrator mutations were confined to the isolated fixture. Local servers stopped; no real run/GPS or live territory writes. Existing0.3.8APK checksum still e12d5cbf214996eadaa1b953f81c7a0a05b3c05778b30b321ddbea9ae07129e5. Private Drive refresh pending.

Private handoff receipt: source4e4a6726e63f33949c79655db1b099436e3fb8af (application2b6c61f),647entries/22,162,188bytes. All20 cached/sanitized archive files retained byte-for-byte; the sole complete0.3.8APK matches the existing verified checksum. ZIP CRC/all manifest SHA256/sensitive-source checks passed. All6 existing Drive IDs replaced; remote size/MD5 matches every local file and private folder/sharing remain unchanged. ZIP MD5aea8cb763c3dde0ff3f17f9e2bdbea39, SHA25684cc9ed47392ba20b79c191b76e47c971eecde9ceb299f37de2a17caf4c90939. Receipt-only commit needs no identical source package rebuild. Test servers stopped; unrelated untracked user files retained.

# Production starter draw and player-map check (2026-12-15)

- [x] User manually signed into the existing production administrator account. Production admin Tokyo preview100/medium succeeded, areas10,033–81,187sqm; large5 succeeded, areas30,148–167,040sqm. Focused candidates visibly followed mapped walking-way bends. Candidate preview only; published count stayed1, no new publication/deletion or run.
- [x] On the real production player map, opened the existing initial area's popup (about19,615sqm): ordinary other-player heading and generic runner label. Compared13 rendered non-owner polygons: one shared signature across stroke/fill/dash/opacity/weight; no operator wording or extra circle pins. No private profile, account names, precise player GPS or credentials recorded in these notes.
- [x] Record the read-only verification and refresh the existing private Drive handoff, retaining the signed complete0.3.8APK and sanitized archives. No application-code change or deployment needed; physical road access remains untested.

Production-check handoff receipt: sourceca7edb4880f0fddc87d4ce831fe58f6dfd72475c,648entries/22,164,014bytes;21 sanitized archive files and verified complete0.3.8APK retained. ZIP CRC/all manifest SHA256/sensitive-source checks passed. All6 stable private Drive files replaced and remote sizes/MD5 match local; folder/sharing unchanged. ZIP MD554b1681f44bf74e2ee65fd021e00c472; SHA256f8c20aa1ada62f27cb1025626588f25bf9041e30b36d8310e3459daea4a4718a. Receipt-only commit needs no identical source package rebuild. Production admin preview and player map tabs retained for review.

# Nationwide starter-area population (2026-12-15)

Request: add20 additional published starter areas to each of47 prefectures (940), preserving all existing areas and player records. Supplement road candidates using real shared-node public street blocks where walking-loop coverage is insufficient. Keep generic runner presentation and game rules. Provide a resumable, idempotent per-prefecture admin operation, expand total ceiling to2048 and bound capture SQL. No paid service, Android rebuild or existing-area deletion.

- [x] Obtain enough valid standard-size, non-overlapping road candidates in all47 prefectures.
- [x] Verify max capture/publication, real Worker940-run, retry/authorization and phone UI.
- [x] Commit/push/deploy, execute production940 addition and verify47 receipts of20.
- [x] Refresh specifications and six existing private Drive artifacts with current complete0.3.8 APK.

Local release checks:1433tests/79files, startup10, root/backend TypeScript and production frontend build passed. Actual Worker/D1/KV259 checks passed, including47x20 insertion, durable receipts after delete, no duplicate retry and admin authorization. KV138/R2compat138 persistence passed with no external requests. Disjoint coverage passed five seeded draws per47 prefectures;2527 supplemental road candidates from32 cached public extracts. Max generated SQL statement28,308bytes. Actual phone UI at390/320px showed no page overflow; interrupted the isolated fixture at40/47 (800) by reload, resumed to47/47 (940), and all47 visible rows said20 added. No live areas written yet; production baseline106 initial areas. Upgraded official Wrangler3.114.17 to4.67.1 (Miniflare4.20260302.0/workerd1.20260302.0) to fix the upstream x64 SQL-cache crash; full migrations now pass. Dry-run Worker gzip2716.40KiB. Existing complete signed0.3.8APK retained. Pending commit/push/deployment, production940 delivery and private handoff.

First release45612836f77f46790a1ecd035f8f6a0206551328: Deploy49469756050 and verification49469755941 succeeded; production asset/brand hashes match and health good. Migrations0059/0060 applied; gzip2716.40KiB. Started authorized live addition from106 existing areas. Progress22/47 then36/47 persisted without duplicates; request37 failed. Sanitized live tail confirmed exceededCpu (63ms). Fix shares one guarded occupancy/revision snapshot between selection and publication instead of reading/parsing the nationwide world twice; network/JSON response failures retry with the same operation ID up to3 attempts. Actual live progress remains720 added; no deletions or plan/billing changes. Pending follow-up verification/deployment and completion of remaining11 prefectures.

Final live delivery: application3627f679643a8af85d1868293f6d46fa9a426aba pushed. Deploy49471302002 and verification49471302017 succeeded:1433/79files, startup10, root/backend types, build, KV138/R2compat138 and Worker259. Production JS/CSS/brand hashes match the final build; health good. Resumed the same live operation after the CPU fix and completed all47 prefectures, exactly20 added each (940). Existing106 +940 =1046 initial areas displayed. All47 expanded per-prefecture rows said20 added and the completed action was disabled. Live public personal map loaded1058 non-owner paths (1046 initial +12 ordinary), one identical pink/5,5-dash signature and no alert. No run/GPS submission, existing-area deletion or paid-plan change. Sanitized post-fix tail samples were successful; CPU samples0–185ms are not a controlled before/after benchmark or a guarantee at the2048 ceiling. Direct local CLI deployment was refused by existing API access and changed nothing; authorized GitHub CI deployed successfully. Local test servers and temporary tail stopped. Reused complete0.3.8APK; private Drive refresh pending.

Private Drive final receipt: source756c73ed456f6656a2079b3abea67b84b6a62f42 (application3627f67). Replaced all6 existing private file IDs and read metadata back: every remote size/MD5 equals local, parent/sharing unchanged. ZIP22,734,289bytes/659entries; MD576692b6231d7cde8336fd6a705374cd0; SHA2567afbe53a9bb35f398aef762ba2fe04e0c9cdca4c495ff0122ffc431ae7e9c417. CRC/all manifest entry hashes/sensitive-source checks passed. All21 prior sanitized archive files retained plus this note (22 total), and the sole complete0.3.8APK matches e12d5cbf214996eadaa1b953f81c7a0a05b3c05778b30b321ddbea9ae07129e5. No actual DB/GPS/credentials/signing material included. Receipt-only documentation commit requires no identical package rebuild. Production completed47x20 (940), total1046; final admin result tab retained. Local verification servers/tail stopped; unrelated user files remain untracked.

# Nationwide map and personal capture performance

- [x] Remove redundant map geometry processing and use revision-aware public map reuse.
- [x] Index starter extents and skip non-overlapping ordinary territory updates.
- [x] Compare 1,207 isolated HTTP requests before and after. National map 100-way p95 6097→2661 ms; separate claims 50-way 4063→499 ms; same-location claims 25-way 2832→335 ms.
- [x] Typecheck, 1,434 Vitest tests and 261 local Worker checks passed. Comparison in docs/territory-performance.md.

Deployment 50319700473 and CI verification 50319700601 succeeded for 80e8b84. Production health and map HTTP 200, ETag HTTP 304, 1,046 starter areas / 1,061 total. No production stress writes.
Private Drive handoff 6/6 replaced in place and verified by stable ID, parent, size and MD5. ZIP 22677672 bytes, MD5 15de017227aadd6c4133d9c661a00745, SHA-256 5bc2276133ab2b55d4436722c17b840a36cb9db7fe94145fdc9d7c513574853c. All 22 previous archive files preserved, and signed APK 0.3.8 reused.

# Field uniform catalog and production map observation

- [x] Limit the base pattern picker to four entries. Existing graphic assets remain in the library, with six former basic patterns published there.
- [x] Add 32 original patterns, 44 editable templates and 24 original emblems. Improve player/admin thumbnail visibility.
- [x] Measure live map opening three times without concurrency. Write a classroom operating estimate using the prior isolated load test and Cloudflare limits.
- [x] Verify migration 0062 in SQLite, including all 124 PNGs, 62 distinct full asset images and 44 template references.

Public release 442e771 and test-only follow-up 55effcb. Final verification 50327154254 and Cloudflare deployment 50327154331 succeeded. Production: four basic picker entries, visible rendered thumbnails, two new images in a combined unsaved try-on, and published Japan-inspired template preview. Local 1,434 tests and Worker API smoke 272 checks passed. Catalog screenshots and timing comparisons used no production account writes.
Private Drive handoff 6/6 replaced and confirmed by stable ID, folder, size and MD5. ZIP 23360822 bytes, MD5 c3ca73fb090331421d95d588ed0ce15f, SHA-256 c58ec96cb6ce0cd46b5a40464ce383a1e58b53701728c9284097ba5d638d5a48, source 55effcb. All 23 prior archive files preserved, Android 0.3.8 signed APK reused.

# Club crests

- Redesigned 24 existing crests and added 36 published crests under クラブ紋章.
- The 21 applicable field templates use the redesigned revisions. Existing personalized selections retain their pinned versions.
- Applied all migrations in SQLite and verified counts, all legacy revisions, template references, and 60 distinct image payloads. Reviewed large and small preview samples.

Public release 184f49e. Production deployment 50411539949 and verification 50411540053 passed. Live image endpoints returned the old and redesigned versions and sampled new releases. A new crest was selected and rendered in the production workshop preview.
Private Drive handoff 6/6 updated with matching file IDs, parent, sizes and MD5. ZIP 25161072 bytes, MD5 2989f6e087442579bb9b7fad90afc43a, SHA-256 81cfab1df69ecd2bd7b085d9198d72028c189655341a810d800cc59d0fd64e22.

# Emblem style collections

- Add 36 original crests in three published collections of 12: フットボール伝統, 魔法学院, and 近未来部隊.
- Verify all version and image rows in SQLite and review an actual PNG montage. Extend storage and runtime checks to cover all three collections.

Released 720c3f2 via 50488229135; verification 50488229065 passed. Production workshop showed 12 emblems in each of the three collections and the hex observation emblem applied in preview.
Private Drive handoff 6/6 updated and verified. ZIP 25875964 bytes, MD5 530a8a99909af081611b9507a55ba7f9, SHA-256 5a2fd3875e7e73ac6a5af9188de842a562a1e3d7b2a42f652de7fc19d0191aa7.

# Second wave of emblem collections

- Add 32 original emblems, eight each in 和の印章, モータースポーツ, アウトドアワッペン, and レトロアーケード.
- Verify all 64 image rows and publication counts in SQLite. Add shop and storage checks for all four categories.

Released d2f3b9a via 50492114973; full verification 50492114919 and local runtime 281 checks passed. Production workshop showed eight emblems per new collection and the pixel spaceship rendered in preview.
Private Drive handoff 6/6 updated and verified. ZIP 26245115 bytes, MD5 4b236ca6932392f73d53263c0db2ea01, SHA-256 d00d91f6e1d18ff3c03ceaabe10ae5140e2e805825a2fa5efe887d1ceee2cf8b.

# Matchday club marks

- Add 12 individually composed club marks, checked at 96px and 36px, in クラブスタンダード.
- Design references: Premier League current badge guide, Tottenham's identity refresh, and J.League's Cerezo Osaka club profile. Motifs and lettering are original.
- Verify 12 published entries and 24 PNG rows in SQLite and cover the category in both runtime checks.

Release 4a4a8c4 deployed via 50493543107. Full CI 50493543032 and 282 local Worker checks passed. Production workshop listed all 12 club marks and rendered the tern emblem in preview.
Private Drive handoff 6/6 updated and verified. ZIP 26312550 bytes, MD5 765100b64e48f4fc448aee6b8fcfd00d, SHA-256 429049b9163a5a7925aedd989bc0ef7f7bc984d7cda6dd205c394b8452a79747.

# Wildlife and reference-style animal emblems

- Published 24 prior club, academy, and squad marks, 16 varied wildlife marks, and eight detailed blue animal marks in 蒼牙の獣章. Removed the wolf-only batch from the player catalogue while retaining stored asset versions.
- Production displayed all eight reference-style marks, rendered the tiger on the workshop uniform, and served all eight thumbnails. Deployment of the application changes succeeded in 50495264823.
- Admin upload limits now count admin-created revisions and exclude seeded catalogue artwork. The 36 uniform storage integration tests passed. Runtime catalogue verification explicitly requests enough results for the 16-item wildlife collection.
- Private Drive handoff verified 6/6 by stable IDs, folder, size, and MD5. ZIP source 5a283dc, 26819211 bytes, MD5 72cdd0f59aac87f68ae911cc4407d431, SHA-256 d039811098f9f4f75f00c9e0abb760252443ea559534d8f506f7cf5bb3caddc0. Reused the verified Android 0.3.8 APK.
Release 5a283dc deployed successfully in 50495638551 and full verification passed in 50495638530.

# Expanded animal crest collection

- Added 12 individually drawn animal crests to 蒼牙の獣章, for 20 published entries. Checked 40 unique RGBA images and migration reapplication in SQLite.
- Release 3ae88a7 deployed in 50500526354 and full verification 50500526352 passed. Production workshop showed all 20 entries across two pages, rendered the selected dragon, and served all 12 new thumbnails.
- Verified the private Drive ZIP and five sidecars by ID, size and MD5. ZIP 27062953 bytes, MD5 61b5c4753a04761c0e2e0967ee471330, SHA-256 b5898e3c64a1ccbfd6ec26500bfcf5429524340896aa5394ae8b864ee9602216. Reused Android 0.3.8.

# Third animal crest release

- Added 12 original animal crests in 蒼牙の獣章, for a total of 32. Verified all 64 distinct RGBA images and idempotent migration in SQLite.
- Release f3479ca deployed via 50501485242 and full verification 50501485307 passed. Production showed all 32 across three pages, rendered the horse, and served the 12 new thumbnails.
- Private Drive ZIP and five companions verified against local size and MD5. ZIP 27304563 bytes, MD5 8f831e63432a26431fba0e59f5ff23f6, SHA-256 ecea8c2a8eea2a17d25db1f7d33d66597aba4946b10d3d06be4a6a5f4fd5ddb8. Reused Android 0.3.8.

# Retire retro arcade emblems (2026-12-22)

Request: remove the disliked retro arcade collection from the selectable emblem catalogue. Retire the eight seeded pixel emblems with additive0074, retain immutable versions/images for saved uniforms, preserve all other collections.

- [x] Verify exactly8 retirements, idempotency, preserved images/versions and player category removal.
- [x] Commit/push/deploy and verify the live catalogue.
- [x] Restore the latest private handoff archives, reuse signed0.3.8 and update/verify all6 existing Drive files.

Local checks: all migrations in SQLite verified exactly8 published-to-hidden transitions, no change to any other asset status, immutable version/image rows unchanged, and idempotent reapplication. Actual Worker289, KV447 and R2compat447 checks passed; public category/list disappearance and preserved original PNG are covered. Existing uniform-asset integration36 checks passed. Latest private Drive ZIP (2026-12-19) downloaded with MD58f831e63432a26431fba0e59f5ff23f6 so newer sanitized archives can be preserved. No native change or new APK.

Release46fe9006838bae491ef70a60408c09b0db6a6034 pushed. Deploy50936611994 and verification50936612098 succeeded:1434tests/79files, startup10, type/build, actual Worker289 and KV447/R2compat447. Migration0074 applied successfully. Logged-in production workshop no longer listed the retro category; searching レトロアーケード returned no published material, and normal emblems reappeared after clearing the search. Retained spacecraft PNG opened in the normal production browser at160x160; an independent CLI request returned403, so image availability is based on actual browser rendering and runtime checks rather than that CLI request. No real uniform save, user-data deletion, plan or Android change. Latest previous Drive ZIP verified with32 sanitized record files and the same signed0.3.8APK. Private handoff refresh pending.

Private handoff verified: sourceed5fa5fd0973eba0e4f02ffd89665d28e5b12bca (application46fe900). All6 stable Drive IDs replaced; metadata readback confirms matching size/MD5 and unchanged private folder/sharing. ZIP27,349,175bytes/702entries, MD5dba638c9c2acc2ed88bd67699481674a, SHA256c40e12667e7969bdba1da247dae86dbeff9700ca877b09f9da6e19a681adce82. ZIP CRC/all entry hashes/sensitive-source checks passed. All32 previous sanitized records retained byte-for-byte plus one new note (33 total). The sole signed complete0.3.8APK matches the existing verified checksum; no keys/credentials/real DB/GPS included. Receipt-only documentation commit needs no identical package rebuild. Production workshop left on ordinary emblem listing with the retired category absent; no saved uniform changed. Unrelated local files preserved.
# Reward emblem collection (2026-12-22)

Request: create the twelve agreed original emblems, integrate six into existing chest tiers and six into lifetime-distance rewards, permit semantic part recoloring, commit/push/deploy and refresh the private home-PC package.

- [x] Author12 vector masters with5–6 semantic parts and an additive D1 seed migration.
- [x] Implement immutable distance unlocks at1/10/100/500/2,000/10,000km; same lifetime total as titles, external records excluded.
- [x] Validate reward ownership and part IDs on save; show reward thumbnails, locked milestones and progress in personal emblem editing.
- [x] Complete local actual runtime and browser checks; production verification follows deployment.
- [x] Commit/push and update the6 existing private Drive files, preserving sanitized archives and signed0.3.8.

Local reward verification: full suite1445 checks/80 files passed before the final atomic-rollback case; the added case and affected suites passed31 checks/4 files. Type checks, production Vite build and startup10 passed. Actual Worker320, KV448 and R2compat448 passed with isolated synthetic data. At390px, cards and the160px palette preview fit without horizontal overflow. Two parts recolored, saved and retained after reload; reselecting the same reward retained the palette. No real user uniform changed or native code/APK rebuilt.

Reward release30c91804a2411f9301705959bce348659ac7d757 pushed. Cloudflare deployment50944990072 and verification50944990191 succeeded. Migration0075 applied and Worker compressed upload2717.09KiB. Production personal emblem screen showed all6 distance milestones with loaded108px thumbnails and automatically granted the1km emblem to an already-qualified account; existing saved uniform unchanged. Admin chest catalogue showed all6 newly seeded emblems in the correct tiers, retaining the previous rewards/buffs. Private handoff refresh is the remaining completion step.

Final CI confirmed1446 tests/80 files plus startup10 passed; actual Worker320 and both storage modes448 each passed. Private Drive handoff completed and all6 stable IDs read back with matching size/MD5, unchanged folder and private sharing. Package sourcef8258cd61460017079d313eb2c4768735405317f; ZIP27,694,252bytes/726entries, MD5602d6bd94b836aa583fb031d25064928, SHA256f1326f4d2fd8203983a11e57317a677f89289704b0883d094baa95b5ace92182. All33 previous sanitized records preserved byte-for-byte, with1 new note (34 total). ZIP CRC/entry hashes/secret exclusions and unchanged signed complete0.3.8APK verified. Original SVG/PNG collection available locally in output/reward-emblems/foope-reward-emblems.zip. No paid service, native change, real user uniform save or actual GPS export. Verification servers stopped and responsive override reset. This receipt-only documentation commit needs no identical package rebuild.
# Managed distance rewards and stopped automatic Drive updates (2026-12-22)

Request: let administrators add/change/remove running-distance rewards and thresholds. New instruction: stop automatic handoff Drive updates; preserve existing private files.

- [x] Add editable D1 rules and immutable ownership snapshots; migrate original6 and existing awards.
- [x] Admin screen: emblem/pattern/title, name,0.01–100,000km, published reward-only asset, search, revision guard, soft deletion.
- [x] Player inventory/equipment: thresholds applied to future awards, lower-threshold backfill, earned content/colors retained, exclusive chest/distance collectible titles.
- [x] Update AGENTS/continuation/guide to stop automatic Drive builds/uploads.
- [x] Finish validation, deploy, verify live screen and commit/push.

Local: full1453 tests/80 files passed; type checks passed. Actual isolated Worker334 passed. At390px, administrator added an emblem at0.25km, changed to0.5km, searched/deleted it, then added a0.1km title. Qualified runner received/equipped it; after administrator deletion and reload, the original title and equipment remained. No horizontal overflow; no production data changed. Drive package generation/upload deliberately not performed under the new instruction. Native code unchanged; complete0.3.8 remains valid.

Production build and final type checks passed; on-disk KV449 and R2compat449 passed, including restart persistence. Ordinary uniform saves do not trigger distance grants; grant checks run for selected reward-only assets. UI image lists expand in bounded batches. Release pending.

Initial release26395b82b6ff29ab301d0835b5c29ab34e0b91a6 deployed via50949071325. Production showed the6 original rules, but its reward picker reused the original editor's expired recent-auth proof. Added an admin-only, read-only published-reward metadata endpoint and kept all draft/original/upload guards intact; picker no longer requires unnecessary reauthentication. Regression tests cover missing editor proof, anonymous/member denial and protected source/upload denial (55 focused tests passed). No live reward definition was edited or saved during this check. Final release verification follows.

Resumed2026-12-22 14:56 after automatic-review quota failure. Final actual Worker336 checks and final production build passed. Read-only picker is verified without an editor approval token; original guarded upload/source endpoints still reject that session. Previous complete release26395b8 passed deploy50949071325 and verification50949071405. No Drive package or upload performed. Final picker-fix release pending.

Completed final releasea3285ca23fab3df616c9383ec5e5befa98860f1d: deploy50985732225 and verification50985732242 succeeded. CI1454 tests/80files, startup10, types/build, KV449, R2compat449 and actual Worker336 all passed. Production administrator session opened an original distance rule and loaded all12 published reward thumbnails without a new sign-in; form closed without saving. Fresh player screen retained the original distance milestones and earned1km reward. No live rule, personal uniform or real GPS record was modified for QA. Primary admin tab left on /admin?tab=distance-rewards. No native changes/new APK, and no Drive package/build/upload under the updated instruction. Verification servers were stopped. Receipt-only documentation commit uses[skip ci].
# Production distance reward CRUD verification (2026-12-22)

Request: actually add/change/remove a distance reward in production and verify the player-facing result; discuss whether running trends should remain.

- [x] Verify no existing account qualifies for the high test thresholds; snapshot the6 original rules.
- [x] Through production UI, create1 test emblem at100,000km, change its name/asset/threshold to90,000km, convert it to a title, then soft-delete it.
- [x] Player UI after reload: added card, changed name/distance/image, correct move from uniform rewards to home titles, locked equip controls, removal and return to6 cards.
- [x] Read-only D1 after-check: test definition1/archived1/awards0/active definitions6; all original rule fields byte-for-byte equivalent after JSON normalization.
- [x] Inspect trends without altering consent or feature settings; recommend removing the dedicated menu while preserving personal records. No feature deletion authorized or performed.

See docs/production-distance-rewards-qa-20261222.md. This is live Web/admin/player-screen verification, not an outdoor GPS or Android earning test. Only the explicitly created high-threshold test definition changed in production; no existing rule, real run, outfit or consent setting changed. No application fix or deployment needed. Drive auto-update remains stopped.

# Separate run completion outcomes

- Published dcbe328. Cloudflare deployment 51100120819 and verification 51100120821 succeeded. Production Web map loaded; the local browser connection to the isolated QA server timed out, so no browser run completion or tab-by-tab logins were measured.
- Twelve focused online recovery, native bridge and completion tests passed. Physical Android and emulator UI execution were unavailable for this change.
- In a disposable Worker/D1/KV fixture, five distinct accounts logged in concurrently and each retrieved its authenticated profile. Login responses took 172–173 ms in one local sample. The fixture passed 289 API checks, then the test database and fixture credentials were removed. No test account was created in production.

# Pause running trends after home-PC sync (2026-12-23)

Request: temporarily remove running trends and check home-PC Git updates. Routine release is authorized; automatic Drive updates remain stopped.

- [x] Fetch origin/main and fast-forward d464c9b to aa5b8a3 (application dcbe328 plus release receipt); no conflict or local tracked changes. Preserve the new separate distance/territory completion outcomes.
- [x] Remove player trends/admin passage-area entries and old deep-link access; prevent old settings from restoring the menu.
- [x] Suspend aggregation, new opt-ins and new passage collection; retain withdrawal, running records, steps, anti-cheat, courses, chests and retention cleanup.
- [x] Keep the archived aggregation tests explicitly isolated from the default disabled production configuration; add real-SQL tests for the suspension.
- [x] Complete checks and production release/visual verification. No native changes or APK rebuild. No Drive package generation or upload.

Local verification:1460 tests/81 files plus startup10 passed; both TypeScript checks and production Vite build passed. Real disposable Worker/D1/KV passed341 checks, including disabled statistics, rejected opt-ins and supported consent withdrawal. Default-disabled real-SQL coverage verifies that legacy consents do not collect passages, native steps/anti-cheat survive, and old settings cannot restore the menus. Course and chest suites run with the production-disabled configuration. No production data edited. Production session remains available for post-deployment screen checks.

Released5925af93d3f2761e9716851fd2122110dbf9f859. Deployment51218279666 and verification51218279605 succeeded;0077 applied. CI1460 tests/81 files, startup10, both type checks/build, real KV450/R2compat450 and full Worker341 passed. Production reload confirmed no trends in the player navigation, no passage-area admin entry or trends settings checkbox, and old?tab=trends /?tab=running-places URLs fall back to home/admin summary. Home distance/title display and distance-reward management remain available; no run, reward, uniform or consent was changed for browser QA. No outdoor/physical Android run was performed. Existing signed complete0.3.8 remains applicable, and no temporary viewport override or QA server was left running. Unrelated local files were preserved. This release receipt is documentation-only[skip ci]; automatic Drive updates remain stopped.

# Territory privacy release

- Released 908b4ec. Cloudflare deploy 51346465533 and functional verification 51346465416 succeeded. Migration 0078 stores explicit decisions, grants and symmetric block enforcement on reads. The authenticated map no longer uses the old public ETag or persistent cache.
- Local 1,457 tests passed, including mutual consent, selected recipients, withdrawal, both block directions, stale updates, profile geometry checks, and redaction of hidden attacker identities in new loss notices.
- Production displayed the initial consent dialog and its two choices without saving the account's preference. Eight anonymous API cases returned 401 and no-store without territory geometry. Team-level battle map and separately shared courses or routes retain their respective rules.
