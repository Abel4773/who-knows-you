# Who Knows You?

### A character select screen for your data

![The data view: cards from different apps float around your avatar](figures/01-laptop-data.png)

| | |
|---|---|
| **Role** | Solo project: concept, design, direction and testing, built with an AI coding assistant |
| **Year** | 2025 |
| **Type** | Design engineering · interactive data experience |
| **Platform** | Desktop, fully offline |
| **Sources** | Spotify, Instagram, Hinge, YouTube, Netflix, X, Facebook, LinkedIn, Snapchat, Google, Uber, Apple |

---

## The question

**How much do they actually know about us?**

So much data about us is collected. Would the insights in it be surprising even to the person they're about? Do these companies know more about us than we know about ourselves?

Each app only shows you its own slice. People don't recognise how much it is until all of it is together in one place, and how complete a picture you could get of a person from it.

---

## The problem

Under data protection law, every big platform will give you a copy of your data. In practice, it arrives as a zip of hundreds of JSON and CSV files that nobody reads. **Having access to your data isn't the same as understanding it.**

The obvious fix creates a new problem. A website that says "upload your exports and we'll analyse them" asks people to hand their most sensitive data to yet another company. That's the exact thing the project is asking questions about.

So the brief had two sides:

1. **Make the data readable, and fun.** Fun enough that people would want to screenshot it and post it.
2. **Never take the data anywhere.** Everything stays on the person's own machine.

---

## Design goals

1. **Security first.** The app handles a lot of sensitive information, and everything had to stay in the control of the person. Offline only, completely local, running natively.
2. **Ownership.** Give people a chance to take some ownership of the data they're the subject of, including choosing what they show.
3. **Raise awareness without lecturing.** Ask questions about information security and how much we hand over, but keep it playful.
4. **Make it shareable.** Something people want to take pictures of and post.
5. **Leave room for interpretation.** Show the links between things, not conclusions.

---

## The concept

**Your data as a video game character.**

You build a little late-90s 3D version of yourself, the way you would on a character select screen. Then you drop your exports in, and cards appear around your avatar saying what each company thinks it knows about you.

The look draws on PS1-era games: low-res 3D, wobbly textures, chunky menus and the stat bars from character select screens. That gave me a familiar, playful frame for something that's actually quite unsettling. Here the stat bars show how much each app knows about you.

> 📌 *Moodboard: `references/` (character select screens, editor screens, body proportion references)*

![The avatar editor](figures/03-laptop-editor.png)

---

## Key design decisions

### 1. Put the data on the body, not in a table
**Problem:** The first version laid the cards out in a grid. It read like a dashboard: rigid, and easy to skim past.
**Solution:** The cards now float freely around the avatar, each linked by a line to a part of the body. Music cards sit by the ears and location cards by the feet. It feels less rigid, more freeform, and makes the data feel like it's *about you*.

![Cards floating around the avatar on the beach](figures/02-laptop-beach.png)

### 2. "Is this you?"
**Problem:** Reading a list of facts about yourself is passive.
**Solution:** Every card asks **"Is this you? Y / N"**. Reading turns into judging: is the company actually right about me?

### 3. Link the apps together
**Problem:** Each company only shows you its own slice, so it never looks like much.
**Solution:** The most interesting cards come from **cross-referencing** what you were doing on one platform against what you were doing on another at the same time. You might swipe more when you're listening to certain music. Your purchases might peak at the same time as something else.

This opens questions about correlation and causation. The app deliberately doesn't answer them, but people can try to find their own explanations. That shows how many questions data analysis opens up.

### 4. Let people choose which cards show
**Problem:** Some insights are more personal. They might be the most interesting ones, but you wouldn't want others to see them if you post your avatar.
**Solution:** A swipeable card picker. You flick through every insight and choose what's shown, so people stay in control of what data they showcase.

### 5. Your own face
**Problem:** A generic avatar keeps the data at arm's length.
**Solution:** You can load a selfie, and it's fitted onto the avatar's head, with hair colour taken from the photo. The face detection runs on the computer, and the photo is never stored.

![Fitting a photo onto the avatar's head](figures/04-laptop-face.png)

### 6. A retro boot screen
Reading large exports takes a moment. The boot sequence is an aesthetic choice that turns the wait into part of the world: start-up text (including *"Network: OFF"*), a splash screen, then a late-90s desktop with a "Reading your data" window that ticks off each app as it's read.

![The boot screen while exports are read](figures/05-laptop-boot.png)

### 7. Design for sharing
I wanted people to want to take pictures, screenshot it and post it, so the screens are composed to work as posts.

![Concept: an avatar shared as a post](figures/06-phone-post-links.png)
![Concept: the beach scene shared as a post](figures/07-phone-post-beach.png)

*Concept mockups. The accounts, likes and comments are invented.*

---

## How it's built (briefly)

Each technical choice serves a design goal:

- **Security first:** the app runs as a small local server on the person's own computer. Nothing is uploaded, and it works with Wi-Fi off. The page is blocked from contacting the internet.
- **Respect:** private messages and DMs are never read. The app only looks at what companies recorded *about* you.
- **Ownership:** no account, no installer. Double-click to start, and nothing to install from the internet.
- **The look:** a hand-written software 3D renderer reproduces the PS1 quirks on purpose.

*(Full technical write-up: [CASE_STUDY_technical.md](CASE_STUDY_technical.md))*

---

## Process

I relied heavily on references. I worked through continuous testing and iteration: when something went wrong, I pointed out how and made recommendations for the fix. A picture often worked better than a description.

Iterations included:
- the card layout, from a grid to cards floating around the avatar
- the body proportions, rebuilt against character references
- the hair, reworked after testing on a real photo
- one background becoming three: room, sky and beach

> 📌 *Early system sketch: `references/ref-05.png` (the GUI connected to one analyser per app, each reading its own export folder)*

---

## Trade-offs

**Security over reach.** Keeping everything offline and local means I can't really produce a mobile version, which is where most people are, or a web app version, because it wouldn't be as secure. With this much data, I can't in good conscience encourage people to take it anywhere other than their own machine.

---

## Outcome

- 12 apps supported. The sample data produces 95 insight cards from about 115,000 records.
- It runs entirely offline, and no data leaves the computer.

*Figures shown use invented sample exports, with a story planted across every app so the cross-app links have something to find.*

---

## Next steps

1. **A built-in guide** to requesting your data from each app, step by step.
2. **Wider support**, so more apps work.
3. **Export straight to a post:** take your screen out of the app in the right format for social media.

---

## Reflection

✏️ *Answer one: What's the one thing you'd tell someone about their own data after building this? What surprised you while building it? What would you do differently?*
