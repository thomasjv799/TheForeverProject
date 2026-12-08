#!/usr/bin/env python3
"""Consistency checks for the API contract (docs/api/).

Run through scripts/validate-contract.sh, which lints the spec and bundles it to
JSON first. Standard library only.

Usage: check_contract.py <bundled-openapi.json> <repo-root>

Checks:
  1. Every module in spec #1 has operations (by tag).
  2. Every operation names an access area (x-access-area) that exists in
     docs/api/access.md, every area in that table is used, and every level is a
     known one. My space areas are closed to coordinator and helper.
  3. Money is one integer schema; no money field is a float or inline number.
  4. Datetimes use the DateTimeIST schema (+05:30 offset); no inline date-time.
  5. The partner status schema carries no private detail (logs, notes, photos...).
  6. shared/mock/types.ts matches the contract: every mock interface is mapped
     to a schema or listed as outside the contract, and every top-level mock
     field exists in its schema or is a noted difference.
"""
import json
import re
import sys
from pathlib import Path

# --- 1. Modules from spec #1 (tags that must have at least one operation) ----
REQUIRED_TAGS = [
    "auth", "workspace", "members", "invites",
    "functions", "calendar", "run-sheets",
    "tasks",
    "budget",
    "guests", "households", "rsvps", "guest-import",
    "logistics", "seating", "check-in",
    "vendors",
    "documents",
    "shopping",
    "challenge", "grooming", "goals", "habits", "journal", "partner-status",
    "journey",
    "honeymoon",
    "files",
]

# --- 2. Access levels used in docs/api/access.md ------------------------------
ACCESS_LEVELS = {"full", "scoped", "read", "status", "none"}
ROLES = ["partner", "coordinator", "helper"]

# --- 3/4. Money and dates ------------------------------------------------------
MONEY_SCHEMAS = {"Money", "MoneyDelta"}
MONEY_FIELDS = {
    "amount", "budget", "price", "quote", "paid", "spent", "balance", "deposit",
    "booked", "allotted", "committed", "remaining", "spentTotal", "amountTotal",
}

# --- 5. Fields that must never appear in the partner status response ---------
PRIVATE_FIELDS = {
    "log", "logs", "note", "notes", "text", "photo", "photos", "weeklyPhotos",
    "url", "journal", "entries", "rules", "weightKg", "history", "milestones",
    "title", "label", "detail", "fileId",
}

# --- 6. Mock parity --------------------------------------------------------------
# TypeScript interface in shared/mock/types.ts -> schema in the contract.
MOCK_TO_SCHEMA = {
    "Member": "Member",
    "Workspace": "Workspace",
    "WeddingFunction": "WeddingFunction",
    "CalendarEvent": "CalendarEvent",
    "RunSheetItem": "RunSheetItem",
    "Task": "Task",
    "Payment": "BudgetPayment",
    "BudgetItem": "BudgetItem",
    "BudgetCategory": "BudgetCategory",
    "BudgetColumn": "BudgetColumn",
    "Contribution": "Contribution",
    "UpcomingPayment": "UpcomingPayment",
    "Guest": "Guest",
    "Hotel": "Hotel",
    "Transport": "Pickup",
    "Vendor": "Vendor",
    "Doc": "Document",
    "Registration": "Registration",
    "ChallengeRule": "ChallengeRule",
    "DayLog": "ChallengeDayLog",
    "Challenge": "Challenge",
    "GroomingRoutine": "GroomingRoutine",
    "Appointment": "GroomingAppointment",
    "OutfitPlan": "OutfitPlan",
    "Habit": "Habit",
    "Goal": "Goal",
    "JournalEntry": "JournalEntry",
    "ShoppingItem": "ShoppingItem",
    "Memory": "Memory",
    "ResearchItem": "ResearchItem",
    "Trip": "Trip",
}

