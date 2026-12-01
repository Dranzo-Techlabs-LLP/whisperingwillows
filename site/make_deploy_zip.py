"""Pack the files the live website needs into one zip for cPanel's File Manager.

Builds index.html first, then zips index.html, .htaccess, img/ and models/ into
../dist/whispering-willows-site.zip (development files stay out).
Run:  python site/make_deploy_zip.py
"""
import subprocess, sys, zipfile
from pathlib import Path

HERE = Path(__file__).parent
subprocess.run([sys.executable, str(HERE / "build_index.py")], check=True)

out = HERE.parent / "dist" / "whispering-willows-site.zip"
out.parent.mkdir(exist_ok=True)
files = [HERE / "index.html", HERE / ".htaccess"]
for folder in ("img", "models"):
    files += sorted(p for p in (HERE / folder).rglob("*") if p.is_file())

with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(f, f.relative_to(HERE).as_posix())
print(f"wrote {out} ({len(files)} files, {out.stat().st_size / 1e6:.1f} MB)")
