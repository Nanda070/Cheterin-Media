# -*- coding: utf-8 -*-
"""Restore sibling WIP after D4 commit."""
from __future__ import annotations

import shutil
from pathlib import Path

root = Path(r"C:/Users/adnan/Documents/Coding/Cheterin-Media")
backup = Path(r"C:/Users/adnan/AppData/Local/Temp/chetmedia-d4-final-backup")

mapping = {
    "apps__web__src__lib__jobs__queue.ts": "apps/web/src/lib/jobs/queue.ts",
    "apps__web__src__lib__db__schema.ts": "apps/web/src/lib/db/schema.ts",
    "apps__web__src__lib__db__index.ts": "apps/web/src/lib/db/index.ts",
    "apps__web__package.json": "apps/web/package.json",
    "apps__web__src__lib__changelog__entries.ts": "apps/web/src/lib/changelog/entries.ts",
    "apps__web__src__lib__whats-new.ts": "apps/web/src/lib/whats-new.ts",
    "docs__TECHNICAL.md": "docs/TECHNICAL.md",
    # Keep committed AUDIT-PLAN D4 markers; only restore if backup differs for sibling work
    "docs__AUDIT-PLAN-2026-09.md": "docs/AUDIT-PLAN-2026-09.md",
}
for name, rel in mapping.items():
    src = backup / name
    if src.exists():
        shutil.copy2(src, root / rel)
        print("restored", rel)
    else:
        print("missing backup", name)
