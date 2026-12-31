# voicemail-ivr-scripts-kit

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Node: >=18](https://img.shields.io/badge/Node-%3E%3D18-brightgreen.svg)
![Dependencies: Zero](https://img.shields.io/badge/Dependencies-Zero-success.svg)

Production-ready **after-hours voicemail scripts**, **IVR phone-tree menus**, and **3-tier emergency escalation guardrails (`P0 / P1 / P2`)** for 6 US local-service SMB verticals — plus a **zero-dependency Node 18+ CLI** to validate timing/safety rules and render customized scripts.

---

## Why This Repo Exists

Most local service businesses (and many AI phone bots) fail on after-hours calls in two predictable ways:

1. **No deterministic safety cutoff**: A caller smelling gas, seeing panel sparks, or having airway swelling gets routed to a slow callback queue instead of an immediate `911` / utility disconnect directive.
2. **Unbounded intake**: Greetings run 60+ seconds so callers hang up, emergency dispatch fees are hidden until the tech arrives, or dental clinics accidentally invite detailed medical history over plain voicemail/SMS.

This toolkit separates **life-safety redirects (`P0`)**, **urgent dispatch (`P1`)**, and **next-business-day callbacks (`P2`)** in a single machine-readable JSON schema you can drop into Twilio, OpenPhone, Vapi, Retell, or any self-hosted phone system.

---

## 6 Included Verticals (`data/vertical-scripts.json`)

| Vertical | Slug | P0 Safety Cutoff | P1 SLA | Key Compliance Guardrail | Preset File |
| :--- | :--- | :--- | :---: | :--- | :--- |
| HVAC & Mechanical | `hvac` | Gas odor / CO alarm → 911 | 15m | After-hours fee disclosure | [`presets/hvac-after-hours-triage.txt`](./presets/hvac-after-hours-triage.txt) |
| Plumbing & Drain | `plumbing` | Gas near tank / wet panel → 911 | 15m | Main shutoff prompt + fee | [`presets/plumbing-emergency-dispatch.txt`](./presets/plumbing-emergency-dispatch.txt) |
| Roofing & Storm | `roofing` | Downed line / tree impact → 911 | 30m | No-ladder storm warning | [`presets/roofing-storm-intake.txt`](./presets/roofing-storm-intake.txt) |
| Dental & Medical | `dental` | Airway swelling / trauma → 911/ER | 30m | HIPAA minimum-necessary intake | [`presets/dental-hipaa-safe-after-hours.txt`](./presets/dental-hipaa-safe-after-hours.txt) |
| Property Management | `property-management` | Fire / gas / CO / break-in → 911 | 20m | Emergency vs lockout split | [`presets/property-management-maintenance-tree.json`](./presets/property-management-maintenance-tree.json) |
| Electrical Contractor | `electrician` | Arcing / burning panel → 911 | 15m | Do-not-touch panel warning | [`presets/electrician-hazard-triage.txt`](./presets/electrician-hazard-triage.txt) |

---

## CLI Quickstart (Zero Dependencies, Node 18+)

Validate all 6 scripts (checks required schema fields, estimated spoken duration `<= 35s @ 145 WPM`, `911` disclaimers, and dental PHI warning):

```bash
node scripts/ivr-kit.mjs validate
```

List available verticals and intent tags:

```bash
node scripts/ivr-kit.mjs list
```

Render a customized greeting, IVR menu, and 3-tier escalation matrix:

```bash
node scripts/ivr-kit.mjs render \
  --vertical hvac \
  --company "Northstar HVAC" \
  --phone "555-0192" \
  --hours "Mon-Fri, 7 AM to 6 PM" \
  --after-hours-fee "$149"
```

Run the unit test suite:

```bash
npm test
```

### Example Output (`validate`)

```text
Voicemail & IVR Scripts Audit — vertical-scripts.json (max 35s @ 145 WPM)

VERTICAL             WORDS  EST_SEC  STATUS
-------------------  -----  -------  ------
hvac                    71    29.4s  PASS
plumbing                66    27.3s  PASS
roofing                 68    28.1s  PASS
dental                  66    27.3s  PASS
property-management     61    25.2s  PASS
electrician             63    26.1s  PASS

OK: All 6 verticals passed schema, duration, and safety checks.
```

---

## JSON Schema Highlights

Each entry in `data/vertical-scripts.json` defines:

- `greeting`: Spoken after-hours script using `{{COMPANY}}`, `{{HOURS}}`, and `{{AFTER_HOURS_FEE}}` tokens.
- `ivrMenu`: Digit-mapped menu with `tier` (`P1`/`P2`) and deterministic `action`.
- `escalationMatrix`: Explicit `P0` (`slaMinutes: 0`), `P1`, and `P2` trigger lists and operator instructions.
- `requiredIntakeFields` / `forbiddenCollectionFields`: Minimum-necessary intake boundaries for both human answering services and AI voice agents.

---

## Free Interactive Browser Tools

Prefer building or customizing phone flows in a browser UI?

- **Voicemail Greeting Generator**: [cove1.com/tools/voicemail-greeting-generator](https://cove1.com/tools/voicemail-greeting-generator)
- **Escalation Matrix Generator**: [cove1.com/tools/escalation-matrix-generator](https://cove1.com/tools/escalation-matrix-generator)
- **Phone Tree Builder**: [cove1.com/tools/phone-tree-builder](https://cove1.com/tools/phone-tree-builder)
- **Missed-Call ROI Calculator**: [cove1.com/tools/missed-call-roi-calculator](https://cove1.com/tools/missed-call-roi-calculator)
- **HVAC Answering Service Playbook**: [cove1.com/solutions/hvac-answering-service](https://cove1.com/solutions/hvac-answering-service)

---

## License

MIT — PRs adding new verticals, bilingual Spanish scripts, or state-specific compliance notes are welcome.
