# Case study: *Who Knows You?*

### A PS1-style avatar that shows you what your apps know about you, without your data ever leaving your computer

> **How to use this file**
> This is raw material for your case study, not the finished piece. Everything in it is true of the app as it stands today.
> Lines marked **✏️ YOUR WORDS** need your own voice, memories or decisions. Lines marked **📸** are places where a screenshot or clip would help.
> Cut whatever doesn't serve your story. A good case study is usually a third of the length of this file.

---

## 0. Quick facts (for the sidebar or header)

| | |
|---|---|
| **Project** | *Who Knows You?* — a local data-literacy toy |
| **Type** | Desktop web app (runs in the browser, served from your own computer) |
| **Role** | ✏️ YOUR WORDS (e.g. "Concept, design and direction; built with an AI coding assistant") |
| **Timeline** | ✏️ YOUR WORDS |
| **Platforms** | Windows today; any machine with Node.js in principle |
| **Stack** | Plain HTML + Canvas 2D, a hand-written software 3D renderer, Node.js (no frameworks, no npm packages), MediaPipe face detection bundled locally |
| **Data sources** | 12: Spotify, Instagram, Hinge, YouTube, Netflix, X, Facebook, LinkedIn, Snapchat, Google, Uber, Apple |
| **Size** | ~23 MB total; the app itself is ~0.24 MB. ~19 MB of the rest is face detection |
| **Internet needed** | None. Not to install, not to run |
| **Code** | ~3,600 lines across 18 files |

---

## 1. The one-line pitch

Every big app lets you download "your data". Almost nobody opens the file, and the few who do find thousands of lines of JSON. *Who Knows You?* turns those exports into something you'd actually look at: **you build a little PlayStation-era version of yourself, drop your exports in, and cards appear around your avatar saying what each company thinks it knows about you.**

**✏️ YOUR WORDS:** Rewrite that in your own voice. What's the sentence you'd say to a friend?

---

## 2. Why I made it (the problem)

### The gap
- Under GDPR and similar laws, people can request their personal data. Spotify, Instagram, Google and the rest all offer an export.
- What arrives is a zip of JSON and CSV files, often hundreds of them, with names like `ads_information/ads_and_topics/ads_viewed.json`.
- The data is technically "yours", but it's unreadable to normal people. Access isn't the same as understanding.

### The tension
- The obvious fix is "upload your exports to our website and we'll analyse them". That asks people to hand their most sensitive data to *yet another* company, which is the exact thing the project is about.
- So the core constraint was set from the start, in the brief's own words:
  > "it will need to run locally without a need to connect to the internet"
  > "it should run locally for security reasons as i want the application to be able to parse through large datasets i also want it to be easy to run so its part of a larger application"

### ✏️ YOUR WORDS
- What made you want to build this? A moment you downloaded your own data? Something you read?
- Who is it for? Yourself, friends, a class, an exhibition, a portfolio?
- What did you want people to *feel* when they used it? (Unsettled? Amused? In control?)

---

## 3. Design principles

These came out of the brief and were held throughout. They're worth stating in the case study because each one explains a later decision.

1. **Nothing leaves the computer.** Not the exports, not the photo, not the results.
2. **Don't read private conversations.** Messages, DMs, chat text and comment text are never opened. The app looks at *what the company recorded about you* (ad interests, watch history, listening time, login locations), not what you said to other people.
3. **Easy to run.** Double-click one file. No installer, no account, no "npm install".
4. **Handle big data.** Real exports can be gigabytes. The app has to cope without freezing or crashing.
5. **Make it fun, not a spreadsheet.** The data is unsettling; the wrapper should be playful so people actually engage.
6. **Original, not a copy.** The retro look is inspired by an era (late-90s 3D games, the late-90s desktop), but uses no real game characters, logos or branding.

**✏️ YOUR WORDS:** Which of these mattered most to you personally, and did any of them cost you something?

---

## 4. The experience, step by step

📸 *A short screen recording of this whole flow is the single most useful asset for the case study.*

### 4.1 Start-up
- The user double-clicks **Start Avatar.cmd**. A small local server starts and the browser opens.
- A **late-90s boot sequence** plays while the data is read:
  1. Black start-up text in the style of an old PC (memory test, "Network: OFF (nothing leaves this PC)", "12 apps found").
  2. A cloudy splash screen: **"Who Knows You 98 — Personal Data Edition"**.
  3. A teal desktop with a grey "Reading your data" window. Each app ticks off as it's finished, with a live record count and a blocky progress bar, while a page icon flies between two folders.
- The progress is **real, not a timer**: the server reports which apps are done and how many records have been read.
- 📸 Three stills: text screen, splash, desktop window mid-read.

