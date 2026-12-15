"""Wrap the artifact page (whispering-willows.html) into a standalone index.html.

The artifact host adds its own <!doctype>/<head>; a real deploy needs them in the file.
It first copies wild3d.module.js (the 3D wildlife scenes) into the page between the
wild3d markers, so edit the module file, not the inlined copy.
Run:  python site/build_index.py
"""
import re
from pathlib import Path

HERE = Path(__file__).parent
SEO_TITLE = "Whispering Willows | Jungle Resort near Mudumalai, Nilgiris"
GOOGLE_TAG = """<!-- Google tag (Whispering Willows Google Ads) -->
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-TKWM33FL"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>"""
# Counts taps on any Call (tel:) or WhatsApp (wa.me) link as a Google Ads conversion.
TAP_TRACKING = """<!-- Google Ads: count Call and WhatsApp taps -->
<script>
  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[href]');
    if (!link) return;
    var label = link.protocol === 'tel:' ? 'kJVTCPby4MwdEKf0p7ZF'
      : link.hostname === 'wa.me' ? '-N8eCPPy4MwdEKf0p7ZF' : '';
    if (label) gtag('event', 'conversion', { send_to: 'AW-18635946535/' + label, value: 1.0, currency: 'INR' });
  }, true);
</script>"""

page = HERE / "whispering-willows.html"
src = page.read_text(encoding="utf-8")
module = (HERE / "wild3d.module.js").read_text(encoding="utf-8")
OPEN, CLOSE = '<script type="module">\n', "</script>\n<!-- wild3d:end -->"
a = src.index(OPEN, src.index("<!-- wild3d:start -->")) + len(OPEN)
b = src.index(CLOSE)
if src[a:b] != module:
    src = src[:a] + module + src[b:]
    page.write_text(src, encoding="utf-8")
    print("inlined wild3d.module.js into", page.name)
head, body = src.split("<!-- /head -->", 1)
# the standalone site serves .glb/.hdr directly
body = body.replace("<script>window.W3D_SUFFIX = '.wasm';</script><!-- artifact-only -->\n", "", 1)
head = head.replace("<title>Whispering Willows</title>", f"<title>{SEO_TITLE}</title>", 1)
head = re.sub(r'<meta name="claude:[^>]*>\n', "", head)   # tags only the hosted preview uses

# move the <style> block into <head> so the page paints styled on first frame
style_start = body.index("<style>")
style_end = body.index("</style>") + len("</style>")
style = body[style_start:style_end]
body = body[:style_start] + body[style_end:]

out = f"""<!doctype html>
<html lang="en-IN">
<head>
{GOOGLE_TAG}
{TAP_TRACKING}
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0F1814">
<link rel="icon" href="img/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="img/apple-touch-icon.png">
{head.strip()}
{style}
</head>
<body>
{body.strip()}
</body>
</html>
"""
(HERE / "index.html").write_text(out, encoding="utf-8")
print("wrote", HERE / "index.html")
