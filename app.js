const STORE_KEY = "minutes.v1";
const TAKER = "";
const CLIENT_TOPICS = [
  "Project status and scope",
  "Roles and permissions",
  "Security",
  "QA findings and priorities",
  "Timeline and next release",
];
const KINDS = [
  ["decision", "Decision"],
  ["action", "Action item"],
  ["question", "Question"],
  ["fact", "Key fact"],
  ["note", "Note"],
  ["attendee", "Attendee"],
];
const KIND_LABEL = Object.fromEntries(KINDS);

const state = loadState();
const ui = { draft: null, addingTopic: false };
let doc = null;
let toastTimer = 0;

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (!data || !Array.isArray(data.meetings)) return { meetings: [] };
    return data;
  } catch {
    return { meetings: [] };
  }
}

function persist() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    return true;
  } catch {
    toast("Couldn't save on this phone");
    return false;
  }
}

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function datetimeLocalValue(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function ymd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(n) {
  const date = new Date();
  date.setDate(date.getDate() + n);
  return ymd(date);
}

function nextFriday() {
  const date = new Date();
  const delta = (5 - date.getDay() + 7) % 7;
  date.setDate(date.getDate() + delta);
  return ymd(date);
}

function formatParts(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { date: "—", time: "—", short: "—" };
  return {
    date: new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date),
    time: new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(date),
    short: new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(date),
  };
}

