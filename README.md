# Sparkle Candy Kingdom

A playful Montessori style reading and math game for little learners (about ages 3 to 6). It is one self-contained file, `index.html`, with no build step and no dependencies.

- **Reading Castle:** sounds, I Spy, sandpaper letters, building words, object boxes, reading cards, sight words.
- **Number Garden:** counting, number rods, sandpaper numerals, spindle boxes, even and odd, golden beads, bead snake, adding and taking away.
- **Little Helpers:** matching, pouring, sorting and sequencing.
- Girl, boy and mixed themes (the mix takes alternate pieces from each), emoji or drawn pictures, music and voice (voice starts off), and an option to record your own sounds.
- Tap the trophy for a trophy case plus a parent progress report (accuracy by world and game, time played, streak, and tips on what to play next).
- Progress can be saved under a name and a 4 to 6 digit code (Supabase, see `supabase/`). The database part is self contained: run `supabase/sparkle_remove.sql` to take it all out.
- Payments, promo codes and the Home Screen install help: see `supabase/PAYMENTS_SETUP.md`. The paywall is off until Stripe links are set.

## Play it

Open `index.html` in any modern browser, or visit the GitHub Pages link once it is turned on.

## Notes

- Progress is saved in the browser only (localStorage). Recordings are saved in the browser (IndexedDB) and never uploaded.
- Microphone recording needs a secure page (https or localhost). GitHub Pages is https.
- Sounds are spoken by the device voice, so they are approximate.
