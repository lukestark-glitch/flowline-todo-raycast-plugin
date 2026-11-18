import assert from "node:assert/strict";
import { test } from "node:test";

import {
  authMessage,
  checkApiUrl,
  createPayload,
  deadlineError,
  deadlinePresets,
  estimateOptions,
  initialDeadlineChoice,
  describeError,
  documentPathError,
  fileProblem,
  formatMinutes,
  formatWhen,
  normalizeBaseUrl,
  reopenStatus,
  resolveDeadline,
  savedMessage,
  startByState,
  updatedMessage,
  updatePayload,
  type Course,
  type FormValues,
  type Suggestion,
  type Task,
} from "./core.ts";

const BERLIN = "Europe/Berlin";
// Mittwoch, 4. Nov. 2026, 12:00 in Berlin (Winterzeit, UTC+1)
const NOW = new Date("2026-11-04T11:00:00Z");

function task(fields: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "Blatt 3",
    notes: null,
    status: "inbox",
    course_id: null,
    event_id: null,
    deadline: null,
    estimate_minutes: null,
    start_by: null,
    created_at: "2026-11-01T10:00:00Z",
    completed_at: null,
    parent_id: null,
    ...fields,
  };
}

const AFE: Course = {
  id: 3,
  name: "Automaten, formale Sprachen und Entscheidbarkeit",
  short_name: "AFE",
  color: "#7048E8",
};

const SUGGESTION: Suggestion = {
  course_id: 3,
  course_name: AFE.name,
  short_name: "AFE",
  color: AFE.color,
  event_id: 42,
  event_title: "AFE Übung",
  event_start: "2026-11-04T10:00:00Z",
  event_end: "2026-11-04T11:30:00Z",
  running: true,
};

function form(fields: Partial<FormValues> = {}): FormValues {
  return { title: " Pumping-Lemma ", courseId: "", deadline: null, estimate: "", notes: "", ...fields };
}

// --- Server-Adresse ---------------------------------------------------------------

test("token goes only to https or localhost", () => {
  assert.equal(checkApiUrl("http://localhost:8000"), null);
  assert.equal(checkApiUrl("http://127.0.0.1:8000"), null);
  assert.equal(checkApiUrl("https://flowline.example.com"), null);
  assert.match(checkApiUrl("http://flowline.example.com") ?? "", /https/);
  assert.match(checkApiUrl("http://localhost.evil.example") ?? "", /https/);
  assert.match(checkApiUrl("localhost:8000") ?? "", /https|ungültig/);
  assert.match(checkApiUrl("kein url") ?? "", /ungültig/);
});

// --- Fehler -------------------------------------------------------------------------

test("error detail as text is shown as is", () => {
  assert.equal(describeError(404, { detail: "To-do 7 gibt es nicht" }), "To-do 7 gibt es nicht");
});

test("validation errors name the field", () => {
  const body = { detail: [{ loc: ["body", "estimate_minutes"], msg: "Dauer muss größer als 0 sein." }] };
  assert.equal(describeError(422, body), "estimate_minutes: Dauer muss größer als 0 sein.");
});

test("unknown error body falls back to the status", () => {
  assert.equal(describeError(502, null), "Fehler 502 vom Server");
  assert.equal(describeError(500, "<html>"), "Fehler 500 vom Server");
});

// --- Formular → Anfrage -------------------------------------------------------------

test("suggested course brings its event along", () => {
  assert.deepEqual(createPayload(form({ courseId: "3" }), SUGGESTION), {
    title: "Pumping-Lemma",
    course_id: 3,
    event_id: 42,
  });
});

test("other course drops the event", () => {
  assert.deepEqual(createPayload(form({ courseId: "5" }), SUGGESTION), {
    title: "Pumping-Lemma",
    course_id: 5,
  });
});

test("no course is sent as null so the server does not assign one", () => {
  assert.deepEqual(createPayload(form(), SUGGESTION), { title: "Pumping-Lemma", course_id: null });
});

test("optional fields only when filled", () => {
  const payload = createPayload(
    form({ deadline: new Date("2026-11-06T22:59:00Z"), estimate: "90", notes: "  Aufgabe 2 zuerst " }),
    null,
  );
  assert.deepEqual(payload, {
    title: "Pumping-Lemma",
    course_id: null,
    deadline: "2026-11-06T22:59:00.000Z",
    estimate_minutes: 90,
    notes: "Aufgabe 2 zuerst",
  });
});

// --- Texte --------------------------------------------------------------------------