function formatDue(value) {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function slug(title) {
  const clean = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (clean || "minutes").slice(0, 60);
}

function parseRoute() {
  const parts = (location.hash.replace(/^#/, "") || "/").split("/").filter(Boolean);
  if (parts[0] === "new") return { name: "new" };
  if (parts[0] === "m" && parts[1]) {
    return { name: parts[2] === "minutes" ? "minutes" : "capture", id: decodeURIComponent(parts[1]) };
  }
  return { name: "list" };
}

function meetingById(id) {
  return state.meetings.find((meeting) => meeting.id === id) || null;
}

function activeTopic(meeting) {
  return meeting.topics.find((topic) => topic.id === meeting.activeTopicId) || meeting.topics[0] || null;
}

function toast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 1800);
}

function freshDraft(kind, topicId) {
  return {
    id: null,
    kind,
    topicId,
    capturedAt: null,
    body: "",
    assignee: "",
    dueDate: "",
    attendeeName: "",
    attendeeRole: "",
    answer: "",
    answered: false,
  };
}

function readComposerIntoDraft() {
  const form = document.getElementById("composer");
  if (!form || !ui.draft) return;
  const data = new FormData(form);
  ui.draft.body = String(data.get("body") || "");
  ui.draft.assignee = String(data.get("assignee") || "");
  ui.draft.dueDate = String(data.get("dueDate") || "");
  ui.draft.attendeeName = String(data.get("attendeeName") || "");
  ui.draft.attendeeRole = String(data.get("attendeeRole") || "");
  ui.draft.answer = String(data.get("answer") || "");
  ui.draft.answered = data.get("answered") === "on";
}

function attendeeNames(meeting) {
  const names = [];
  for (const entry of meeting.entries) {
    if (entry.kind !== "attendee") continue;
    const name = (entry.attendeeName || entry.body || "").trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function minutesModel(meeting) {
  const when = formatParts(meeting.startsAt);
  const topics = meeting.topics.length ? meeting.topics : [{ id: "", title: "General" }];
  const entries = meeting.entries.slice().sort((a, b) => String(a.capturedAt).localeCompare(String(b.capturedAt)));
  const known = new Set(topics.map((topic) => topic.id));
  const sections = topics.map((topic) => sectionFor(topic.title, entries.filter((entry) => entry.topicId === topic.id)));
  const orphans = entries.filter((entry) => entry.kind !== "attendee" && !known.has(entry.topicId));
  if (orphans.length) sections.push(sectionFor("General", orphans));
  return {
    title: meeting.title || "Meeting",
    date: when.date,
    time: when.time,
    venue: meeting.venue || "—",
    client: meeting.client || "",
    taker: meeting.minuteTaker || TAKER,
    attendees: entries.filter((entry) => entry.kind === "attendee").map((entry) => ({
      name: entry.attendeeName || entry.body || "Unnamed",
      role: entry.attendeeRole || "",
    })),
    sections,
  };
}

function sectionFor(title, entries) {
  const mine = entries.filter((entry) => entry.kind !== "attendee");
  return {
    title,
    facts: mine.filter((entry) => entry.kind === "fact").map((entry) => entry.body),
    notes: mine.filter((entry) => entry.kind === "note").map((entry) => entry.body),
    decisions: mine.filter((entry) => entry.kind === "decision").map((entry) => entry.body),
    openQuestions: mine.filter((entry) => entry.kind === "question" && !entry.answered).map((entry) => entry.body),
    answered: mine.filter((entry) => entry.kind === "question" && entry.answered).map((entry) => ({
      q: entry.body,
      a: entry.answer || "",
    })),
    actions: mine.filter((entry) => entry.kind === "action").map((entry) => ({
      task: entry.body,
      owner: entry.assignee || "—",
      due: formatDue(entry.dueDate),
    })),
  };
}

function sectionEmpty(section) {
  return !section.facts.length && !section.notes.length && !section.decisions.length
    && !section.openQuestions.length && !section.answered.length && !section.actions.length;
}

function minutesText(model) {
  const lines = [
    model.title,
    "",
    `Date: ${model.date}`,
    `Time: ${model.time}`,
    `Venue: ${model.venue}`,
  ];
  if (model.client) lines.push(`Client: ${model.client}`);
  lines.push(`Minute-taker: ${model.taker}`, "", "ATTENDEES");
  if (!model.attendees.length) lines.push("None recorded.");
  for (const person of model.attendees) {
    lines.push(person.role ? `- ${person.name}, ${person.role}` : `- ${person.name}`);
  }
  for (const section of model.sections) {
    lines.push("", section.title.toUpperCase());
    if (sectionEmpty(section)) {
      lines.push("Nothing recorded.");
      continue;
    }
    if (section.facts.length || section.notes.length) {
      lines.push("", "Notes and key facts");
      for (const fact of section.facts) lines.push(`- ${fact}`);
      for (const note of section.notes) lines.push(`- ${note}`);
    }
    if (section.decisions.length) {
      lines.push("", "Decisions");
      for (const item of section.decisions) lines.push(`- ${item}`);
    }
    if (section.openQuestions.length) {
      lines.push("", "Open questions");
      for (const item of section.openQuestions) lines.push(`- ${item}`);
    }
    if (section.answered.length) {
      lines.push("", "Answered questions");
      for (const item of section.answered) {
        lines.push(`- ${item.q}`);
        lines.push(item.a ? `  Answer: ${item.a}` : "  (answered)");
      }
    }
    if (section.actions.length) {
      lines.push("", "Next steps");
      lines.push("Task | Owner | Due");
      for (const item of section.actions) lines.push(`${item.task} | ${item.owner} | ${item.due}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

function mdCell(value) {
  return String(value || "—").replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function minutesMarkdown(model) {
  const lines = [
    `# ${model.title}`,
    "",
    `- **Date:** ${model.date}`,
    `- **Time:** ${model.time}`,
    `- **Venue:** ${model.venue}`,
  ];
  if (model.client) lines.push(`- **Client:** ${model.client}`);
  lines.push(`- **Minute-taker:** ${model.taker}`, "", "## Attendees", "");
  if (!model.attendees.length) lines.push("None recorded.");
  for (const person of model.attendees) {
    lines.push(person.role ? `- ${person.name}, ${person.role}` : `- ${person.name}`);
  }
  for (const section of model.sections) {
    lines.push("", `## ${section.title}`, "");
    if (sectionEmpty(section)) {
      lines.push("Nothing recorded.");
      continue;
    }
    if (section.facts.length || section.notes.length) {
      lines.push("### Notes and key facts", "");
      for (const fact of section.facts) lines.push(`- ${fact}`);
      for (const note of section.notes) lines.push(`- ${note}`);
      lines.push("");
    }
    if (section.decisions.length) {
      lines.push("### Decisions", "");
      for (const item of section.decisions) lines.push(`- ${item}`);
      lines.push("");
    }
    if (section.openQuestions.length) {
      lines.push("### Open questions", "");
      for (const item of section.openQuestions) lines.push(`- ${item}`);
      lines.push("");
    }
    if (section.answered.length) {
      lines.push("### Answered questions", "");
      for (const item of section.answered) {
        lines.push(`- ${item.q}`);
        lines.push(item.a ? `  - Answer: ${item.a}` : "  - (answered)");
      }
      lines.push("");
    }
    if (section.actions.length) {
      lines.push("### Next steps", "", "| Task | Owner | Due |", "| --- | --- | --- |");
      for (const item of section.actions) {
        lines.push(`| ${mdCell(item.task)} | ${mdCell(item.owner)} | ${mdCell(item.due)} |`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

function minutesHtml(model) {
  const attendees = model.attendees.length
    ? `<ul>${model.attendees.map((person) => `<li>${esc(person.role ? `${person.name}, ${person.role}` : person.name)}</li>`).join("")}</ul>`
    : "<p>None recorded.</p>";
  const sections = model.sections.map((section) => {
    if (sectionEmpty(section)) {
      return `<section><h2>${esc(section.title)}</h2><p>Nothing recorded.</p></section>`;
    }
    const notes = [];
    if (section.facts.length || section.notes.length) {
      notes.push(`<h3>Notes and key facts</h3><ul data-section="notes">${
        section.facts.map((item) => `<li>${esc(item)}</li>`).join("")
      }${section.notes.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`);
    }
    if (section.decisions.length) {
      notes.push(`<h3>Decisions</h3><ul data-section="decisions">${section.decisions.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`);
    }
    if (section.openQuestions.length) {
      notes.push(`<h3>Open questions</h3><ul data-section="open">${section.openQuestions.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`);
    }
    if (section.answered.length) {
      notes.push(`<h3>Answered questions</h3><ul data-section="answered">${section.answered.map((item) => `<li>${esc(item.q)}${item.a ? `<br>Answer: ${esc(item.a)}` : " (answered)"}</li>`).join("")}</ul>`);
    }
    if (section.actions.length) {
      notes.push(`<h3>Next steps</h3><table data-section="actions"><thead><tr><th>Task</th><th>Owner</th><th>Due</th></tr></thead><tbody>${
        section.actions.map((item) => `<tr><td>${esc(item.task)}</td><td>${esc(item.owner)}</td><td>${esc(item.due)}</td></tr>`).join("")
      }</tbody></table>`);
    }
    return `<section><h2>${esc(section.title)}</h2>${notes.join("")}</section>`;
  }).join("");
  return `<article class="minutes" data-testid="minutes-doc">
    <p class="quiet">Minutes</p>
    <h1>${esc(model.title)}</h1>
    <p><strong>Date:</strong> ${esc(model.date)}<br>
    <strong>Time:</strong> ${esc(model.time)}<br>
    <strong>Venue:</strong> ${esc(model.venue)}<br>
    ${model.client ? `<strong>Client:</strong> ${esc(model.client)}<br>` : ""}
    <strong>Minute-taker:</strong> ${esc(model.taker)}</p>
    <h2>Attendees</h2>
    ${attendees}
    ${sections}
  </article>`;
}

function entryLine(entry) {
  if (entry.kind === "attendee") {
    const name = entry.attendeeName || entry.body || "Unnamed";
    return entry.attendeeRole ? `${name} — ${entry.attendeeRole}` : name;
  }
  return entry.body || "";
}

function renderList() {
  doc = null;
  const cards = state.meetings.slice().reverse().map((meeting) => {
    const when = formatParts(meeting.startsAt);
    const bits = [when.short, when.time, meeting.client, meeting.venue].filter(Boolean);
    return `<a class="meeting" href="#/m/${esc(meeting.id)}">
      <h2>${esc(meeting.title)}</h2>
      <p class="quiet">${esc(bits.join(" · "))}</p>
      <p class="quiet">${meeting.entries.length} ${meeting.entries.length === 1 ? "entry" : "entries"}</p>
    </a>`;
  }).join("");
  return `<header class="pad-top"><h1>Minutes</h1>
    <p class="lede">Capture the room, then leave with clean minutes.</p></header>
    <p class="banner">Saved on this phone. Copy or download the minutes before you leave.</p>
    <p><a class="primary linkbtn" data-testid="new-meeting" href="#/new">New meeting</a></p>
    <div class="pad-top">${cards || `<p class="empty">No meetings yet.</p>`}</div>`;
}

function renderNew() {
  doc = null;
  const now = datetimeLocalValue(new Date());
  const topics = CLIENT_TOPICS.map((topic) => esc(topic)).join("; ");
  return `<header class="top"><a class="back" href="#/">Back</a><h1>New meeting</h1></header>
    <form id="meeting-form" class="stack">
      <label>Title <input data-testid="field-title" name="title" required maxlength="200" value="Client meeting"></label>
      <label>When <input data-testid="field-when" type="datetime-local" name="when" required value="${now}"></label>
      <label>Client / company <input data-testid="field-client" name="client" maxlength="200" autocomplete="organization"></label>
      <label>Venue <input data-testid="field-venue" name="venue" maxlength="200"></label>
      <label>Minute-taker <input data-testid="field-taker" name="taker" maxlength="200" value="${esc(TAKER)}" placeholder="Your name"></label>
      <div class="stack">
        <label class="choice"><input data-testid="template-client" type="radio" name="template" value="client" checked> <span><strong>Client meeting</strong><small>${topics}</small></span></label>
        <label class="choice"><input data-testid="template-blank" type="radio" name="template" value="blank"> <span><strong>Blank meeting</strong><small>Starts with a General topic.</small></span></label>
      </div>
      <button class="primary" data-testid="start-meeting" type="submit">Start meeting</button>
    </form>`;
}

function renderCapture(meeting) {
  doc = null;
  const topic = activeTopic(meeting);
  const chips = meeting.topics.map((item) => `<button type="button" data-testid="topic" data-act="topic" data-id="${esc(item.id)}" aria-pressed="${item.id === meeting.activeTopicId ? "true" : "false"}">${esc(item.title)}</button>`).join("");
  const add = ui.addingTopic
    ? `<form id="topic-form"><input data-testid="topic-input" data-focus="1" name="title" maxlength="200" placeholder="New topic" required enterkeyhint="done"></form>`
    : `<button type="button" data-testid="add-topic" data-act="add-topic">Add topic</button>`;
  const kinds = KINDS.map(([kind, label]) => `<button type="button" class="kind" data-testid="kind-${kind}" data-kind="${kind}" data-act="compose" data-kind-name="${kind}">${label}</button>`).join("");
  const feed = meeting.entries.slice().sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt))).map((entry) => {
    const when = formatParts(entry.capturedAt);
    const topicTitle = meeting.topics.find((item) => item.id === entry.topicId)?.title || "General";
    const extra = entry.kind === "action"
      ? [entry.assignee, entry.dueDate ? formatDue(entry.dueDate) : ""].filter(Boolean).join(" · ")
      : "";
    const answer = entry.kind === "question" && entry.answered
      ? `<p class="quiet">${entry.answer ? `Answer: ${esc(entry.answer)}` : "Answered"}</p>`
      : "";
    const toggle = entry.kind === "question"
      ? `<button type="button" data-testid="mark-answered" data-act="toggle-answered" data-id="${esc(entry.id)}">${entry.answered ? "Reopen" : "Mark answered"}</button>`
      : "";
    return `<article class="card${entry.answered ? " answered" : ""}" data-testid="entry" data-kind="${esc(entry.kind)}" data-act="edit" data-id="${esc(entry.id)}">
      <header><span class="pill">${esc(KIND_LABEL[entry.kind] || "Note")} · ${esc(when.time)}</span>
        <button type="button" class="ghost danger" data-testid="delete-entry" data-act="delete-entry" data-id="${esc(entry.id)}">Delete</button></header>
      <p>${esc(entryLine(entry))}</p>
      <p class="quiet">${esc([topicTitle, extra].filter(Boolean).join(" · "))}</p>
      ${answer}
      ${toggle}
    </article>`;
  }).join("");
  return `<header class="top">
      <a class="back" href="#/">Back</a>
      <h1>${esc(meeting.title)}</h1>
      <a class="primary linkbtn" data-testid="open-minutes" href="#/m/${esc(meeting.id)}/minutes">Generate minutes</a>
    </header>
    <p class="quiet">${esc([meeting.client, meeting.venue].filter(Boolean).join(" · "))}</p>
    <div class="split">
      <section>
        <div class="topics" data-testid="topics">${chips}${add}</div>
        <p class="quiet">Under <strong>${esc(topic ? topic.title : "General")}</strong></p>
        <div class="kinds">${kinds}</div>
        ${ui.draft ? renderComposer(meeting) : ""}
      </section>
      <section class="feed" data-testid="feed">${feed || `<p class="empty">Nothing yet. Tap a button as the room talks.</p>`}</section>
    </div>
    ${ui.draft ? `<button type="button" class="backdrop" data-act="cancel-draft" aria-label="Close"></button>` : ""}`;
}

function renderComposer(meeting) {
  const draft = ui.draft;
  const label = KIND_LABEL[draft.kind] || "Note";
  const names = attendeeNames(meeting);
  let fields = "";
  if (draft.kind === "attendee") {
    fields = `<label>Name <input data-testid="composer-attendee-name" data-focus="1" name="attendeeName" maxlength="200" required enterkeyhint="next" value="${esc(draft.attendeeName)}"></label>
      <label>Role / company <input data-testid="composer-attendee-role" name="attendeeRole" maxlength="200" enterkeyhint="done" value="${esc(draft.attendeeRole)}"></label>`;
  } else {
    fields = `<label>${esc(label)} <input data-testid="composer-body" data-focus="1" name="body" maxlength="4000" required enterkeyhint="done" placeholder="Type it, then Enter" value="${esc(draft.body)}"></label>`;
  }
  if (draft.kind === "action") {
    const chips = names.map((name) => `<button type="button" class="chip" data-testid="owner-chip" data-act="owner" data-name="${esc(name)}">${esc(name)}</button>`).join("");
    const today = addDays(0);
    fields += `<label>Owner <input data-testid="composer-assignee" name="assignee" maxlength="200" value="${esc(draft.assignee)}" placeholder="Optional"></label>
      <div class="chips">${chips}</div>
      <label>Due date <input data-testid="composer-due" type="date" name="dueDate" value="${esc(draft.dueDate)}"></label>
      <div class="chips">
        <button type="button" class="chip" data-testid="due-today" data-act="due" data-date="${today}">Today</button>
        <button type="button" class="chip" data-act="due" data-date="${addDays(1)}">Tomorrow</button>
        <button type="button" class="chip" data-act="due" data-date="${nextFriday()}">Friday</button>
        <button type="button" class="chip" data-act="due" data-date="${addDays(7)}">Next week</button>
      </div>`;
  }
  if (draft.kind === "question") {
    fields += `<label class="check"><input data-testid="composer-answered" type="checkbox" name="answered" ${draft.answered ? "checked" : ""}> Answered</label>
      <label>Answer <input data-testid="composer-answer" name="answer" maxlength="2000" value="${esc(draft.answer)}" placeholder="Optional"></label>`;
  }
  return `<form id="composer" class="composer" data-testid="composer">
    <h2>${esc(draft.id ? "Edit" : "Add")} ${esc(label)}</h2>
    ${fields}
    <button class="primary" data-testid="composer-save" type="submit">Save</button>
    <button class="secondary" type="button" data-act="cancel-draft">Cancel</button>
  </form>`;
}

function renderMinutes(meeting) {
  const model = minutesModel(meeting);
  const day = ymd(new Date(meeting.startsAt));
  doc = {
    title: model.title,
    text: minutesText(model),
    md: minutesMarkdown(model),
    filename: `${slug(model.title)}-${day}.md`,
  };
  return `<header class="top">
      <a class="back" href="#/m/${esc(meeting.id)}">Back</a>
      <h1>Minutes</h1>
    </header>
    ${minutesHtml(model)}
    <div class="actions">
      <button type="button" class="secondary" data-testid="copy-text" data-act="copy-text">Copy as text</button>
      <button type="button" class="secondary" data-testid="copy-markdown" data-act="copy-markdown">Copy as Markdown</button>
      <button type="button" class="secondary" data-testid="download-md" data-act="download-md">Download .md</button>
      <button type="button" class="primary" data-testid="share-minutes" data-act="share">Share</button>
    </div>`;
}

function renderMissing() {
  doc = null;
  return `<header class="pad-top"><h1>Meeting not found</h1><p><a href="#/">Back to meetings</a></p></header>`;
}

function render() {
  const route = parseRoute();
  const app = document.getElementById("app");
  let html = "";
  let title = "Minutes";
  if (route.name === "new") html = renderNew();
  else if (route.name === "list") html = renderList();
  else {
    const meeting = meetingById(route.id);
    if (!meeting) html = renderMissing();
    else if (route.name === "minutes") {
      html = renderMinutes(meeting);
      title = `${meeting.title} · Minutes`;
    } else {
      html = renderCapture(meeting);
      title = meeting.title;
    }
  }
  app.innerHTML = html;
  document.title = title;
  const currentTopic = app.querySelector('.topics button[aria-pressed="true"]');
  if (currentTopic) currentTopic.scrollIntoView({ inline: "center", block: "nearest" });
  const focus = app.querySelector("[data-focus]");
  if (focus) focus.focus();
}

function openCompose(kind) {
  const route = parseRoute();
  const meeting = meetingById(route.id);
  if (!meeting || !KIND_LABEL[kind]) return;
  const topic = activeTopic(meeting);
  ui.addingTopic = false;
  ui.draft = freshDraft(kind, topic ? topic.id : "");
  render();
}

function saveDraft(form) {
  const route = parseRoute();
  const meeting = meetingById(route.id);
  const draft = ui.draft;
  if (!meeting || !draft) return;
  const data = new FormData(form);
  const body = String(data.get("body") || "").trim();
  const attendeeName = String(data.get("attendeeName") || "").trim();
  const attendeeRole = String(data.get("attendeeRole") || "").trim();
  if (draft.kind === "attendee" && !attendeeName) return;
  if (draft.kind !== "attendee" && !body) return;
  const due = String(data.get("dueDate") || "");
  const now = new Date().toISOString();
  const entry = {
    id: draft.id || uid(),
    topicId: draft.topicId || (activeTopic(meeting)?.id ?? ""),
    kind: draft.kind,
    body: draft.kind === "attendee" ? attendeeName : body,
    assignee: String(data.get("assignee") || "").trim(),
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : "",
    attendeeName,
    attendeeRole,
    answered: draft.kind === "question" && data.get("answered") === "on",
    answer: String(data.get("answer") || "").trim(),
    capturedAt: draft.capturedAt || now,
  };
  const index = meeting.entries.findIndex((item) => item.id === entry.id);
  if (index >= 0) meeting.entries[index] = entry;
  else meeting.entries.push(entry);
  ui.draft = null;
  persist();
  render();
}

function createMeeting(form) {
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  if (!title) return;
  const template = String(data.get("template") || "client");
  const titles = template === "client" ? CLIENT_TOPICS : ["General"];
  const topics = titles.map((item) => ({ id: uid(), title: item }));
  const whenRaw = String(data.get("when") || "");
  const when = new Date(whenRaw);
  const meeting = {
    id: uid(),
    title,
    startsAt: Number.isNaN(when.getTime()) ? new Date().toISOString() : when.toISOString(),
    client: String(data.get("client") || "").trim(),
    venue: String(data.get("venue") || "").trim(),
    minuteTaker: String(data.get("taker") || "").trim() || TAKER,
    activeTopicId: topics[0].id,
    topics,
    entries: [],
    createdAt: new Date().toISOString(),
  };
  state.meetings.push(meeting);
  persist();
  ui.draft = null;
  location.hash = `#/m/${meeting.id}`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  toast("Copied");
}

function downloadMd() {
  if (!doc) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([doc.md], { type: "text/markdown" }));
  link.download = doc.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  toast("Downloaded");
}

async function shareDoc() {
  if (!doc) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: doc.title, text: doc.md });
    } catch (error) {
      if (!error || error.name !== "AbortError") toast("Couldn't share");
    }
    return;
  }
  await copyText(doc.md);
  toast("Copied — sharing isn't available here");
}

document.addEventListener("click", (event) => {
  const el = event.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const route = parseRoute();
  const meeting = route.id ? meetingById(route.id) : null;
  if (act === "compose") {
    openCompose(el.dataset.kindName || el.dataset.kind);
    return;
  }
  if (act === "cancel-draft") {
    ui.draft = null;
    render();
    return;
  }
  if (act === "add-topic") {
    readComposerIntoDraft();
    ui.addingTopic = true;
    render();
    return;
  }
  if (act === "topic" && meeting) {
    readComposerIntoDraft();
    meeting.activeTopicId = el.dataset.id;
    persist();
    render();
    return;
  }
  if (act === "owner") {
    const input = document.querySelector("[data-testid=composer-assignee]");
    if (input) input.value = el.dataset.name || "";
    return;
  }
  if (act === "due") {
    const input = document.querySelector("[data-testid=composer-due]");
    if (input) input.value = el.dataset.date || "";
    return;
  }
  if (act === "edit" && meeting) {
    if (event.target.closest("button")) return;
    const entry = meeting.entries.find((item) => item.id === el.dataset.id);
    if (!entry) return;
    ui.addingTopic = false;
    ui.draft = { ...entry };
    render();
    return;
  }
  if (act === "delete-entry" && meeting) {
    event.stopPropagation();
    if (!confirm("Delete this entry?")) return;
    meeting.entries = meeting.entries.filter((item) => item.id !== el.dataset.id);
    if (ui.draft && ui.draft.id === el.dataset.id) ui.draft = null;
    persist();
    render();
    return;
  }
  if (act === "toggle-answered" && meeting) {
    const entry = meeting.entries.find((item) => item.id === el.dataset.id);
    if (!entry) return;
    entry.answered = !entry.answered;
    persist();
    render();
    return;
  }
  if (act === "copy-text" && doc) copyText(doc.text);
  if (act === "copy-markdown" && doc) copyText(doc.md);
  if (act === "download-md") downloadMd();
  if (act === "share") shareDoc();
});

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === "meeting-form") {
    event.preventDefault();
    createMeeting(form);
    return;
  }
  if (form.id === "composer") {
    event.preventDefault();
    saveDraft(form);
    return;
  }
  if (form.id === "topic-form") {
    event.preventDefault();
    const route = parseRoute();
    const meeting = meetingById(route.id);
    const title = String(new FormData(form).get("title") || "").trim();
    if (!meeting || !title) return;
    const topic = { id: uid(), title };
    meeting.topics.push(topic);
    meeting.activeTopicId = topic.id;
    ui.addingTopic = false;
    persist();
    render();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || !target.form) return;
  if (target.form.id === "meeting-form") {
    event.preventDefault();
    const inputs = [...target.form.querySelectorAll("input")].filter((input) => input.type !== "radio");
    const index = inputs.indexOf(target);
    if (inputs[index + 1]) inputs[index + 1].focus();
    else target.form.requestSubmit();
    return;
  }
  if (target.form.id === "composer" && target.name === "attendeeName") {
    event.preventDefault();
    target.form.querySelector("[name=attendeeRole]")?.focus();
    return;
  }
  if (target.form.id === "composer" || target.form.id === "topic-form") {
    event.preventDefault();
    target.form.requestSubmit();
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || target.name !== "template") return;
  const title = document.querySelector("[data-testid=field-title]");
  if (!title) return;
  if (target.value === "client" && !title.value.trim()) title.value = "Client meeting";
  if (target.value === "blank" && title.value.trim() === "Client meeting") title.value = "";
});

window.addEventListener("hashchange", () => {
  ui.draft = null;
  ui.addingTopic = false;
  render();
});

render();
