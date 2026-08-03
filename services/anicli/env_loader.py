"""Load bridge secrets from local env files without committing them."""

from __future__ import annotations

import os
from pathlib import Path


def _parse_env_file(path: Path) -> None:
    if not path.is_file():
        return
    text = None
    for encoding in ("utf-8-sig", "utf-8", "cp1251", "latin-1"):
        try:
            text = path.read_text(encoding=encoding)
            break
        except UnicodeDecodeError:
            continue
        except OSError:
            return
    if text is None:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        if not key or key in os.environ:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        os.environ[key] = value


def load_local_env() -> list[str]:
    """Populate os.environ from known local files (never override existing)."""
    root = Path(__file__).resolve().parents[2]
    candidates = [
        root / "apps" / "web" / ".env.local",
        root / ".env",
        root / "services" / "anicli" / ".env",
    ]
    loaded: list[str] = []
    for path in candidates:
        before = set(os.environ)
        _parse_env_file(path)
        if path.is_file() and set(os.environ) - before:
            loaded.append(str(path))
        elif path.is_file():
            loaded.append(str(path))
    return loaded