test("saved message shows the server summary", () => {
  const saved = task({
    course_id: 3,
    status: "open",
    summary: "AFE · Quiz/Test · 30 Min. · fällig morgen 23:59",
  });
  assert.equal(savedMessage(saved, [AFE]), "Gespeichert: AFE · Quiz/Test · 30 Min. · fällig morgen 23:59");
});

test("saved message names the course or the inbox", () => {
  assert.equal(savedMessage(task({ course_id: 3, status: "open" }), [AFE]), "Gespeichert in AFE");
  assert.equal(savedMessage(task(), [AFE]), "In der Inbox gespeichert");
  assert.equal(savedMessage(task({ status: "open" }), [AFE]), "Gespeichert ohne Fach");
});

test("undo of completing goes back like in the web app", () => {
  assert.equal(reopenStatus(task({ course_id: 3, status: "done" })), "open");
  assert.equal(reopenStatus(task({ status: "done" })), "inbox");
});

test("start-by state", () => {
  assert.equal(startByState(task(), NOW), null);
  assert.equal(startByState(task({ start_by: "2026-11-04T10:00:00Z" }), NOW), "overdue");
  assert.equal(startByState(task({ start_by: "2026-11-06T10:00:00Z" }), NOW), "soon");
  assert.equal(startByState(task({ start_by: "2026-11-09T10:00:00Z" }), NOW), "later");
});

test("minutes like the web app", () => {
  assert.equal(formatMinutes(45), "45 Min.");
  assert.equal(formatMinutes(60), "1 Std.");
  assert.equal(formatMinutes(90), "1 Std. 30 Min.");
});

test("dates relative to today in local time", () => {
  assert.equal(formatWhen("2026-11-04T22:59:00Z", NOW, BERLIN), "heute 23:59");
  // 23:30 UTC ist in Berlin schon morgen
  assert.equal(formatWhen("2026-11-04T23:30:00Z", NOW, BERLIN), "morgen 00:30");
  assert.equal(formatWhen("2026-11-03T08:00:00Z", NOW, BERLIN), "gestern 09:00");
  assert.equal(formatWhen("2026-11-06T22:59:00Z", NOW, BERLIN), "Fr, 6. Nov. 23:59");
  assert.equal(formatWhen("2027-03-01T08:00:00Z", NOW, BERLIN), "Mo, 1. März 09:00");
});

// --- Deadline -----------------------------------------------------------------------
// npm test läuft mit TZ=Europe/Berlin, damit „23:59 Ortszeit“ feststeht

test("deadline presets like the web app", () => {
  // Mittwoch, 4. Nov. 2026
  assert.deepEqual(
    deadlinePresets(NOW).map((preset) => preset.title),
    ["Heute 23:59", "Morgen 23:59", "Fr, 6. Nov. 23:59", "Mi, 11. Nov. 23:59"],
  );
  assert.equal(deadlinePresets(NOW)[0].value, "2026-11-04T22:59:00.000Z");
});

test("deadline presets drop duplicates", () => {
  // Donnerstag: morgen ist Freitag
  const thursday = new Date("2026-11-05T11:00:00Z");
  assert.deepEqual(
    deadlinePresets(thursday).map((preset) => preset.title),
    ["Heute 23:59", "Morgen 23:59", "Do, 12. Nov. 23:59"],
  );
});

test("on friday the next friday is a week ahead", () => {
  const friday = new Date("2026-11-06T11:00:00Z");
  assert.deepEqual(
    deadlinePresets(friday).map((preset) => preset.title),
    ["Heute 23:59", "Morgen 23:59", "Fr, 13. Nov. 23:59"],
  );
});

test("deadline choice resolves to a date", () => {
  const custom = new Date("2026-12-01T09:00:00Z");
  assert.equal(resolveDeadline("", custom), null);
  assert.equal(resolveDeadline("custom", custom), custom);
  assert.equal(resolveDeadline("custom", null), null);
  assert.deepEqual(resolveDeadline("2026-11-04T22:59:00.000Z", null), new Date("2026-11-04T22:59:00Z"));
});

test("past deadline is rejected", () => {
  assert.equal(deadlineError(new Date("2026-11-03T10:00:00Z"), NOW), "Liegt in der Vergangenheit");
  assert.equal(deadlineError(new Date("2026-11-05T10:00:00Z"), NOW), undefined);
  assert.equal(deadlineError(null, NOW), undefined);
});

// --- Bearbeiten / Einsortieren --------------------------------------------------------

