"""Use the website navigation in the single-file build, without remote scripts."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build import bar, foot

site = "https://librehu.github.io/"
page = Path("src/page.html").read_text(encoding="utf-8")
nav = bar("toolbox/index.html", site).replace(site + "assets/favicon.svg", "FAVICON_HERE")
footer = foot(site).split("</footer>", 1)[0] + "</footer>"


def external_links(html):
    # Keep local logs open when following links to guides.
    return re.sub(r'<a (?=[^>]*href="https://)', '<a target="_blank" rel="noopener noreferrer" ',
                  html.replace(' rel="noopener"', ''))


print(page.replace("NAV_HERE", external_links(nav)).replace("FOOT_HERE", external_links(footer)))
