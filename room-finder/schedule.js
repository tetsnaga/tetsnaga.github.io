export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function minutes(value) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Use a valid time in HH:MM format.");
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}
export function clock(value) {
  const h = Math.floor(value / 60) % 24,
    m = value % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}
export function roomSchedule(data, room, day) {
  return data.meetings.filter((m) => m.room === room && m.days.includes(day)).sort((a, b) => a.start - b.start || a.end - b.end);
}
export function gaps(meetings, start = 0, end = 1440) {
  const result = [];
  let cursor = start;
  for (const m of [...meetings].sort((a, b) => a.start - b.start)) {
    if (m.end <= start || m.start >= end) continue;
    if (m.start > cursor) result.push({ start: cursor, end: Math.min(m.start, end) });
    cursor = Math.max(cursor, Math.min(m.end, end));
  }
  if (cursor < end) result.push({ start: cursor, end });
  return result;
}
export function searchRooms(data, { day, start, end, building = "", query = "", availableOnly = true }) {
  if (!DAYS.includes(day) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || start >= end)
    throw new Error("End time must be after start time on the same day.");
  return data.rooms
    .filter((r) => (!building || r.building === building) && r.id.toLowerCase().includes(query.toLowerCase()))
    .map((r) => {
      const meetings = roomSchedule(data, r.id, day);
      const conflicts = meetings.filter((m) => overlaps(m, { start, end }));
      const unknown = (r.unknownTimes || []).some((days) => !days.length || days.includes(day));
      const available = !conflicts.length && !unknown;
      const gap = available ? gaps(meetings).find((g) => g.start <= start && g.end >= end) : null;
      return { ...r, meetings, conflicts, unknown, available, gap };
    })
    .filter((r) => !availableOnly || r.available);
}
export function validateSnapshot(input) {
  if (
    !input ||
    input.version !== 1 ||
    !/^\d{4}[123]$/.test(String(input.term)) ||
    !Array.isArray(input.rooms) ||
    !Array.isArray(input.meetings) ||
    !input.coverage
  )
    throw new Error("This is not a Room Finder schedule export.");
  if (input.rooms.length > 10000 || input.meetings.length > 100000) throw new Error("Schedule file is too large.");
  const rooms = new Map();
  for (const r of input.rooms) {
    if (typeof r.id !== "string" || typeof r.building !== "string" || !r.id || !r.building || r.id.length > 80 || rooms.has(r.id))
      throw new Error("Invalid or duplicate classroom.");
    if (!Array.isArray(r.unknownTimes) || r.unknownTimes.some((ds) => !Array.isArray(ds) || ds.some((d) => !DAYS.includes(d))))
      throw new Error("Invalid room timing information.");
    rooms.set(r.id, r);
  }
  for (const m of input.meetings) {
    if (
      !rooms.has(m.room) ||
      !Array.isArray(m.days) ||
      !m.days.length ||
      m.days.some((d) => !DAYS.includes(d)) ||
      !Number.isInteger(m.start) ||
      !Number.isInteger(m.end) ||
      m.start < 0 ||
      m.end > 1440 ||
      m.start >= m.end ||
      typeof m.course !== "string" ||
      typeof m.section !== "string"
    )
      throw new Error("Invalid class meeting in export.");
  }
  const c = input.coverage;
  if (
    !Number.isInteger(c.totalPrograms) ||
    !Number.isInteger(c.loadedPrograms) ||
    c.totalPrograms < 1 ||
    c.loadedPrograms < 0 ||
    c.loadedPrograms > c.totalPrograms ||
    !Array.isArray(c.failedPrograms) ||
    !Number.isInteger(c.missingLocations) ||
    c.missingLocations < 0 ||
    typeof input.exportedAt !== "string" ||
    !Number.isFinite(Date.parse(input.exportedAt))
  )
    throw new Error("Missing or invalid import coverage.");
  return input;
}
