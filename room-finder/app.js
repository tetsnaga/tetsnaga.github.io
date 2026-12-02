import { DAYS, minutes, clock, roomSchedule, gaps, searchRooms, validateSnapshot } from "./schedule.js";
const $ = (id) => document.getElementById(id);
const escape = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let data = null,
  mode = "find",
  selected = null,
  detailDay = null;
const dayNames = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const today = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/Los_Angeles" }).format(new Date());
$("day").value = today;

function termName(term) {
  return `${{ 1: "Spring", 2: "Summer", 3: "Fall" }[String(term).slice(-1)]} ${String(term).slice(0, 4)}`;
}
function setData(value) {
  data = value;
  selected = null;
  detailDay = null;
  $("query").value = "";
  $("building").innerHTML =
    '<option value="">All buildings</option>' +
    [...new Set(data?.rooms.map((r) => r.building) || [])]
      .sort()
      .map((b) => `<option value="${escape(b)}">${escape(b)}</option>`)
      .join("");
  $("empty").hidden = !!data;
  $("results").hidden = !data;
  $("termLabel").textContent = termName(data.term);
  render();
}
function render() {
  $("formError").textContent = "";
  if (!data) return;
  const c = data.coverage;
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" }).format(
    new Date(data.exportedAt)
  );
  $("notice").className = "notice";
  $("notice").textContent =
    `${c.loadedPrograms}/${c.totalPrograms} programs checked · ${data.rooms.length} rooms · Snapshot ${date}. ${c.loadedPrograms < c.totalPrograms || c.failedPrograms.length ? "Incomplete coverage: some programs failed. Gaps may contain unimported classes. " : ""}${c.missingLocations ? `${c.missingLocations} meetings had no usable location; they could not be checked against rooms. ` : ""}No automatic updates.`;
  let start, end, rooms;
  try {
    start = minutes($("start").value);
    end = minutes($("end").value);
    rooms = searchRooms(data, {
      day: $("day").value,
      start,
      end,
      building: $("building").value,
      query: $("query").value.trim(),
      availableOnly: mode === "find",
    });
  } catch (e) {
    $("formError").textContent = e.message;
    $("rooms").innerHTML = "";
    $("detail").innerHTML = "";
    $("resultTitle").textContent = "Check your time range";
    $("resultSubtitle").textContent = "";
    return;
  }
  $("resultTitle").textContent =
    mode === "find"
      ? `${rooms.length} room${rooms.length === 1 ? "" : "s"} with no listed class`
      : `${rooms.length} classroom${rooms.length === 1 ? "" : "s"}`;
  $("resultSubtitle").textContent =
    `${dayNames[$("day").value]} · ${clock(start)} – ${clock(end)} · ${mode === "find" ? "Fits your whole time window" : "Select a room to explore its schedule"}`;
  if (!rooms.some((r) => r.id === selected)) selected = rooms[0]?.id || null;
  $("rooms").innerHTML = rooms.length
    ? rooms
        .map((r) => {
          const from = 420,
            to = 1320,
            position = (v) => Math.max(0, Math.min(100, ((v - from) / (to - from)) * 100));
          const bars = r.meetings
            .filter((m) => m.end > from && m.start < to)
            .map((m) => `<span class="mini-busy" style="left:${position(m.start)}%;width:${position(m.end) - position(m.start)}%"></span>`)
            .join("");
          const status = r.unknown ? "Unknown times" : r.available ? "No listed class" : "Class scheduled";
          const until = r.unknown
            ? "Some class times are not published"
            : r.available
              ? `Gap until ${r.gap.end === 1440 ? "midnight" : clock(r.gap.end)}`
              : `${r.conflicts.length} class${r.conflicts.length === 1 ? "" : "es"} in your window`;
          return `<button class="room-card" data-room="${escape(r.id)}" aria-pressed="${r.id === selected}"><div class="card-top"><span class="room-name">${escape(r.id)}</span><span class="status ${r.unknown ? "unknown" : r.available ? "" : "taken"}">${status}</span></div><span class="room-building">${escape(r.building)} building</span><p class="free-until">${until}</p><div class="mini-track" aria-hidden="true">${bars}<span class="mini-selection" style="left:${position(start)}%;width:${Math.max(0, position(end) - position(start))}%"></span></div><div class="mini-labels" aria-hidden="true"><span>7 AM</span><span>2 PM</span><span>10 PM</span></div></button>`;
        })
        .join("")
    : `<div class="no-results"><h3>${data.rooms.length ? "No matching rooms" : "No classrooms in this file"}</h3><p>${data.rooms.length ? "Try another time, choose a different building, or browse all classrooms." : "The schedule snapshot contains no classroom locations."}</p></div>`;
  for (const button of $("rooms").querySelectorAll("button[data-room]"))
    button.onclick = () => {
      selected = button.dataset.room;
      detailDay = null;
      render();
    };
  renderDetail();
}
function renderDetail() {
  if (!selected) {
    $("detail").innerHTML =
      '<h2>Make room for focus.</h2><p class="detail-sub">Select a classroom to see its classes and gaps throughout the week.</p>';
    return;
  }
  const day = detailDay || $("day").value,
    room = data.rooms.find((r) => r.id === selected),
    meetings = roomSchedule(data, selected, day);
  const unknown = room.unknownTimes.some((ds) => !ds.length || ds.includes(day));
  const events = [...meetings.map((m) => ({ ...m, free: false })), ...(unknown ? [] : gaps(meetings).map((g) => ({ ...g, free: true })))].sort(
    (a, b) => a.start - b.start
  );
  $("detail").innerHTML =
    `<p class="eyebrow">CLASSROOM SCHEDULE</p><h2>${escape(selected)}</h2><p class="detail-sub">${escape(room.building)} building · Weekly teaching pattern</p><div class="week" aria-label="Schedule day">${DAYS.map((d) => `<button data-day="${d}" class="${d === day ? "selected" : ""}" aria-pressed="${d === day}">${d}</button>`).join("")}</div><div class="detail-day"><span>${dayNames[day]}</span><span>${meetings.length} meetings</span></div>${unknown ? '<p class="notice">Some meeting times are unknown. Gaps cannot be determined.</p>' : ""}<div class="agenda">${events.map((e) => `<div class="agenda-item ${e.free ? "free" : ""}"><span class="time">${clock(e.start)} – ${e.end === 1440 ? "midnight" : clock(e.end)}</span><strong>${e.free ? "No listed class" : escape(e.course)}</strong>${e.free ? "" : `<small>${escape(e.title)}<br>Section ${escape(e.section)}${e.type ? " · " + escape(e.type) : ""}${e.session ? " · Session " + escape(e.session) : ""}</small>`}</div>`).join("")}</div><p class="detail-sub">A schedule gap does not confirm access. Check the room before settling in.</p>`;
  for (const button of $("detail").querySelectorAll("button[data-day]"))
    button.onclick = () => {
      detailDay = button.dataset.day;
      renderDetail();
    };
}

