"""
Cuts the 22 logo variants out of the brand sheet (Downloads/EduMinds-logo-sheet.pdf, vector) into public/brand/*.svg, without the
sheet's tile backgrounds, so the app uses the exact artwork of the design system.
usage: python3 scripts/extract-brand.py <sheet.svg made by `pdftocairo -svg sheet.pdf sheet.svg`> <outdir>
"""
import re, sys, os
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
svg = open(src).read()
paths = re.findall(r'<path\b[^>]*?/>', svg)
def nums(d):
    v = [float(x) for x in re.findall(r'-?\d+(?:\.\d+)?', d)]
    return v[0::2], v[1::2]
def bbox(p):
    d = re.search(r' d="([^"]*)"', p).group(1)
    xs, ys = nums(d)
    return min(xs), min(ys), max(xs), max(ys)
items = [(p, bbox(p)) for p in paths]
# tile backgrounds: the white rounded rectangles of the sheet (570 wide)
tiles = [(b, i) for i, (p, b) in enumerate(items) if 'fill="rgb(100%, 100%, 100%)"' in p and abs((b[2] - b[0]) - 570) < 2]
tiles.sort(key=lambda t: (round(t[0][1]), t[0][0]))
names = ['stacked-color', 'horizontal-color', 'icon-color', 'wordmark-color', 'stacked-navy', 'horizontal-navy', 'icon-navy', 'wordmark-navy',
         'stacked-nude', 'horizontal-nude', 'stacked-orange', 'stacked-mono-navy', 'horizontal-mono-navy', 'stacked-mono-white', 'badge-circle',
         'badge-orange', 'badge-navy', 'badge-nude', 'stacked-midnight', 'stacked-lightblue', 'icon-tassel', 'app-icon']
assert len(tiles) == 22, len(tiles)
def inside(b, t): return b[0] >= t[0] - 1 and b[1] >= t[1] - 1 and b[2] <= t[2] + 1 and b[3] <= t[3] + 1
for (tb, ti), name in zip(tiles, names):
    mine = [(p, b) for j, (p, b) in enumerate(items) if j != ti and inside(b, tb)]
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    # a backdrop is a shape that fills most of the tile (the coloured panel, circle or rounded square) : keep it only for badges/app icon
    keepbg = name.startswith('badge') or name == 'app-icon'
    parts = [(p, b) for p, b in mine if keepbg or not ((b[2] - b[0]) > tw * 0.5 and (b[3] - b[1]) > th * 0.4 and (b[2] - b[0]) < tw)]
    if not keepbg: parts = [(p, b) for p, b in parts if not ((b[2] - b[0]) > tw * 0.6 and (b[3] - b[1]) > th * 0.5)]
    x0 = min(b[0] for _, b in parts); y0 = min(b[1] for _, b in parts); x1 = max(b[2] for _, b in parts); y1 = max(b[3] for _, b in parts)
    pad = 0 if keepbg else 2
    vb = f'{x0 - pad:.2f} {y0 - pad:.2f} {x1 - x0 + 2 * pad:.2f} {y1 - y0 + 2 * pad:.2f}'
    body = '\n'.join(p for p, _ in parts)
    open(os.path.join(out, f'logo-{name}.svg'), 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="EduMinds">\n{body}\n</svg>\n')
    print(name, len(parts), vb)
