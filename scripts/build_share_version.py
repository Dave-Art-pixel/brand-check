# -*- coding: utf-8 -*-
"""Build a single-file, dependency-free version of the search platform."""
from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "品牌查重检索平台_分享版.html"

html = (ROOT / "index.html").read_text(encoding="utf-8")
css = (ROOT / "assets" / "styles.css").read_text(encoding="utf-8")
app_js = (ROOT / "assets" / "app.js").read_text(encoding="utf-8")
data_js = (ROOT / "data" / "brand_index.js").read_text(encoding="utf-8")


def script_safe(value: str) -> str:
    """Prevent an embedded string from prematurely closing a script tag."""
    return value.replace("</script", "<\\/script")


# Replace the external stylesheet and scripts with inline blocks.
html = re.sub(
    r'<link rel="stylesheet" href="assets/styles\.css">',
    "<style>\n" + css + "\n</style>",
    html,
    count=1,
)
html = html.replace(
    '<script src="data/brand_index.js"></script>',
    "<script>\n" + script_safe(data_js) + "\n</script>",
    1,
)
html = html.replace(
    '<script src="assets/app.js"></script>',
    "<script>\n" + script_safe(app_js) + "\n</script>",
    1,
)

# The standalone file cannot reference the sibling PDF/CSV. Replace those links
# with a clear marker so a recipient knows this is the shareable version.
html = re.sub(
    r'<div class="footer-links">.*?</div>',
    (
        '<div class="footer-links">'
        '<span class="footer-share-tag">单文件分享版 · 已内置全部数据，可直接离线打开</span>'
        "</div>"
    ),
    html,
    count=1,
    flags=re.S,
)
extra_css = """
.footer-share-tag {
  display: inline-flex;
  align-items: center;
  padding: 6px 13px;
  border: 1px solid rgba(217, 181, 108, 0.35);
  border-radius: 999px;
  color: rgba(247, 240, 225, 0.68);
  font-size: 11px;
  line-height: 1.5;
}
"""
html = html.replace("</style>", extra_css + "\n</style>", 1)
html = html.replace("<title>品牌查重检索平台｜2024—2026 品牌策划竞赛</title>", "<title>品牌查重检索平台（分享版）｜2024—2026 品牌策划竞赛</title>", 1)

OUTPUT.write_text(html, encoding="utf-8")
print("wrote", OUTPUT, OUTPUT.stat().st_size, "bytes")
