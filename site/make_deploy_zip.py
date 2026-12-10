"""Pack the files the live website needs into upload zips, one per kind of host.

Builds index.html first, then zips it with img/, models/ and the host's own settings file:
  ../dist/whispering-willows-site.zip         for cPanel's File Manager (.htaccess)
  ../dist/whispering-willows-cloudflare.zip   for Cloudflare's "New deployment" upload (_headers)
Development files stay out of both.
Run:  python site/make_deploy_zip.py
"""
import subprocess, sys, zipfile
from pathlib import Path

HERE = Path(__file__).parent
subprocess.run([sys.executable, str(HERE / "build_index.py")], check=True)

dist = HERE.parent / "dist"
dist.mkdir(exist_ok=True)
shared = [HERE / "index.html"]
for folder in ("img", "models"):
    shared += sorted(p for p in (HERE / folder).rglob("*") if p.is_file())

for name, settings in (("whispering-willows-site.zip", ".htaccess"), ("whispering-willows-cloudflare.zip", "_headers")):
    out, files = dist / name, shared + [HERE / settings]
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, f.relative_to(HERE).as_posix())
    print(f"wrote {out} ({len(files)} files, {out.stat().st_size / 1e6:.1f} MB)")
