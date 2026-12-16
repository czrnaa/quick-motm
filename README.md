# quick-motm

A tiny, mobile-friendly web app for taking meeting minutes on the spot. Tap a button as the room talks, jot a line, and turn it all into clean minutes you can copy, download, or share.

No sign-up, no backend, no build step. It is plain HTML, CSS, and JavaScript.

**Live demo:** https://quick-motm.vercel.app

## Screenshots

| New meeting | Capture |
| --- | --- |
| ![New meeting form with the Client meeting template](docs/screenshots/01-new-meeting.png) | ![Capture screen with topics, capture buttons, and entries](docs/screenshots/02-capture.png) |

| Generated minutes | Mobile view |
| --- | --- |
| ![Generated minutes grouped by topic with export buttons](docs/screenshots/03-minutes.png) | ![Capture screen on a phone-width screen](docs/screenshots/04-mobile-capture.png) |

All screenshots use placeholder sample data.

## Features

- **New meeting** with a title, date and time, client or company, venue, and minute-taker.
- **Templates:** start with the **Client meeting** template, which comes with five topics:
  - Project status and scope
  - Roles and permissions
  - Security
  - QA findings and priorities
  - Timeline and next release
- Or start a **Blank meeting**, which begins with a single General topic.
- **Add topics** during the meeting and switch between them with the topic chips.
- **Capture buttons:** Decision, Action item (with owner and due date), Question (can be marked answered, with an answer), Key fact, Note, and Attendee (name and role or company).
- **Edit or delete** any entry by tapping it.
- **Generate minutes** grouped by topic, with attendees, decisions, notes and key facts, open questions, and a next-steps table (task, owner, due date).
- **Export:** Copy as text, Copy as Markdown, Download .md, or Share (uses the device share sheet when available).
- Works on phones and laptops, supports light and dark mode, and can be added to the home screen.

## Data storage and privacy

Everything you enter is saved only in your browser's `localStorage` on the device and browser you use. Nothing is sent to a server, and there is no account or sync.

That also means:

- Meetings do not appear on other devices or browsers.
- Clearing browser data for the site deletes your meetings.
- Private or incognito windows may not keep data after they close.

Export your minutes (copy, download, or share) when a meeting ends, especially if the notes matter.

## Run it

**Just open it:** download or clone this repo and open `index.html` in your browser.

**Or serve it with any static server**, for example:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Any static host also works, since there is no build step.

## How to export minutes

1. Open the meeting and tap **Generate minutes**.
2. Choose **Copy as text**, **Copy as Markdown**, **Download .md**, or **Share**.
3. Paste or save the minutes wherever you keep them.

## Project structure

```
index.html             Page shell
styles.css             Styles (light and dark)
app.js                 App logic, localStorage, and minutes export
manifest.webmanifest   Web app manifest
favicon.svg            Icon
docs/screenshots/      Screenshots used in this README
```

## Roadmap ideas

- More capture categories, such as Requirement, Risk, Follow-up request, and Bug raised.
- Optional cross-device sync.
- Custom templates with your own topics.

## License

[MIT](LICENSE) © 2026 Czerina Abendanio