$("searchForm").onsubmit = (e) => {
  e.preventDefault();
  detailDay = null;
  render();
};
for (const id of ["building", "day", "start", "end"])
  $(id).onchange = () => {
    detailDay = null;
    render();
  };
$("query").oninput = render;
function setMode(value) {
  mode = value;
  $("findMode").setAttribute("aria-pressed", value === "find");
  $("browseMode").setAttribute("aria-pressed", value === "browse");
  $("searchForm").querySelector("button[type=submit]").textContent = value === "find" ? "Find a study spot" : "Browse classrooms";
  render();
}
$("findMode").onclick = () => setMode("find");
$("browseMode").onclick = () => setMode("browse");
async function loadSchedule() {
  $("retry").hidden = true;
  $("loadTitle").textContent = "Loading Fall 2026 classrooms…";
  $("loadMessage").textContent = "Finding a little space to focus.";
  try {
    const response = await fetch("./schedule-20263.json");
    if (!response.ok) throw new Error("Schedule unavailable");
    const snapshot = validateSnapshot(await response.json());
    if (String(snapshot.term) !== "20263" || !snapshot.rooms.length) throw new Error("Unexpected schedule");
    setData(snapshot);
  } catch {
    $("loadTitle").textContent = "The schedule could not load.";
    $("loadMessage").textContent = "Check your connection and try again.";
    $("retry").hidden = false;
  }
}
$("retry").onclick = loadSchedule;
loadSchedule();
