#!/usr/bin/env python3
"""Light design check of the LibreHU site (DESIGN_RULES.md): Material 3 Expressive tokens, accessibility basics and
the two languages. Pure Python, no network; run by .github/workflows/design-check.yml and before every push:

    python3 tools/check_design.py

Exit code 1 and one line per problem (file:line: rule: text) when a rule is broken. A CSS declaration that has to
break a rule on purpose carries a comment `/* design-ok: <reason> */` on the same line or in the same rule.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TYPE_SCALE = {57, 45, 36, 32, 28, 24, 22, 16, 14, 12, 11}  # M3 type scale, px (TypeScaleTokens.kt)
problems = []


def report(path, line, rule, text):
    problems.append(f"{path.relative_to(ROOT)}:{line}: {rule}: {text.strip()[:120]}")


def css_rules(text):
    """Yield (selector path, declarations, first line, has design-ok) for every rule, comments removed."""
    stack, buf, line, start = [], "", 1, 1
    ok_flag = False
    i = 0
    while i < len(text):
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            comment = text[i:end + 2]
            if "design-ok" in comment:
                ok_flag = True
            line += comment.count("\n")
            i = end + 2
            continue
        ch = text[i]
        if ch == "{":
            stack.append(buf.strip())
            buf, start = "", line
        elif ch == "}":
            if buf.strip():
                yield list(stack), buf, start, ok_flag
            ok_flag = False
            if stack:
                stack.pop()
            buf = ""
        elif ch == ";" and stack and not buf.strip().startswith("@"):
            buf += ch
        else:
            buf += ch
        if ch == "\n":
            line += 1
        i += 1


def check_css(path):
    text = path.read_text()
    for sels, body, line, ok in css_rules(text):
        where = " ".join(sels)
        token_block = any(s.startswith(":root") for s in sels)
        reduced = any("prefers-reduced-motion" in s for s in sels)
        decls = [d.strip() for d in body.split(";") if d.strip()]
        for d in decls:
            if ":" not in d:
                continue
            prop, val = (x.strip() for x in d.split(":", 1))
            if prop.startswith("--"):
                if not token_block and re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(", val):
                    report(path, line, "colour-token", f"{where} {{ {d} }} (colours are defined in :root only)")
                continue
            if re.search(r"#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(", val) and not token_block and not ok:
                report(path, line, "colour-token", f"{where} {{ {d} }}: use a var(--md-*) colour role")
            if prop == "outline" and re.fullmatch(r"(none|0)(\s*!important)?", val):
                report(path, line, "focus", f"{where} {{ {d} }}: never remove the focus outline")
            if prop in ("transition", "transition-duration", "animation", "animation-duration") and not reduced and not ok:
                bare = re.sub(r"var\([^)]*\)", "", val)
                durations = re.findall(r"(?<![\w.-])(\d*\.?\d+)(ms|s)\b", bare)
                if any(float(n) != 0 for n, _ in durations) or re.search(r"cubic-bezier|\bease\b|ease-in|ease-out", bare):
                    report(path, line, "motion-token", f"{where} {{ {d} }}: use var(--md-motion-*) durations and curves")
            if prop in ("animation", "animation-iteration-count") and "infinite" in val and not ok and not reduced:
                report(path, line, "motion-loop", f"{where} {{ {d} }}: endless animations are for loading indicators only")
            if prop == "border-radius" and not ok:
                for part in re.split(r"\s+|/", val):
                    if part and not re.fullmatch(r"var\(--md-shape-[\w-]+\)|0|50%|inherit|calc\(.*\)", part):
                        report(path, line, "shape-token", f"{where} {{ {d} }}: use var(--md-shape-*) (or a library shape)")
                        break
            if prop == "font-size" and not ok:
                if re.fullmatch(r"\d+px", val):
                    if int(val[:-2]) not in TYPE_SCALE:
                        report(path, line, "type-scale", f"{where} {{ {d} }}: not on the M3 type scale {sorted(TYPE_SCALE)}")
                elif val.startswith("clamp("):
                    ends = re.findall(r"(\d+)px", val)
                    if len(ends) != 2 or any(int(e) not in TYPE_SCALE for e in ends):
                        report(path, line, "type-scale", f"{where} {{ {d} }}: clamp() between two type scale sizes")
                elif not re.fullmatch(r"inherit|\d*\.?\d+(em|rem|%)|var\(--md-[\w-]+\)", val):
                    report(path, line, "type-scale", f"{where} {{ {d} }}: mark editorial sizes with design-ok")


def check_html(path):
    text = path.read_text()
    lines = text.split("\n")

    def line_of(pos):
        return text.count("\n", 0, pos) + 1

    for m in re.finditer(r"\sstyle=\"", text):
        report(path, line_of(m.start()), "inline-style", lines[line_of(m.start()) - 1])
    for m in re.finditer(r"<t>(.*?)</t>", text, re.S):
        if "<fr>" not in m.group(1):
            report(path, line_of(m.start()), "two-languages", m.group(0))
    for m in re.finditer(r"<(\w+)\b[^>]*\sbi>", text):
        tag = m.group(1)
        end = text.find(f"</{tag}>", m.end())
        if end < 0 or "<fr>" not in text[m.end():end]:
            report(path, line_of(m.start()), "two-languages", lines[line_of(m.start()) - 1])
    for m in re.finditer(r"<img\b[^>]*>", text):
        tag = m.group(0)
        if " alt=" not in tag:
            report(path, line_of(m.start()), "img-alt", tag)
        if (" width=" not in tag and 'class="badge"' not in tag) or " height=" not in tag:
            report(path, line_of(m.start()), "img-size", tag + " (width and height avoid layout shifts)")
    for m in re.finditer(r"#[0-9a-fA-F]{6}\b", text):
        ctx = text[max(0, m.start() - 40):m.end()]
        if "href=" not in ctx and "&#" not in ctx and "id=" not in ctx:
            report(path, line_of(m.start()), "colour-token", ctx.replace("\n", " "))


def check_js(path):
    text = path.read_text()
    for m in re.finditer(r"style=\\?\"([^\"]*)", text):
        if not re.match(r"width: ", m.group(1)):
            report(path, text.count("\n", 0, m.start()) + 1, "inline-style", m.group(0))
    for m in re.finditer(r"\.style\.(\w+)\s*=", text):
        if m.group(1) not in ("width", "height", "transform", "viewTransitionName"):
            report(path, text.count("\n", 0, m.start()) + 1, "inline-style", m.group(0))


for css in sorted((ROOT / "assets").glob("*.css")):
    check_css(css)
for page in sorted((ROOT / "src").rglob("*.html")):
    check_html(page)
for js in sorted((ROOT / "assets").glob("*.js")):
    check_js(js)

# The offline Toolbox is built separately and shares the website's design rules.
toolbox = ROOT / "tools/toolbox/src"
for css in sorted(toolbox.glob("*.css")):
    check_css(css)
for page in sorted(toolbox.glob("*.html")):
    check_html(page)
for js in sorted(toolbox.glob("*.mjs")):
    check_js(js)

if problems:
    print("\n".join(problems))
    print(f"\n{len(problems)} design problem(s): see DESIGN_RULES.md")
    sys.exit(1)
print("design check: OK")