**Why a boot screen?** ✏️ YOUR WORDS. (A suggestion: loading big exports takes a moment, and a nostalgic boot sequence turns a wait into part of the joke. It also sets the era before you even see the avatar.)

### 4.2 Build your avatar
- A **PS1-style character editor**: low-resolution 3D (rendered at 320×240 and scaled up), wobbly textures, chunky menus.
- Option groups: head, eyes and brows, mouth, hair, torso, legs, feet, extras and **background**.
- **Use a selfie:** the user can load a photo. Face detection runs *in the browser, on the computer*, finds the face, and wraps it onto the avatar's head. Hair colour is sampled from the photo. The photo is never saved to the app folder.
- **Three backgrounds:**
  - **Room** — a lived-in bedroom.
  - **Sky** — standing on a floor of clouds under a dusk sky.
  - **Beach** — sand, a foamy shoreline, turquoise sea, palm trees, rocks and a distant island.
- 📸 The editor with the menu open; the same avatar in all three backgrounds side by side.

### 4.3 See what they know
- Pressing **Tab** switches to **YOUR DATA**. Insight cards float around the avatar, each linked by a line to a part of the body (music cards near the ears, location cards near the feet, and so on).
- Every card has a short sentence in plain English. Examples from the sample data:
  - *"Spotify logged 234 hours of Mitski. That's your #1."*
  - *"Instagram's ad profile lists 16 interests for you, starting with Skateboarding and Street photography."*
  - *"Spotify keeps you up most: you're on it after midnight on 766 nights. 5 apps have you awake past 12."*
- **"Is this you? Y / N"** — the user can agree or disagree with each card. This turns passive reading into a small act of judgement: *is the company right about me?*
- 📸 The data view on the beach with 8 cards around the avatar.

### 4.4 Choose which cards show
- Pressing **C** (or the **Choose cards** button) opens a **swipeable deck** of every insight.
- Swipe with mouse or touch, scroll, or use the arrow keys. Tap the middle card to switch it between **SHOWN** and **HIDDEN**.
- "Show all" and "Hide all" shortcuts make it easy to start from nothing and pick a favourite few.
- Only shown cards go around the avatar, and the choice is remembered in the browser.
- 📸 The picker with a card stamped HIDDEN.