# Mock interfaces for modules outside spec #1 (UI concepts, not yet in the API).
OUT_OF_CONTRACT = {
    "InspoImage": "Inspiration boards are not in spec #1",
    "Board": "Inspiration boards are not in spec #1",
    "Decision": "Decisions log is not in spec #1",
    "Notification": "Notifications are out of scope in spec #1",
    "Activity": "Home activity feed is not in spec #1",
    "Insight": "Insights are not in spec #1",
    "AISuggestion": "AI assistant backend is out of scope in spec #1",
    "HomeSpace": "Life after the wedding is a concept screen",
}

# (interface, field) -> why the mock differs. Keep docs/api/data-model.md
# "Differences from shared/mock" in step with this list.
KNOWN_DIFFERENCES = {
    ("Member", "initials"): "UI derives initials from name",
    ("Member", "scope"): "contract: scope is an object {sides, functionIds}; the mock's string is scopeSummary",
    ("Workspace", "today"): "mock-only fixed 'now'; the API uses the real clock",
    ("Workspace", "tagline"): "UI copy",
    ("Workspace", "weddingTime"): "derive from weddingDateTime",
    ("WeddingFunction", "swatches"): "presentation; contract keeps color only",
    ("WeddingFunction", "status"): "contract computes status from date; still returned (readOnly)",
    ("Task", "comments"): "contract Comment is {id, authorId, body, mentions, createdAt}; mock uses {by, text, ago}",
    ("Task", "activity"): "contract TaskActivity is structured {actorId, change, from, to, at}; mock is string[]",
    ("Challenge", "modeHelp"): "UI copy",
    ("Challenge", "partnerSummary"): "served by GET /partner/status, not on the owner's challenge",
    ("Challenge", "weeklyPhotos"): "items carry fileId instead of url",
    ("ShoppingItem", "tint"): "presentation fallback colour",
    ("Memory", "tint"): "presentation fallback colour",
    ("Trip", "packing"): "contract: PackingItem[] with list shared|personal and owner; mock groups by mine/partner/shared",
    ("Doc", "size"): "contract: sizeBytes (integer); UI formats",
}

TS_FIELD = re.compile(r"^\s*(?:readonly\s+)?([A-Za-z_][A-Za-z0-9_]*)\??\s*:")


def parse_ts_interfaces(src: str) -> dict:
    """Return {interface: [top-level field names]} for every exported interface."""
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    src = re.sub(r"//[^\n]*", "", src)
    out = {}
    for m in re.finditer(r"export interface (\w+)[^{]*\{", src):
        name, i, depth, start = m.group(1), m.end(), 1, m.end()
        while depth:
            c = src[i]
            depth += c in "{[(<"
            depth -= c in "}])>"
            i += 1
        body = src[start:i - 1]
        fields, seg, d = [], "", 0
        for c in body:
            if c in "{[(<":
                d += 1
            elif c in "}])>":
                d -= 1
            if d == 0 and c in ";\n":
                mm = TS_FIELD.match(seg)
                if mm:
                    fields.append(mm.group(1))
                seg = ""
            else:
                seg += c
        mm = TS_FIELD.match(seg)
        if mm:
            fields.append(mm.group(1))
        out[name] = fields
    return out


def parse_access_table(md: str) -> dict:
    """Parse the matrix under "## Access table": rows `| `area` | partner | coordinator | helper | notes |`."""
    table, inside = {}, False
    for line in md.splitlines():
        if line.startswith("## "):
            inside = line.strip() == "## Access table"
            continue
        if not inside:
            continue
        m = re.match(r"^\|\s*`([a-z0-9-]+)`\s*\|(.*)$", line)
        if not m:
            continue
        cells = [c.strip() for c in m.group(2).split("|")]
        levels = [re.sub(r"[^a-z]", "", c.split()[0].lower()) if c else "" for c in cells[:3]]
        table[m.group(1)] = dict(zip(ROLES, levels))
    return table


