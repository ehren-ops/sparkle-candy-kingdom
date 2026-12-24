# Sparkle Candy Kingdom

A playful Montessori style reading and math game for little learners (about ages 3 to 6). It is one self-contained file, `index.html`, with no build step and no dependencies.

- **Reading Castle:** sounds, I Spy, sandpaper letters, building words, object boxes, reading cards, sight words.
- **Number Garden:** counting, number rods, sandpaper numerals, spindle boxes, even and odd, golden beads, bead snake, adding and taking away.
- **Little Helpers:** matching, pouring, sorting and sequencing.
- Girl, boy and mixed themes (the mix takes alternate pieces from each), emoji or drawn pictures, music and voice (voice starts off), and an option to record your own sounds.
- Each finished round earns a star (two with no mistakes). Stars build a castle or base piece by piece, and perfect rounds earn Bronze, Silver and Gold skill badges per game. Tap the trophy for the trophy case plus a parent progress report (accuracy by world and game, time played, streak, and tips on what to play next).
- Progress is saved under a parent account: an email and a password of 8 to 72 characters (Supabase, see `supabase/`). The email is stored in `sparkle.players.name_key` and the bcrypt hash in `code_hash`, so a later move to Supabase Auth can copy the hashes as they are. Password reset by email needs the new Supabase account (see `supabase/PAYMENTS_SETUP.md`). The database part is self contained: run `supabase/sparkle_remove.sql` to take it all out.
- Payments, promo codes and the Home Screen install help: see `supabase/PAYMENTS_SETUP.md`. The paywall is off until Stripe links are set.

## Play it

Open `index.html` in any modern browser, or visit the GitHub Pages link once it is turned on.

## Notes

- Progress is saved in the browser only (localStorage). Recordings are saved in the browser (IndexedDB) and never uploaded.
- Microphone recording needs a secure page (https or localhost). GitHub Pages is https.
- Sounds are spoken by the device voice, so they are approximate.
- Legal: `terms.html` and `privacy.html` (parent managed accounts, COPPA minded). Fill in the business name, email, address and state once in `legal.js`. If you change the wording in a way that needs fresh consent, change `version` in `legal.js` and `LEGAL_V` in `index.html` so parents are asked again. A parent gate (a times table question) guards the profile, plan and delete screens. `supabase/sparkle_delete.sql` lets a parent delete the family profile. `supabase/sparkle_sync_limits.sql` (run last) adds per kid saving with a safe merge (progress only grows, so two devices never overwrite each other), limits on tries per IP address, a daily purge of profiles idle for 24 months with no plan, and the key store for the `sparkle-token` Edge Function. That function signs a 7 day access token (ES256) after checking the name and code; the page checks it with the public key in `index.html` (`PUBKEY`). To rotate the key, delete the row in `sparkle.keys`, call the function once with GET, and paste the new public key into `PUBKEY`.
- Fonts are hosted in `fonts/` (SIL Open Font License), so the game contacts no third party except Supabase and Stripe.

## Auto stop

Settings has an Auto stop slider, 0 to 30 minutes in 5 minute steps. 0 is off. Closing Settings with a new time asks "Start a 15 minute timer?". Once started it is locked, even after a reload: the slider is hidden and "Grown-ups: change time" asks the multiplication question first. When time is up the game shows an "All done for today!" screen and stays locked until a grown-up answers under "Grown-ups: more time", or an hour has passed.

## Clear pictures

If an emoji could be misread or does not suit a young child (zipper face, hugging face, peach, sweat drops, tap with a no-drinking style sign), the word uses its drawing in both picture styles. No medicine words.

Taken from Little Monster Manor. In Sound Stars and I Spy the word sits under each picture, and Spell Magic shows a short meaning such as "cap: a hat with a brim". Gardens 1 and 2 always show it. Gardens 3 to 5 show it only for pictures that could be called something else. Look-alike pairs never appear together.

## Calm mode

A switch in Settings for play with less reward. It turns off the sparkles, fireworks, music, spoken praise, prize pop-ups, star counter and badge notices, keeps backgrounds still, and shows plain progress dots. A finished round just says how many were right on the first try. Progress, stars and castle pieces are still saved and show in the trophy case.


## Quiet mode

Settings, Play style: Full, Calm, Quiet. Quiet includes everything Calm turns off, and also removes all motion, reward sounds, the wrong-answer buzzer and hearts, and uses a plain background. A finished round lists what was practiced and adds one flower for the day (same every time, no surprises). Menu is the main button, and every third round suggests stopping.
## Older iPads and iPhones

`legacy.js` loads first and checks the browser. If it lacks `clamp()`, flex gap, `:has()`, Pointer Events or `ResizeObserver` (for example iOS 12), it switches on an old-browser mode: it rewrites the CSS into plain pixel values, adds the missing pieces, and maps pointer events to touch. Voice recording is hidden there because those browsers have no MediaRecorder. Preview on any device with `?legacy=1` (or `?legacy=2` to also emulate flex gap), and turn it off with `?legacy=0`. Not yet confirmed on a real iOS 12 device.

## Offline

`sw.js` saves the whole game on the device on first load and opens from that copy, then loads the newest copy from the network whenever there is a connection (the saved copy opens only when offline or slower than 4 seconds), so a release appears on the next visit. Bump `CACHE` in `sw.js` when you add or rename files or want old copies dropped. Calls to Supabase and Stripe are never cached.

## Pictures

Every picture now uses one look (Style A: thin plum outline, small white highlights). They all live in `art-extra.js` (about 200 drawings, plain shapes; `index.html` adds the outline and overrides the older shapes still left in `ART`). To add a picture, add it to `art-extra.js`, map its emoji in `E2A` (or use `svg:name` in a word list when no emoji exists), and bump `CACHE` in `sw.js`. With drawn pictures on, a word or sound only appears if it has a drawing; with emoji on, words with no emoji show the drawing instead. Three letter words: 75 (was 56), all with drawings.

## Voices and sound

Recorded voices are in snd/: voice-girl.mp3 (a warm princess, also used by Mix) and voice-boy.mp3 (dad). Settings, Voice turns them on. Lines were made with ElevenLabs; the short picture meanings with Kokoro (Apache 2.0). Sentences are put together from recorded pieces, with the device voice as a fallback for anything new. Music and effects are public domain or CC0.
