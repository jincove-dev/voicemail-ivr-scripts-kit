import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateDataset, renderVertical } from "../scripts/ivr-kit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_PATH = path.join(ROOT, "data", "vertical-scripts.json");
const CLI_PATH = path.join(ROOT, "scripts", "ivr-kit.mjs");
const dataset = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));

test("default dataset contains all 6 US SMB verticals and validates cleanly", () => {
  const expected = ["hvac", "plumbing", "roofing", "dental", "property-management", "electrician"];
  const actual = dataset.verticals.map((v) => v.slug);
  for (const slug of expected) {
    assert.ok(actual.includes(slug), `Missing vertical: ${slug}`);
  }
  const report = validateDataset(dataset);
  assert.equal(report.ok, true, `Validation errors: ${report.errors.join("; ")}`);
});

test("safety-critical verticals include 911 guardrails and dental warns on PHI", () => {
  for (const slug of ["hvac", "plumbing", "roofing", "dental", "property-management", "electrician"]) {
    const v = dataset.verticals.find((x) => x.slug === slug);
    assert.match(v.greeting, /\b911\b/, `${slug} greeting missing 911`);
    assert.equal(v.escalationMatrix.P0.slaMinutes, 0, `${slug} P0 SLA must be 0`);
  }
  const dental = dataset.verticals.find((x) => x.slug === "dental");
  assert.match(dental.greeting.toLowerCase(), /medical history/);
  assert.ok(dental.forbiddenCollectionFields.includes("full_medical_history"));
});

test("renderVertical substitutes company, phone, hours, and after-hours fee cleanly", () => {
  const output = renderVertical(dataset, "hvac", {
    company: "Northstar HVAC",
    phone: "555-0192",
    hours: "Mon-Fri 7am-6pm",
    afterHoursFee: "$165",
  });
  assert.match(output, /Northstar HVAC/);
  assert.match(output, /555-0192/);
  assert.match(output, /Mon-Fri 7am-6pm/);
  assert.match(output, /\$165/);
  assert.doesNotMatch(output, /\{\{[A-Z0-9_]+\}\}/);
});

test("validateDataset rejects missing safety disclaimer and overlong greetings", () => {
  const broken = structuredClone(dataset);
  broken.verticals[0].greeting = "Hello please leave a message after the tone. ".repeat(30);
  const report = validateDataset(broken);
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.includes("exceeds")));
  assert.ok(report.errors.some((e) => e.includes("911")));
});

test("CLI exits non-zero on invalid file and zero on validate/list", () => {
  const okRun = spawnSync(process.execPath, [CLI_PATH, "validate", "--json"], { encoding: "utf8" });
  assert.equal(okRun.status, 0);
  const parsed = JSON.parse(okRun.stdout);
  assert.equal(parsed.ok, true);

  const tmpFile = path.join(os.tmpdir(), `ivr-kit-bad-${Date.now()}.json`);
  fs.writeFileSync(tmpFile, JSON.stringify({ schemaVersion: "1.0.0", verticals: [] }));
  try {
    const badRun = spawnSync(process.execPath, [CLI_PATH, "validate", "--file", tmpFile], { encoding: "utf8" });
    assert.notEqual(badRun.status, 0);
  } finally {
    fs.unlinkSync(tmpFile);
  }
});
