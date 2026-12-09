"""Build the Windows installer and remover from the shared studio source."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


WINDOWS = Path(__file__).resolve().parent
ROOT = WINDOWS.parent
IMPORT_MARKER = "<!-- desktop-import -->"
IMPORT_CONTROLS = (
    '<button class="button secondary" id="desktop-import" type="button">'
    '<svg aria-hidden="true"><use href="#plus"/></svg> Importar áudio</button>\n'
    '<input type="file" accept="audio/*,.wav,.mp3,.m4a,.flac" id="desktop-file" hidden>'
)
WIZARDS = (
    ("uninstall.nsi", "Onda-Studio-Remover.exe"),
    ("setup.nsi", "Onda-Studio-Instalar.exe"),
)


def prepare_payload(staging):
    app = staging / "payload" / "app"
    shutil.copytree(WINDOWS / "app", app)
    renderer = app / "renderer"
    ignore_downloads = lambda directory, files: {"windows"} if Path(directory) == ROOT / "dist" else set()
    shutil.copytree(ROOT / "dist", renderer, ignore=ignore_downloads)
    index = renderer / "index.html"
    document = index.read_text(encoding="utf-8")
    if document.count(IMPORT_MARKER) != 1:
        raise RuntimeError("O HTML do Onda Studio precisa do ponto de inserção da importação.")
    index.write_text(document.replace(IMPORT_MARKER, IMPORT_CONTROLS), encoding="utf-8")
    version = json.loads((app / "package.json").read_text(encoding="utf-8"))["version"]
    if (renderer / "licencas" / "MIT.txt").read_bytes() != (ROOT / "LICENSE").read_bytes():
        raise RuntimeError("A licença distribuída deve corresponder ao arquivo LICENSE.")
    return version


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "windows")
    parser.add_argument("--makensis", default="makensis")
    arguments = parser.parse_args()
    compiler = shutil.which(arguments.makensis)
    if not compiler:
        parser.error("Instale o NSIS 3.11 ou informe o caminho do makensis com --makensis.")
    compiler = Path(compiler).resolve()
    output = arguments.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    switch = "/" if os.name == "nt" else "-"
    with tempfile.TemporaryDirectory(prefix="onda-build-", dir=output) as folder:
        staging = Path(folder)
        version = prepare_payload(staging)
        scripts = ["common.nsh", "legacy-cleanup.nsh", *(script for script, _ in WIZARDS)]
        for script in scripts:
            shutil.copy2(WINDOWS / script, staging / script)
        for script, _ in WIZARDS:
            subprocess.run([compiler, f"{switch}V2", f"{switch}DONDA_VERSION={version}", script],
                           cwd=staging, check=True)
        for _, executable in WIZARDS:
            (staging / executable).replace(output / executable)
            print(output / executable)


if __name__ == "__main__":
    main()
