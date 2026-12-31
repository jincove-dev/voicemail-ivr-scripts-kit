#!/usr/bin/env node
/**
 * Zero-dependency CLI validator and renderer for US local-service SMB
 * voicemail scripts, IVR phone trees, and 3-tier escalation guardrails.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_PATH = path.resolve(__dirname, "..", "data", "vertical-scripts.json");

const REQUIRED_TOP_KEYS = ["schemaVersion", "spokenRateWpm", "maxGreetingSeconds", "verticals"];
const REQUIRED_VERTICAL_KEYS = [
  "slug",
  "name",
  "intentTags",
  "complianceTags",
  "requiresSafetyDisclaimer",
  "greeting",
  "ivrMenu",
  "escalationMatrix",
  "requiredIntakeFields",
  "forbiddenCollectionFields",
];
const UNRESOLVED_RE = /\{\{[A-Z0-9_]+\}\}/g;

function estimateSeconds(text, wpm) {
  const words = String(text || "")
    .replace(UNRESOLVED_RE, "placeholder")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return { words: words.length, seconds: Number(((words.length / wpm) * 60).toFixed(1)) };
}

export function validateDataset(dataset) {
  const errors = [];
  if (!dataset || typeof dataset !== "object") {
    return { ok: false, errors: ["Dataset must be a JSON object"], results: [] };
  }
  for (const key of REQUIRED_TOP_KEYS) {
    if (!(key in dataset)) errors.push(`Missing top-level field: ${key}`);
  }
  if (!Array.isArray(dataset.verticals) || dataset.verticals.length === 0) {
    errors.push("verticals must be a non-empty array");
    return { ok: false, errors, results: [] };
  }

  const wpm = Number(dataset.spokenRateWpm || 145);
  const maxSec = Number(dataset.maxGreetingSeconds || 35);
  const seenSlugs = new Set();
  const results = [];

  for (const v of dataset.verticals) {
    const label = v?.slug || "(unknown)";
    const vErrors = [];

    for (const key of REQUIRED_VERTICAL_KEYS) {
      if (!(key in (v || {}))) vErrors.push(`Missing field "${key}"`);
    }
    if (seenSlugs.has(label)) vErrors.push(`Duplicate slug "${label}"`);
    seenSlugs.add(label);

    const { words, seconds } = estimateSeconds(v?.greeting, wpm);
    if (seconds > maxSec) {
      vErrors.push(`Greeting estimated at ${seconds}s (${words} words), exceeds ${maxSec}s max`);
    }
    if (v?.requiresSafetyDisclaimer && !/\b911\b/.test(String(v?.greeting || ""))) {
      vErrors.push("Safety disclaimer required but greeting does not mention 911");
    }

    if (!Array.isArray(v?.ivrMenu) || v.ivrMenu.length === 0) {
      vErrors.push("ivrMenu must be a non-empty array");
    } else {
      const digits = new Set();
      for (const item of v.ivrMenu) {
        if (!item?.digit || !item?.label || !item?.tier || !item?.action) {
          vErrors.push(`Invalid ivrMenu item: ${JSON.stringify(item)}`);
        }
        if (digits.has(item?.digit)) vErrors.push(`Duplicate IVR digit "${item.digit}"`);
        digits.add(item?.digit);
      }
    }

    for (const tier of ["P0", "P1", "P2"]) {
      const node = v?.escalationMatrix?.[tier];
      if (!node || !Array.isArray(node.triggers) || node.triggers.length === 0 || !node.action) {
        vErrors.push(`Invalid escalationMatrix.${tier}`);
      }
    }

    if (v?.slug === "dental") {
      const g = String(v?.greeting || "").toLowerCase();
      if (!g.includes("medical history")) {
        vErrors.push("Dental greeting must warn callers not to leave detailed medical history");
      }
    }

    for (const msg of vErrors) errors.push(`[${label}] ${msg}`);
    results.push({ slug: label, name: v?.name || label, words, seconds, ok: vErrors.length === 0, errors: vErrors });
  }

  return { ok: errors.length === 0, errors, results };
}

export function renderVertical(dataset, slug, vars = {}) {
  const v = (dataset?.verticals || []).find((item) => item.slug === slug);
  if (!v) {
    throw new Error(`Unknown vertical "${slug}". Run "ivr-kit list" to see valid slugs.`);
  }
  const replacements = {
    COMPANY: vars.company || "Your Company",
    HOURS: vars.hours || "Monday-Friday, 8 AM to 5 PM",
    AFTER_HOURS_FEE: vars.afterHoursFee || "$149",
    PHONE: vars.phone || "(555) 010-0100",
  };
  const apply = (str) =>
    String(str || "").replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key) => replacements[key] ?? `{{${key}}}`);

  const greeting = apply(v.greeting);
  const unresolved = greeting.match(UNRESOLVED_RE) || [];
  if (unresolved.length > 0) {
    throw new Error(`Unresolved placeholders in greeting: ${unresolved.join(", ")}`);
  }

  const lines = [
    `=== ${v.name} (${v.slug}) ===`,
    `Callback / Main Line: ${replacements.PHONE}`,
    `Office Hours:         ${replacements.HOURS}`,
    "",
    "--- After-Hours Greeting ---",
    greeting,
    "",
    "--- IVR Menu ---",
    ...v.ivrMenu.map((m) => `  [${m.digit}] ${m.label}  (${m.tier} -> ${m.action})`),
    "",
    "--- 3-Tier Escalation Matrix ---",
    ...["P0", "P1", "P2"].map((tier) => {
      const node = v.escalationMatrix[tier];
      return `  ${tier} (SLA ${node.slaMinutes}m): ${apply(node.action)}\n      Triggers: ${node.triggers.join("; ")}`;
    }),
    "",
    `Required P1 Intake:  ${v.requiredIntakeFields.join(", ")}`,
    `Forbidden Fields:    ${v.forbiddenCollectionFields.join(", ")}`,
  ];
  return lines.join("\n");
}

function parseFlags(args) {
  const out = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") out.json = true;
    else if (a.startsWith("--") && args[i + 1] != null) {
      out[a.slice(2)] = args[++i];
    }
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] || "validate";
  const flags = parseFlags(argv.slice(1));
  const dataPath = flags.file ? path.resolve(flags.file) : DEFAULT_DATA_PATH;

  let dataset;
  try {
    dataset = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  } catch (err) {
    console.error(`Failed to read JSON from ${dataPath}: ${err.message}`);
    process.exit(1);
  }

  if (cmd === "list") {
    if (flags.json) {
      console.log(JSON.stringify(dataset.verticals.map((v) => ({ slug: v.slug, name: v.name, intents: v.intentTags })), null, 2));
      return;
    }
    console.log("VERTICAL             NAME                          INTENTS");
    console.log("-------------------  ----------------------------  -----------------------------------------");
    for (const v of dataset.verticals) {
      console.log(`${v.slug.padEnd(19)}  ${v.name.padEnd(28)}  ${v.intentTags.join(", ")}`);
    }
    return;
  }

  if (cmd === "render") {
    if (!flags.vertical) {
      console.error("Usage: ivr-kit render --vertical <slug> --company \"Name\" --phone \"555-0192\" [--hours \"...\"] [--after-hours-fee \"$149\"]");
      process.exit(1);
    }
    try {
      const output = renderVertical(dataset, flags.vertical, {
        company: flags.company,
        phone: flags.phone,
        hours: flags.hours,
        afterHoursFee: flags["after-hours-fee"],
      });
      console.log(output);
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
    return;
  }

  if (cmd === "validate") {
    const report = validateDataset(dataset);
    if (flags.json) {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.ok ? 0 : 1);
    }
    console.log(`Voicemail & IVR Scripts Audit — ${path.basename(dataPath)} (max ${dataset.maxGreetingSeconds}s @ ${dataset.spokenRateWpm} WPM)\n`);
    console.log("VERTICAL             WORDS  EST_SEC  STATUS");
    console.log("-------------------  -----  -------  ------");
    for (const r of report.results) {
      console.log(`${r.slug.padEnd(19)}  ${String(r.words).padStart(5)}  ${String(r.seconds + "s").padStart(7)}  ${r.ok ? "PASS" : "FAIL"}`);
    }
    if (!report.ok) {
      console.error("\nErrors:");
      for (const e of report.errors) console.error(`  - ${e}`);
      process.exit(1);
    }
    console.log(`\nOK: All ${report.results.length} verticals passed schema, duration, and safety checks.`);
    return;
  }

  console.error(`Unknown command "${cmd}". Use: validate | render | list`);
  process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
