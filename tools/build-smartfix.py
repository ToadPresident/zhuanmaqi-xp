#!/usr/bin/env python3
"""Inject the 3,755-char L1 table + common word list into smartfix.js."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    core = (ROOT / "tools/smartfix-core.js").read_text(encoding="utf-8")
    data = json.loads((ROOT / "tools/smartfix-data.json").read_text(encoding="utf-8"))
    if core.count("__SMART_DATA__") != 1:
        raise SystemExit("placeholder __SMART_DATA__ not found exactly once")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("</script", "<\\/script")
    out = core.replace("__SMART_DATA__", payload)
    (ROOT / "smartfix.js").write_text(out, encoding="utf-8")
    print(
        f"Wrote smartfix.js ({len(out.encode('utf-8')):,} bytes; "
        f"{len(data['words'])} words, {len(data['l1'])} L1 chars)"
    )


if __name__ == "__main__":
    main()
