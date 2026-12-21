"""Builds the Lango AI logo as vector SVG: the app's own mark (src/components/ui.tsx Logo) and Poppins lettering
converted to outlines, so it renders the same everywhere without the font."""
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import sys, os

FONTS = "/home/user/lango-ai/node_modules/@expo-google-fonts/poppins"
BOLD, MEDIUM = f"{FONTS}/700Bold/Poppins_700Bold.ttf", f"{FONTS}/500Medium/Poppins_500Medium.ttf"
OUT = sys.argv[1]
TOP, BOTTOM = "#F4477A", "#D61F52"

def text_path(font_file, text, size):
    """Outline path of `text` at `size` px, origin at the left of the baseline; returns (d, width, cap_height)."""
    blob = hb.Blob.from_file_path(font_file); face = hb.Face(blob); font = hb.Font(face)
    buf = hb.Buffer(); buf.add_str(text); buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": True})
    tt = TTFont(font_file); gs = tt.getGlyphSet(); order = tt.getGlyphOrder()
    upem = tt["head"].unitsPerEm; k = size / upem
    pen = SVGPathPen(gs); x = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        tp = TransformPen(pen, (k, 0, 0, -k, (x + pos.x_offset) * k, -pos.y_offset * k))
        gs[name].draw(tp)
        x += pos.x_advance
    return pen.getCommands(), x * k, tt["OS/2"].sCapHeight * k

def mark(s, tx, ty, fg, hole_id):
    """The Lango mark (100-unit grid) scaled by s and moved to (tx, ty); the three dots are cut out."""
    return f'''<g transform="translate({tx:.2f} {ty:.2f}) scale({s:.4f})">
    <mask id="{hole_id}" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
      <rect width="100" height="100" fill="#fff"/>
      <circle cx="56" cy="69" r="4.2" fill="#000"/><circle cx="68" cy="69" r="4.2" fill="#000"/><circle cx="80" cy="69" r="4.2" fill="#000"/>
    </mask>
    <g fill="{fg}" mask="url(#{hole_id})">
      <rect x="10" y="4" width="27" height="88" rx="13.5"/>
      <path d="M46 80 L60 84 L41 97 Z"/>
      <rect x="41" y="50" width="54" height="38" rx="19"/>
    </g>
  </g>'''

def gradient(gid, w, h):
    return (f'<linearGradient id="{gid}" x1="0" y1="0" x2="{w}" y2="{h}" gradientUnits="userSpaceOnUse">'
            f'<stop offset="0" stop-color="{TOP}"/><stop offset="1" stop-color="{BOTTOM}"/></linearGradient>')

def lockup(bg, fg, sub_fg, W=2560, H=1200):
    m_h = 0.60 * H; s = m_h / 88                       # the mark spans 88 grid units top to bottom
    mx, my = 0.085 * W - 10 * s, (H - m_h) / 2 - 4 * s
    text_x = mx + 95 * s + 0.045 * W                     # the bubble ends at x=95
    avail = W - text_x - 0.075 * W
    d1, w1, cap1 = text_path(BOLD, "Lango AI", 100); f1 = 100 * avail / w1
    d1, w1, cap1 = text_path(BOLD, "Lango AI", f1)
    d2, w2, cap2 = text_path(MEDIUM, "Speak smarter. Learn faster.", 100); f2 = 100 * (w1 * 0.995) / w2
    d2, w2, cap2 = text_path(MEDIUM, "Speak smarter. Learn faster.", f2)
    gap = 0.80 * cap1                                    # clears the descender of the g
    block = cap1 + gap + cap2
    centre = (H - m_h) / 2 + m_h * 0.50
    b1 = centre - block / 2 + cap1
    b2 = b1 + gap + cap2
    back = (f'<defs>{gradient("bg", W, H)}</defs><rect width="{W}" height="{H}" fill="url(#bg)"/>' if bg else "")
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <title>Lango AI: Speak smarter. Learn faster.</title>
  {back}
  {mark(s, mx, my, fg, "dots")}
  <path transform="translate({text_x:.2f} {b1:.2f})" fill="{fg}" d="{d1}"/>
  <path transform="translate({text_x:.2f} {b2:.2f})" fill="{sub_fg}" d="{d2}"/>
</svg>'''

def icon(N=1024, transparent=False, fg="#fff"):
    s = N * 0.49 / 88; mx = (N - 85 * s) / 2 - 10 * s; my = (N - 88 * s) / 2 - 4 * s
    back = "" if transparent else f'<defs>{gradient("bg", N, N)}</defs><rect width="{N}" height="{N}" fill="url(#bg)"/>'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}">
  <title>Lango AI</title>
  {back}
  {mark(s, mx, my, fg, "dots")}
</svg>'''

os.makedirs(OUT, exist_ok=True)
files = {
    "lango-ai-logo.svg": lockup(True, "#FFFFFF", "#FFFFFF"),
    "lango-ai-logo-white.svg": lockup(False, "#FFFFFF", "#FFFFFF"),
    "lango-ai-logo-pink.svg": lockup(False, "#EC2D5E", "#1C2033"),
    "lango-ai-icon.svg": icon(),
}
for name, svg in files.items():
    open(os.path.join(OUT, name), "w").write(svg)
    print(name, len(svg), "bytes")
