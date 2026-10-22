#!/usr/bin/env python3
"""Focused asserts for the honest episode ceiling the bridge reports.

Run from services/anicli:
  python assert_episode_spans.py
"""

from __future__ import annotations

import sys

from fallbacks import kodik_results_episodes_total, playable_episode_spans

_failures = 0


def check(cond: bool, label: str) -> None:
    global _failures
    if cond:
        print(f"  ok   {label}")
    else:
        _failures += 1
        print(f"  FAIL {label}")


def kodik_row(episodes: int) -> dict:
    return {
        "seasons": {
            "1": {"episodes": {str(n): f"//kodik.info/seria/{n}" for n in range(1, episodes + 1)}}
        },
        # Shikimori planned size rides along in material_data — must be ignored.
        "material_data": {"episodes_total": 12, "episodes_aired": 12},
    }


print("playable_episode_spans")

# Edgerunners 2: AniLibria lists 2 eps, Kodik subs already has 10.
spans = playable_episode_spans([1, 2], {"kodik": 10})
check(spans == {"anilibria": 2, "kodik": 10}, "AL listed + Kodik linked are kept per provider")
check(max(spans.values()) == 10, "ceiling is the longest provider, not the primary list")

check(playable_episode_spans([], {}) == {}, "no provider signal -> empty spans")
check(
    playable_episode_spans([], {"kodik": 0, "alloha": None}) == {},
    "zero / null spans are dropped",
)
check(
    playable_episode_spans([1, 2, 3], {"anilibria": 12}) == {"anilibria": 3},
    "AniLibria span comes from listed ordinals, never a declared/planned total",
)
check(
    playable_episode_spans(["1", "2.0", "x"], None) == {"anilibria": 2},
    "ordinal strings are normalised; junk ignored",
)

print("kodik_results_episodes_total")

# Lagging dub row (3) and subs row (10) for the same shikimori id.
check(
    kodik_results_episodes_total([kodik_row(3), kodik_row(10)]) == 10,
    "longest linked translation wins; material_data planned 12 ignored",
)

if _failures:
    print(f"\n{_failures} failure(s)")
    sys.exit(1)
print("\nall ok")
