# Story Spiral

A story passed around a circle: each voice records a part, then it passes on.

- The page (`index.html`, `app.js`, ...) is the web app, and is bundled inside the iPhone app.
- `supabase/functions` holds the server functions. No keys live in this repository; the publishable key in `app.js` is meant to be public, and the database rules do the guarding.
- Add `?mock` to the address to try it with a stand-in back end in one browser (`&as=Name` picks a person).
