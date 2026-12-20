# -*- coding: utf-8 -*-
"""Extract the competition plagiarism-check table from the source PDF."""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[1]


def clean_cell(value):
    if value is None:
        return ""
    return re.sub(r"\s+", "", str(value).replace("\u00a0", " ")).strip()


def norm_school(name: str) -> str:
    name = name.replace(" ", "").replace("（", "(").replace("）", ")")
    name = name.replace("西南石油大学", "西南石油大学")
    name = name.replace("西南石油 大学", "西南石油大学")
    return name


def display_school(name: str) -> str:
    # Prefer the full-width Chinese bracket style consistently.
    return name.replace("(", "（").replace(")", "）")


def extract_rows(pdf_path: Path):
    doc = pymupdf.open(pdf_path)
    rows = []
    for page_index, page in enumerate(doc):
        tables = page.find_tables().tables
        if not tables:
            print(f"WARNING: no table on page {page_index + 1}", file=sys.stderr)
            continue
        for table in tables:
            data = table.extract()
            for row in data:
                values = [clean_cell(v) for v in row]
                if any(values):
                    rows.append(
                        {
                            "page": page_index + 1,
                            "school": values[0],
                            "title": values[1],
                            "year": values[2],
                        }
                    )
    return rows


def merge_fragments(rows):
    """Merge rows split at page boundaries or by wrapped/merged cells."""
    merged = []
    i = 0
    while i < len(rows):
        r = rows[i]

        # A school-only fragment followed by "依校区" + title + year.
        if r["school"] and not r["title"] and not r["year"] and i + 1 < len(rows):
            nxt = rows[i + 1]
            if nxt["title"] and nxt["year"]:
                merged.append(
                    {
                        "page": nxt["page"],
                        "school": r["school"] + nxt["school"],
                        "title": nxt["title"],
                        "year": nxt["year"],
                    }
                )
                i += 2
                continue

        # An orphaned title fragment at the top of a page belongs to the next row.
        if not r["school"] and not r["year"] and r["title"] and i + 1 < len(rows):
            nxt = rows[i + 1]
            if nxt["title"] and nxt["year"]:
                merged.append(
                    {
                        "page": nxt["page"],
                        "school": nxt["school"],
                        "title": r["title"] + nxt["title"],
                        "year": nxt["year"],
                    }
                )
                i += 2
                continue

        # School + first half of title, with the rest and the year on the next row.
        if r["school"] and r["title"] and not r["year"] and i + 1 < len(rows):
            nxt = rows[i + 1]
            if nxt["title"] and nxt["year"]:
                merged.append(
                    {
                        "page": nxt["page"],
                        "school": r["school"] + nxt["school"],
                        "title": r["title"] + nxt["title"],
                        "year": nxt["year"],
                    }
                )
                i += 2
                continue

        merged.append(r)
        i += 1
    return merged


def main():
    pdf_path = Path(sys.argv[1])
    raw = extract_rows(pdf_path)

    # Drop repeated header rows.
    raw = [
        r
        for r in raw
        if not (r["school"] == "学校名称" and r["title"] == "作品名称")
    ]
    print("raw data rows:", len(raw))

    # Repair the two page-boundary school fragments that have their own rows.
    fixed_rows = []
    for r in raw:
        if r["school"] == "中国石油大学(北京)克拉玛" and not r["title"]:
            fixed_rows.append(r)
            continue
        if r["school"] == "依校区" and r["title"] and r["year"]:
            fixed_rows.append(r)
            continue
        fixed_rows.append(r)

    records = merge_fragments(fixed_rows)
    print("merged rows:", len(records))

    complete = [r for r in records if r["school"] and r["title"] and r["year"]]
    leftovers = [r for r in records if not (r["school"] and r["title"] and r["year"])]
    print("complete:", len(complete), "leftovers:", len(leftovers))
    for r in leftovers:
        print("LEFTOVER", r)

    # Normalize schools.
    for r in complete:
        school = norm_school(r["school"])
        # Reconstruct known schools whose edge characters were swallowed by the
        # table cell boundary in the source PDF.
        if school.startswith("汉工程大学邮电与信息工程学"):
            school = "武汉工程大学邮电与信息工程学院"
        if school.startswith("国石油大学(北京)克拉玛依校"):
            school = "中国石油大学(北京)克拉玛依校区"
        if school == "西南石油大学":
            school = "西南石油大学"
        school = display_school(school)
        r["school"] = school

        # The missing leading "武" caused the final "院" of the school name to
        # be extracted into the title cell.
        if r["title"].startswith("院"):
            r["title"] = r["title"][1:]

        r["year"] = int(r["year"]) if str(r["year"]).isdigit() else r["year"]

    # Validate.
    years = Counter(r["year"] for r in complete)
    schools = Counter(r["school"] for r in complete)
    print("years:", dict(years))
    print("unique schools:", len(schools))
    print("unique titles:", len(set(r["title"] for r in complete)))
    duplicate_titles = [
        (title, count)
        for title, count in Counter(r["title"] for r in complete).items()
        if count > 1
    ]
    print("duplicate titles:", len(duplicate_titles))
    print("suspicious school names:")
    for school, count in schools.items():
        if any(x in school for x in ["国石油大学", "汉工程大学", "依校区", "程学院"]) or " " in school:
            print(" ", count, school)

    out = [
        {
            "id": i + 1,
            "school": r["school"],
            "title": r["title"],
            "year": r["year"],
            "page": r["page"],
        }
        for i, r in enumerate(complete)
    ]
    (ROOT / "data" / "records.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print("wrote", len(out), "records")


if __name__ == "__main__":
    main()
