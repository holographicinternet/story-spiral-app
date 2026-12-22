# Story Spiral

A story passed around a circle of voices. The same page is the web app (GitHub Pages, from the repo root) and the inside of the iPhone app (`ios/`).
Mark is the owner. He works in plain language and approves before anything goes live or to Apple.

`preview/` holds the next version of the web app: change it there first, and copy it to the root only once Mark says yes.

## iPhone app
- Open `ios/StorySpiral.xcodeproj`. SwiftUI + WKWebView. The "Copy the web app" build phase copies the repo root's page into the bundle, so edit the page once, at the root.
- Written without Xcode at hand: **it has never been compiled**. Expect small fixes on the first build.
- Team: set DEVELOPMENT_TEAM to **Infinite Games Inc** (the paid organisation team, not the Personal Team). Bundle id `games.infinite.storyspiral`. Capabilities: Push Notifications, Sign in with Apple.
- Page → app: `webkit.messageHandlers.spiral.postMessage({type, id, ...})`: haptic, share, file, print, apple, push, record.ready/start/stop/cancel, transcribe. App → page: `SpiralNative.reply/open/resumed`.
- **Recordings are written out on the phone** (`Transcriber.swift`, Apple's SpeechAnalyzer/SpeechTranscriber, hence iOS 26+). The iPhone app must never send a recording to OpenAI. Only the words go to the server's narrator, and only if the person said yes. An earlier working draft may be in `~/Documents/Medicine Theater iOS/MedicineTheater/Transcriber.swift`.
- Every part needs words: there is no voice-only.
- `ios/StorySpiral/Assets.xcassets` icon is enlarged from 512 px; use the 1024 px original in `~/Documents/Medicine Theater iOS` if it is there.

## Check on the phone
Sign up with email; Sign in with Apple; start a circle; record 30+ s (also with the screen locked, and with a phone call); play and turn the spiral; share an invite; tap a turn alert; delete the account.

## Before the App Store
- Supabase (project "Story Spiral App", iukykyccmveuwlnnynqk): turn on the Apple provider with client id `games.infinite.storyspiral`; add secrets APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID.
- Apple asks apps with Sign in with Apple to revoke the token when an account is deleted: built 2026-12-22 (`supabase/functions/account`, `app.js`); the server function is not deployed yet. Uses the same key as APNS_KEY.
- Listing text, screenshots and the remaining steps are in `store/` (start with `store/checklist.md`). That folder stays on Mark's Mac, not on GitHub.
- To build the app with the preview page instead of the live one: add `WEB_SOURCE=../preview` to xcodebuild.
- A web address of our own, so invite links open the app directly (universal links).
- A demo account for App Review, with a circle that has a story in it.
- The word filter covers people who said yes to OpenAI; typed words from people who said no rely on reports.

Never commit keys. Never use the old "Medicine Theater Story Spiral" Supabase project from here.
