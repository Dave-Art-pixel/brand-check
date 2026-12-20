# -*- coding: utf-8 -*-
"""Extract a short brand/project name from each work title."""
from __future__ import annotations

import json
import random
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# A single ASCII hyphen is a separator only when it is not part of an English
# word/number such as "Anti-a" or "2024-2026".
DASH_RE = re.compile(r"(?:——|--|—|–|－|：|:|(?<![A-Za-z0-9])-(?![A-Za-z0-9]))")
QUOTES_RE = re.compile(r"[“”\"'‘’《》〈〉「」『』]")
PLANNING_WORDS = (
    "策划|升级|焕新|推广|营销|建设|全案|破圈|战略|发展|定位|重塑|运营|传播|"
    "设计|包装|年轻化|出海|市场|价值|形象|管理|授权|项目|方案|提升|创新|活化|"
    "振兴|赋能|策略|方略|视觉|宣传"
)
BRAND_MARKER_RE = re.compile(r"品牌(?=.{0,5}(?:" + PLANNING_WORDS + r"))")
QUOTE_SEGMENT_RE = re.compile(r"[“\"][^”\"]{2,}[”\"]|'[^']{2,}'|‘[^’]{2,}’")
TRAILING_GENERIC = [
    "品牌视觉符号策划方案",
    "品牌视觉符号",
    "品牌建设与推广策划",
    "品牌建设与推广",
    "品牌年轻化与市场破局策划",
    "品牌年轻化",
    "品牌策划书",
    "品牌策划案",
    "品牌策划方案",
    "品牌策划",
    "品牌升级",
    "品牌焕新",
    "品牌破圈",
    "品牌推广",
    "品牌营销",
    "品牌运营",
    "品牌建设",
    "品牌战略",
    "品牌全案",
    "品牌视觉",
    "品牌重塑",
    "品牌定位",
    "品牌传播",
    "品牌形象",
    "品牌赋能",
    "品牌项目",
    "品牌设计",
    "品牌包装",
    "品牌出海",
    "品牌授权",
    "品牌管理",
    "产品策划案",
    "产品策划书",
    "产品策划",
    "视觉符号策划方案",
    "视觉符号",
    "策划方案",
    "策划案",
    "策划书",
    "策划",
    "运营指南",
    "推广方案",
    "推广策划",
    "营销方案",
    "营销策划",
    "商业策划",
    "升级方案",
    "焕新方案",
    "发展方案",
    "方案",
    "项目",
    "产品",
]
BAD_ONLY = {"", "品牌", "策划", "方案", "项目", "产品", "企业", "公司", "团队"}
LEADING_GENERIC = re.compile(
    r"^(?:关于|打造|助力|赋能|聚焦|面向|基于|以|为|让|把|将)+"
)


def _strip_generic(text: str) -> str:
    text = QUOTES_RE.sub("", text).strip()
    for suffix in TRAILING_GENERIC:
        if text.endswith(suffix):
            text = text[: -len(suffix)].strip()
            break
    text = re.sub(r"[（(](?:企业|公司|项目|品牌|产品|团队|工作室)[）)]$", "", text)
    text = text.strip(" -—–－_:：，,。.、;；\"'“”")
    return text


def _tail_after_major_dash(text: str) -> str:
    parts = DASH_RE.split(text)
    parts = [p.strip() for p in parts if p.strip()]
    if not parts:
        return text
    # Brand names are almost always in the last clause after a dash/colon.
    return parts[-1]


def extract_brand(title: str) -> str:
    raw = re.sub(r"\s+", "", title)
    raw = raw.strip(" ,，。;；")

    # Prefer the text immediately before the last planning-related "品牌".
    marker_positions = [m.start() for m in BRAND_MARKER_RE.finditer(raw)]
    if marker_positions:
        candidate = raw[: marker_positions[-1]]
    else:
        for marker in ("策划方案", "策划书", "策划案", "策划", "方案"):
            pos = raw.rfind(marker)
            if pos > 0:
                candidate = raw[:pos]
                break
        else:
            candidate = raw

    # A quoted slogan in front of the entity is usually not part of the brand.
    # Keep short quoted brand names such as “枫之源”铁皮石斛.
    quote_match = QUOTE_SEGMENT_RE.match(candidate)
    if quote_match:
        quoted = quote_match.group(0)
        quoted_text = QUOTES_RE.sub("", quoted)
        tail = candidate[quote_match.end() :].strip()
        if tail and (
            len(quoted_text) >= 5
            or re.search(r"[，,、；;。]", quoted_text)
            or not re.search(r"[\u4e00-\u9fffA-Za-z]", tail)
        ):
            candidate = tail

    candidate = _tail_after_major_dash(candidate)

    # If a company name is followed by the actual brand, prefer the brand part.
    company = re.search(r"有限公司|有限责任公司|集团公司|公司", candidate)
    if company:
        tail = candidate[company.end() :]
        tail = _strip_generic(tail)
        if len(tail) >= 2:
            candidate = tail
        else:
            candidate = candidate[: company.start()]

    candidate = _strip_generic(candidate)
    candidate = LEADING_GENERIC.sub("", candidate)

    # Drop a leading classification/unit phrase.
    candidate = re.sub(r"^(?:参赛作品|作品|项目|案例)[:：]?", "", candidate)
    candidate = candidate.strip(" -—–－_:：，,。.、;；")

    if candidate in BAD_ONLY:
        candidate = _strip_generic(raw)
    if re.fullmatch(r"(?:19|20)\d{2}", candidate):
        fallback = _strip_generic(raw)
        candidate = fallback if len(fallback) > 4 else raw
    if len(candidate) == 1:
        # A single character is usually a slogan fragment swallowed by a colon.
        if "：" in raw or ":" in raw:
            candidate = _strip_generic(raw.split("：")[0].split(":")[0])
        else:
            candidate = _strip_generic(raw)
    if len(candidate) > 24:
        # Keep the meaningful tail, but leave short-looking brand-plus-product
        # strings untouched. Very long clauses are usually slogans.
        tail = candidate[-20:]
        candidate = tail.strip(" -—–－_:：，,。.、;；")
    return candidate or _strip_generic(raw) or raw


def main():
    records = json.loads((ROOT / "data" / "records.json").read_text(encoding="utf-8"))
    for r in records:
        r["brand"] = extract_brand(r["title"])

    random.seed(11)
    print("=== sample ===")
    for r in random.sample(records, 80):
        print(f"{r['brand']:<28} | {r['title']}")

    print("\n=== lengths ===")
    lengths = Counter(min(len(r["brand"]) // 4 * 4, 28) for r in records)
    for k in sorted(lengths):
        print(f"{k:>2}-{k+3:<2}: {lengths[k]}")

    print("\n=== brands longer than 20 ===")
    for r in [x for x in records if len(x["brand"]) > 20][:80]:
        print(f"{r['brand']:<35} | {r['title']}")

    print("\n=== most common brands ===")
    for brand, count in Counter(r["brand"] for r in records).most_common(40):
        print(count, brand)

    print("\n=== empty-ish brand ===")
    for r in records:
        if len(r["brand"]) < 2 or r["brand"] in BAD_ONLY:
            print(repr(r["brand"]), "|", r["title"])


if __name__ == "__main__":
    main()