class Checker:
    def __init__(self, spec, root: Path):
        self.spec, self.root, self.errors = spec, root, []
        self.schemas = spec.get("components", {}).get("schemas", {})

    def err(self, msg):
        self.errors.append(msg)

    def resolve(self, node):
        seen = 0
        while isinstance(node, dict) and "$ref" in node and seen < 20:
            ref = node["$ref"]
            if not ref.startswith("#/"):
                self.err(f"unbundled $ref {ref}")
                return {}
            node = self.spec
            for part in ref[2:].split("/"):
                node = node.get(part.replace("~1", "/").replace("~0", "~"), {})
            seen += 1
        return node

    def operations(self):
        for path, item in self.spec.get("paths", {}).items():
            for method, op in item.items():
                if method in {"get", "post", "put", "patch", "delete"}:
                    yield path, method, op

    def properties(self, schema):
        """All properties of a schema, following $ref, allOf, oneOf and anyOf."""
        schema = self.resolve(schema)
        props = dict(schema.get("properties", {}))
        for key in ("allOf", "oneOf", "anyOf"):
            for part in schema.get(key, []):
                props.update(self.properties(part))
        return props

    # 1
    def check_tags(self):
        used = {t for _, _, op in self.operations() for t in op.get("tags", [])}
        for tag in REQUIRED_TAGS:
            if tag not in used:
                self.err(f"module '{tag}' has no operations")

    # 2
    def check_access(self):
        path = self.root / "docs/api/access.md"
        if not path.exists():
            self.err("docs/api/access.md is missing")
            return
        table = parse_access_table(path.read_text())
        if not table:
            self.err("access.md has no access matrix rows")
        for area, levels in table.items():
            for role in ROLES:
                if levels.get(role) not in ACCESS_LEVELS:
                    self.err(f"access.md: area '{area}' role '{role}' has unknown level '{levels.get(role)}'")
            if area.startswith("my-space") or area == "partner-status":
                for role in ("coordinator", "helper"):
                    if levels.get(role) != "none":
                        self.err(f"access.md: '{area}' must be none for {role}")
        if table.get("partner-status", {}).get("partner") != "status":
            self.err("access.md: partner-status must be 'status' for partner")
        used = set()
        for p, m, op in self.operations():
            area = op.get("x-access-area")
            if not area:
                self.err(f"{m.upper()} {p}: missing x-access-area")
            elif area not in table:
                self.err(f"{m.upper()} {p}: x-access-area '{area}' not in access.md")
            else:
                used.add(area)
        for area in set(table) - used:
            self.err(f"access.md: area '{area}' is not used by any operation")

    # 3 and 4
    def walk_schema_props(self):
        """Yield (where, name, prop) for every property of every component schema."""
        def walk(where, schema):
            if not isinstance(schema, dict):
                return
            for name, prop in schema.get("properties", {}).items():
                yield f"{where}.{name}", name, prop
                yield from walk(f"{where}.{name}", prop)
            for key in ("items", "additionalProperties"):
                if isinstance(schema.get(key), dict):
                    yield from walk(f"{where}[]", schema[key])
            for key in ("allOf", "oneOf", "anyOf"):
                for i, part in enumerate(schema.get(key, [])):
                    yield from walk(f"{where}/{key}{i}", part)
        for name, schema in self.schemas.items():
            yield from walk(name, schema)

    def check_money_and_dates(self):
        money = self.schemas.get("Money")
        if not money or money.get("type") != "integer":
            self.err("components.schemas.Money must exist and be an integer")
        ist = self.schemas.get("DateTimeIST")
        if not ist or ist.get("format") != "date-time" or "+05:30" not in ist.get("pattern", "").replace("\\", ""):
            self.err("components.schemas.DateTimeIST must be a date-time with a +05:30 pattern")
        for where, name, prop in self.walk_schema_props():
            refs = [prop.get("$ref", "")] + [p.get("$ref", "") for p in prop.get("oneOf", []) + prop.get("anyOf", [])]
            targets = {r.rsplit("/", 1)[-1] for r in refs if r}
            if name in MONEY_FIELDS and not targets & MONEY_SCHEMAS:
                self.err(f"{where}: money field must $ref Money or MoneyDelta")
            if prop.get("type") == "number" and name in MONEY_FIELDS:
                self.err(f"{where}: money must not be a float")
            if prop.get("format") == "date-time":
                self.err(f"{where}: inline date-time; use $ref DateTimeIST")
        for p, m, op in self.operations():
            for param in op.get("parameters", []):
                param = self.resolve(param)
                if self.resolve(param.get("schema", {})).get("format") == "date-time" and "$ref" not in param.get("schema", {}):
                    self.err(f"{m.upper()} {p}: parameter {param.get('name')} inline date-time")

    # 5
    def check_partner_status(self):
        if "PartnerStatus" not in self.schemas:
            self.err("components.schemas.PartnerStatus is missing")
            return
        seen = set()

        def walk(schema, where):
            if isinstance(schema, dict) and "$ref" in schema:
                if schema["$ref"] in seen:
                    return
                seen.add(schema["$ref"])
            schema = self.resolve(schema)
            for name, prop in self.properties(schema).items():
                if name in PRIVATE_FIELDS:
                    self.err(f"PartnerStatus leaks '{where}.{name}'")
                walk(prop, f"{where}.{name}")
            if isinstance(schema.get("items"), dict):
                walk(schema["items"], f"{where}[]")
        walk({"$ref": "#/components/schemas/PartnerStatus"}, "PartnerStatus")

    # 6
    def check_mock(self):
        ts = parse_ts_interfaces((self.root / "shared/mock/types.ts").read_text())
        for iface, fields in ts.items():
            if iface in OUT_OF_CONTRACT:
                continue
            schema_name = MOCK_TO_SCHEMA.get(iface)
            if not schema_name:
                self.err(f"mock interface {iface} is neither mapped to a schema nor listed as out of contract")
                continue
            if schema_name not in self.schemas:
                self.err(f"mock {iface} maps to missing schema {schema_name}")
                continue
            props = self.properties(self.schemas[schema_name])
            for f in fields:
                if f not in props and (iface, f) not in KNOWN_DIFFERENCES:
                    self.err(f"mock {iface}.{f} is not in schema {schema_name} (add it or note it in KNOWN_DIFFERENCES)")
        for (iface, f) in KNOWN_DIFFERENCES:
            if iface not in ts or f not in ts[iface]:
                self.err(f"stale KNOWN_DIFFERENCES entry {iface}.{f}: no longer in the mock")
        dm = self.root / "docs/api/data-model.md"
        if dm.exists():
            text = dm.read_text()
            for (iface, f) in KNOWN_DIFFERENCES:
                if f"{iface}.{f}" not in text:
                    self.err(f"data-model.md does not note the mock difference {iface}.{f}")
        else:
            self.err("docs/api/data-model.md is missing")

    def check_data_model_covers_schemas(self):
        dm = self.root / "docs/api/data-model.md"
        if not dm.exists():
            return
        text = dm.read_text()
        for name, schema in self.schemas.items():
            if not schema.get("x-entity"):
                continue
            m = re.search(rf"^#+ {name}\n(.*?)(?=^#|\Z)", text, flags=re.M | re.S)
            if not m:
                self.err(f"data-model.md has no section for entity {name}")
                continue
            for field in self.properties(schema):
                if f"`{field}`" not in m.group(1):
                    self.err(f"data-model.md section {name} does not list field {field}")

    def run(self):
        self.check_tags()
        self.check_access()
        self.check_money_and_dates()
        self.check_partner_status()
        self.check_mock()
        self.check_data_model_covers_schemas()
        return self.errors


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    spec_path, root = Path(sys.argv[1]), Path(sys.argv[2])
    if not spec_path.exists():
        print(f"FAIL: bundled spec {spec_path} not found")
        return 1
    errors = Checker(json.loads(spec_path.read_text()), root).run()
    for e in errors:
        print(f"FAIL: {e}")
    print(f"contract checks: {len(errors)} problem(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