test("edit sends every field, empty ones as null", () => {
  assert.deepEqual(updatePayload(form({ courseId: "3" })), {
    title: "Pumping-Lemma",
    course_id: 3,
    deadline: null,
    estimate_minutes: null,
    notes: null,
  });
  assert.deepEqual(
    updatePayload(form({ deadline: new Date("2026-11-06T22:59:00Z"), estimate: "45", notes: " x " })),
    {
      title: "Pumping-Lemma",
      course_id: null,
      deadline: "2026-11-06T22:59:00.000Z",
      estimate_minutes: 45,
      notes: "x",
    },
  );
});

test("message after sorting in", () => {
  const before = task();
  assert.equal(updatedMessage(before, task({ course_id: 3, status: "open" }), [AFE]), "Einsortiert in AFE");
  assert.equal(updatedMessage(before, task({ title: "Neu" }), [AFE]), "Gespeichert");
  assert.equal(
    updatedMessage(task({ course_id: 3, status: "open" }), task({ course_id: 3, status: "open" }), [AFE]),
    "Gespeichert",
  );
});

test("existing deadline picks its preset or the date field", () => {
  const presets = deadlinePresets(NOW);
  assert.equal(initialDeadlineChoice(null, presets), "");
  assert.equal(initialDeadlineChoice("2026-11-06T22:59:00Z", presets), presets[2].value);
  assert.equal(initialDeadlineChoice("2026-12-24T12:00:00Z", presets), "custom");
});

test("unusual saved estimate stays selectable", () => {
  assert.deepEqual(estimateOptions(null), [15, 30, 45, 60, 90, 120, 180]);
  assert.deepEqual(estimateOptions(60), [15, 30, 45, 60, 90, 120, 180]);
  assert.deepEqual(estimateOptions(50), [15, 30, 45, 50, 60, 90, 120, 180]);
});

test("authMessage: widerrufener persönlicher Token", () => {
  const message = authMessage(401, { detail: "Nicht angemeldet" }, "adt_abc");
  assert.match(message ?? "", /ungültig oder widerrufen/);
  assert.match(message ?? "", /Einstellungen → Integrationen/);
});

test("authMessage: alter globaler Token und leerer Token", () => {
  assert.match(authMessage(401, null, "x".repeat(40)) ?? "", /persönlichen Token/);
  assert.match(authMessage(401, null, "  ") ?? "", /Kein API-Token/);
});

test("authMessage: 403 mit Grund vom Server, sonst nichts", () => {
  assert.equal(
    authMessage(403, { detail: "E-Mail-Adresse noch nicht bestätigt" }, "adt_abc"),
    "Anmeldung abgelehnt: E-Mail-Adresse noch nicht bestätigt",
  );
  assert.equal(authMessage(404, { detail: "nicht gefunden" }, "adt_abc"), null);
});

test("normalizeBaseUrl: ohne Schrägstrich und ohne /api am Ende", () => {
  const base = "https://flowline.example.com";
  for (const url of [base, `${base}/`, `${base}/api`, `${base}/api/`, ` ${base}/API `]) {
    assert.equal(normalizeBaseUrl(url), base);
  }
  assert.equal(normalizeBaseUrl("http://localhost:8000"), "http://localhost:8000");
});

test("documentPathError: nur absolute Pfade auf PDF-Dateien", () => {
  assert.equal(documentPathError("/Users/x/Mobile Documents/Mathe 1/PDF/Skript.PDF"), null);
  assert.equal(documentPathError(""), "Kein Pfad");
  assert.equal(documentPathError("PDF/Skript.pdf"), "Pfad muss vollständig sein (mit / am Anfang)");
  assert.equal(documentPathError("/Applications/Terminal.app"), "Öffnet nur PDF-Dateien");
  assert.equal(documentPathError("/tmp/run.command"), "Öffnet nur PDF-Dateien");
  assert.equal(documentPathError("/tmp/a\0.pdf"), "Ungültiger Pfad");
});

test("fileProblem: fehlende Angabe, relativer Pfad, Datei fehlt", () => {
  const here = (path: string) => path === "/Users/x/Skript.pdf";
  assert.equal(fileProblem("/Users/x/Skript.pdf", "PDF", here), null);
  assert.equal(fileProblem(null, "Markdown", here), "Keine Markdown-Datei angegeben");
  assert.equal(
    fileProblem("PDF/Skript.pdf", "PDF", here),
    "Pfad unvollständig: Im Fach in Flowline den Ordner mit den Unterlagen eintragen",
  );
  assert.equal(fileProblem("/Users/x/weg.pdf", "PDF", here), "PDF nicht gefunden: /Users/x/weg.pdf");
});
