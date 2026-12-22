"""Package the offline page and its build inputs. Never walk the working directory."""
from pathlib import Path
import sys, json, re, base64
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

here = Path(__file__).resolve().parent
repo = here.parents[1]
shared = [
    "LICENSE", "LICENSE-ADDITIONAL-TERMS.md", "LICENSES/OFL-1.1-RobotoFlex.txt",
    "tools/build.py", "assets/discord.svg", "assets/liberapay.svg", "assets/favicon.svg",
    "assets/shapes.css", "assets/style.css", "assets/lang.js", "assets/lkpatch.js",
    "assets/fonts/roboto-flex-latin.woff2", "assets/fonts/roboto-flex-latin-ext.woff2",
]
modules = [
    "README.md", "DEPLOYMENT.md", "build.mjs", "shell.py", "package.json", "package-lock.json",
    "reports-page.mjs", "tests.mjs", "relay.mjs", "relay-test.mjs", "usb-test.cjs", "package.py",
    "wrangler.jsonc", "worker.mjs", "worker-test.mjs", "src/envelope.mjs", "desktop.mjs", "src/github.mjs", "desktop-test.mjs", "src/captcha.mjs", "src/app.mjs", "src/boot.mjs", "src/lk-builds.mjs", "src/core.mjs", "src/logs.mjs", "src/page.html",
    "src/private.mjs", "src/report.mjs", "src/style.css", "src/usb.mjs",
]
entries = {name: repo / name for name in shared}
entries.update({"tools/toolbox/" + name: here / name for name in modules})
for name in ("LibreHU-GitHub.mjs", "LibreHU-GitHub.cmd"):
    entries[name] = here / name if (here / name).is_file() else repo / name
entries["index.html"] = here / "dist/index.html"
with ZipFile(here / "dist/LibreHU-Toolbox.zip", "w", ZIP_DEFLATED) as out:
    for name, file in entries.items():
        if file.resolve(strict=True) != file:
            raise ValueError(f"Unexpected symlink in {name}")
        entry = ZipInfo(name)
        entry.external_attr = 0o100644 << 16
        out.writestr(entry, file.read_bytes(), compress_type=ZIP_DEFLATED)

if sys.argv[1:] == ["--pages"]:
    # Build offline first. Inject only the validated public receiver settings into Pages.
    html = entries["index.html"].read_text()
    if "connect-src 'none'" not in html or 'name="librehu-relay"' in html or 'name="owner-preview"' in html:
        raise ValueError("Expected a network-disabled Toolbox")
    public = repo / "toolbox"
    public.mkdir(exist_ok=True)
    for name in ("index.html", "LibreHU-Toolbox.zip"):
        copyfile(here / "dist" / name, public / name)

    config = here / "receiver.json"
    if config.exists():
        receiver = json.loads(config.read_text())
        origin, key = receiver["origin"], receiver["recipient"]
        if not re.fullmatch(r"https://librehu-diagnostics\.[a-z0-9-]+\.workers\.dev", origin):
            raise ValueError("Invalid Worker origin")
        if not re.fullmatch(r"[a-zA-Z0-9+/]{392}", key) or len(base64.b64decode(key, validate=True)) != 294:
            raise ValueError("Invalid public reading key")
        copyfile(entries["index.html"], public / "offline.html")
        page = html.replace("connect-src 'none'", f"connect-src {origin}; frame-src {origin}")
        page = page.replace("<head>", f'<head><meta name="librehu-worker" content="{origin}" data-recipient="{key}">')
        (public / "index.html").write_text(page)