**Why let people hide cards?** ✏️ YOUR WORDS. (Suggestions: some insights are boring, some are too personal to show a friend over your shoulder, and curating them makes the avatar feel like *your* portrait rather than the company's.)

---

## 5. What the app finds

### 5.1 Per-app readers
Each of the 12 apps has its own small "analyzer" that knows where that company hides things in its export. Across the sample data the app produces **95 cards from about 115,000 records**.

| App | Minimum cards | Kinds of insight |
|---|---|---|
| Spotify | 9 | Top artists by hours, late-night listening, listening habits |
| Hinge | 9 | Match rate (likes sent vs matches), how your activity changed over time |
| YouTube | 9 | Channels watched most, watch patterns |
| X | 8 | Who X thinks you are (age range, gender, languages), interests |
| Facebook | 8 | Apps and sites that report your activity back to Meta |
| Instagram | 7 | Ad interests Instagram has assigned you |
| Netflix | 7 | What you watch most, viewing habits |
| Snapchat | 6 | Profile and interest data |
| Google | 6 | Activity patterns |
| LinkedIn | 5 | How LinkedIn categorises you |
| Uber | 5 | Trips and movement |
| Apple | 5 | Usage data |

### 5.2 Cross-app cards (the interesting part)
The most striking insights come from **joining apps together**, which no single company shows you:

- **Who keeps you up** — which app you're on most after midnight.
- **They all agree you like** — interests several companies independently assigned you.
- **Only one of them thinks** — an interest just one company believes.
- **Profile entries on you** — how many separate things companies have written down about you.
- **Your late-night seasons** — times of year you stayed up late.
- **Trips your apps noticed** — travel spotted from several sources at once.
- **Life events in your data** — moments that show up as changes across apps.
- **What late nights cost** — late-night activity set against other behaviour.
- **Hours they logged**, **Chosen for you**, **Ad load**.

**✏️ YOUR WORDS:** Which card surprised you most when you ran it on your own data? (Only share what you're comfortable sharing. You can describe the *kind* of finding without the detail.)

---

## 6. How it's built

### 6.1 Architecture

```
 ┌──────────────── your computer ─────────────────┐
 │                                                │
 │  data/ (your export zips + folders)            │
 │        │                                       │
 │        ▼                                       │
 │  serve.mjs  (Node, listens on 127.0.0.1 only)  │
 │    ├─ unpacks zips (only .json .csv .js .xml)  │
 │    ├─ runs 12 analyzers in parallel            │
 │    ├─ links.mjs: cross-app insights            │
 │    └─ caches results until files change        │
 │        │  JSON cards (no raw data)             │
 │        ▼                                       │
 │  index.html  (one page, Canvas 2D)             │
 │    ├─ software 3D renderer + avatar editor     │
 │    ├─ face detection (MediaPipe, bundled)      │
 │    └─ cards, picker, boot screen               │
 │                                                │
 └────────────── nothing crosses this line ───────┘
```

- **No framework, no build step, no dependencies to install.** Only Node.js, which ships its own file, zip and HTTP tools.
- **The browser only receives finished cards**, not raw records. The raw exports stay on the server side of the computer.

### 6.2 The renderer
- The 3D is drawn by a **hand-written software rasterizer** on a 2D canvas, not WebGL or a game engine. That made it possible to reproduce PS1 quirks deliberately: low internal resolution, affine texture wobble, chunky pixels, a toggleable "PS1 filter".
- Bodies, clothes and props are built from code: rings of points "lofted" into limbs, boxes for shoes and pockets, grids for floors.
- Clothing detail (creases, seams, faded denim, zips, pockets) is **painted into tiny textures** (64×64), the way games of that era did it, rather than modelled.
- Scene sizes: Sky ≈ 2,500 triangles, Beach ≈ 5,500 triangles, all drawn in software in real time.

### 6.3 Reading big, messy exports
- Exports differ wildly between companies and even between years from the same company. The analyzers accept **10 different date formats** and CSV quirks, and skip broken files instead of crashing.
- Very large single files (over 400 MB) are skipped with a clear message, rather than freezing the machine.
- Zips are unpacked once, only for the file types the analyzers need, then cached. If a zip is removed, its unpacked copy is removed too.
- Results are cached: a first read of all 12 sample exports takes about **1.5 s**; after that, about **0.2 s**.

### 6.4 Privacy and security, in practice
This is worth its own section in the case study, because it's what makes the project credible.

| Risk | What the app does |
|---|---|
| Data sent to the internet | The server only listens on `127.0.0.1`, so other devices can't reach it. The page carries a security policy that blocks it from contacting anything but this computer. |
| Third-party code phoning home | The bundled face-detection library contained usage-logging code that would contact Google. It was patched out, and the security policy blocks it anyway. |
| Private messages being read | Analyzers never open message, DM, chat or comment text. |
| Another website on the same computer poking the app | Every data request must carry a custom header that only the app's own page sends; requests without it are refused. |
| Someone reading raw data through the web server | Data, analyzer and test folders are blocked, including tricks like odd capitalisation, trailing dots, short 8.3 names and alternate data streams. Checked with 19 attack-style paths. |
| Huge or malicious inputs | Oversized requests are cut off; oversized files are skipped. |
| The selfie lingering | The photo is processed in the browser and not stored in the app folder. |

**Verified:** during testing, every one of ~60 network requests went to `localhost`. You can confirm it by turning off Wi-Fi: everything still works.

---

## 7. Process

**✏️ YOUR WORDS** for most of this section; below is the factual skeleton.

### 7.1 Working with an AI coding assistant
The app was built in conversation with an AI coding assistant (Claude Code). Roughly, the split was:
- **You:** the concept, the constraints, the look and feel, reference images, what felt right and what didn't, which features mattered.
- **The assistant:** writing and testing the code, checking things in the browser, explaining trade-offs.

✏️ Reflect honestly: where did directing an AI work well? Where did you have to push back or be very specific? (Reference images for the body shape and backgrounds are a good example of "show, don't tell".)

### 7.2 Iterations worth mentioning
- **The afro.** An early version of the hair didn't read as an afro on a real photo. It was rebuilt as a fuller shape coming down to the jaw, with softer curl texture, and ears hidden underneath.
- **The body.** The first body was stubby (about 5.6 heads tall). Using late-90s 3D game characters as reference, it was rebuilt to about 6.8 heads: smaller head on a thick neck, broad rounded shoulders, a tapered torso, real elbows and calves, clenched fists and chunky sneakers.
- **Backgrounds.** Went from one room to three scenes, picked in the editor.
- **"Data vomit" to curated cards.** ✏️ YOUR WORDS on how the layout of cards around the avatar evolved, and why the picker was added.

### 7.3 Auditing the code
Partway through, the codebase was put through a full audit, the way a senior developer would review code they'd just inherited. Eight fixes came out of it, then a second audit. Highlights:
- A way to read private folders through the web server using unusual path spellings, closed by checking the real file path on disk.
- Six data readers that would crash the whole scan on one broken file, changed to skip the file and carry on.
- Zip unpacking that falsely reported failure on every sample, fixed and covered by a test.
- A failed unzip being marked "done" and never retried, fixed.

One real mistake made during the fixes is worth telling, because it's honest: a bulk-edit script on Windows quietly corrupted six analyzer files. They were rebuilt from the session history and checked line by line, and in the process a **duplicated card** was found and removed (96 → 95 cards). A test now fails if two cards share a title.

### 7.4 Testing
- An automated test (`node test.mjs`) runs the analyzers against sample exports for all 12 apps and checks: date parsing, CSV quirks, broken files, zip handling, a minimum number of cards per app, no duplicate titles, and that the cross-app cards appear.
- Visual parts (the 3D body, backgrounds, boot screen) were checked by eye in the browser with screenshots, not by automated tests.

---

## 8. Constraints and trade-offs

| Decision | Gained | Gave up |
|---|---|---|
| Run fully offline | Trust; no server costs; works anywhere | Can't share results online; no cloud analysis |
| No frameworks or npm packages | Tiny app, nothing to install, nothing to break when packages update | More hand-written code |
| Software renderer instead of WebGL | Exact control of the PS1 look; simple | Lower triangle budget |
| Bundled face detection | Selfie avatars work offline | ~19 MB of the ~23 MB total |
| Don't read messages | Respectful; fewer surprises | Some insights (e.g. who you talk to most) are deliberately off the table |
| Real progress on the boot screen | Honest feedback on big exports | The splash plays for at least ~3.4 s even when data is cached |

**✏️ YOUR WORDS:** Which trade-off was hardest? Would you make it again?

---

## 9. Results

### Numbers you can quote
- 12 apps supported; 95 insight cards from ~115,000 sample records.
- ~1.5 s to read everything the first time, ~0.2 s after.
- ~23 MB total, 0.24 MB of actual app code, zero packages to install.
- 0 network requests leave the computer.

### ✏️ YOUR WORDS: Reactions
- What did people say when they tried it? Any quotes?
- Did anyone change a privacy setting or delete an account afterwards?
- What did *you* learn about your own data?

📸 A photo of someone using it, or a reaction screenshot, if you have one.

---

## 10. Limitations and what's next

Be upfront about these; it makes the case study stronger.

**Known limitations**
- Export formats change. A company can rename a file next year and an analyzer will quietly find less until it's updated.
- Very large single files (over 400 MB) are skipped rather than streamed.
- Messages are deliberately not read, so some well-known "creepy" insights aren't shown.
- The visual parts aren't covered by automated tests.
- Choices in the card picker are saved per browser, not exported.

**Ideas for next steps** (✏️ pick the ones you actually care about)
- Export your avatar plus chosen cards as an image to share (still made on your computer).
- A "how to request your data" guide per app, built in.
- More apps (TikTok, Amazon, WhatsApp metadata only).
- Streaming for huge files.
- Compare two exports from different years: "how their picture of you changed".
- Package as a desktop app so Node.js isn't needed.

---

## 11. Reflection

**✏️ YOUR WORDS** — this is the section readers remember. Prompts:
- What's the one thing you'd tell someone about their own data after building this?
- What surprised you about building it?
- What would you do differently?
- What did you learn about directing an AI to build something with a strong point of view?
- If this is part of a larger application, how does it fit into that bigger picture?

---

## Appendix A: Suggested case study structure

A tight version usually runs:
1. **Hook** — one striking card from the app (§4.3 or §5.2).
2. **Problem** — data access ≠ understanding; uploading it elsewhere defeats the point (§2).
3. **Approach** — local-only, playful, respectful (§3).
4. **The experience** — 4–6 screenshots with one line each (§4).
5. **Under the hood** — architecture diagram + privacy table (§6.1, §6.4).
6. **Process** — 2–3 iterations with before/after (§7.2).
7. **Results and reflection** (§9, §11).

## Appendix B: Screenshot checklist
- [ ] Boot: start-up text screen
- [ ] Boot: "Who Knows You 98" splash
- [ ] Boot: desktop window mid-read
- [ ] Editor with a menu open
- [ ] Same avatar in Room / Sky / Beach
- [ ] Before/after body shape (if you have an old screenshot)
- [ ] Selfie → avatar face (use a photo you're happy to publish)
- [ ] Data view with cards around the avatar
- [ ] Card picker with a HIDDEN card
- [ ] Wi-Fi off, app still running (a nice proof shot)
- [ ] Short screen recording of the whole flow

## Appendix C: Glossary (for non-technical readers)
- **Data export** — the zip a company gives you when you request "your data".
- **Analyzer** — a small program that knows how one company's export is laid out and pulls out meaningful facts.
- **Local server** — a tiny web server running only on your own computer; nothing outside can connect to it.
- **Software renderer** — code that draws 3D graphics pixel by pixel, instead of handing the job to the graphics card.
- **Content Security Policy** — a rule sent with a web page telling the browser which addresses the page may contact.
- **Face detection (MediaPipe)** — an open-source Google library that finds faces in a photo; here it runs entirely on your computer.
