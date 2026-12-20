"""Package the offline page and its build inputs. Never walk the working directory."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

here = Path(__file__).resolve().parent
repo = here.parents[1]
shared = [
    "LICENSE", "LICENSE-ADDITIONAL-TERMS.md", "LICENSES/OFL-1.1-RobotoFlex.txt",
    "tools/build.py", "assets/discord.svg", "assets/liberapay.svg", "assets/favicon.svg",
    "assets/shapes.css", "assets/style.css", "assets/lang.js",
    "assets/fonts/roboto-flex-latin.woff2", "assets/fonts/roboto-flex-latin-ext.woff2",
]
modules = [
    "README.md", "DEPLOYMENT.md", "build.mjs", "shell.py", "package.json", "package-lock.json",
    "reports-page.mjs", "tests.mjs", "relay.mjs", "relay-test.mjs", "usb-test.cjs", "package.py",
    "src/app.mjs", "src/boot.mjs", "src/core.mjs", "src/lk.js", "src/logs.mjs", "src/page.html",
    "src/private.mjs", "src/report.mjs", "src/style.css", "src/usb.mjs",
]
entries = {name: repo / name for name in shared}
entries.update({"tools/toolbox/" + name: here / name for name in modules})
entries["index.html"] = here / "dist/index.html"
with ZipFile(here / "dist/LibreHU-Toolbox.zip", "w", ZIP_DEFLATED) as out:
    for name, file in entries.items():
        if file.resolve(strict=True) != file:
            raise ValueError(f"Unexpected symlink in {name}")
        out.write(file, name)
