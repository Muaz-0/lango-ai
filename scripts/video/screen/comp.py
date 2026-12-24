# Puts the Lango screen on the laptop in each frame, following the small camera drift.
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
import glob
scr = Image.open('screen/screen.png').convert('RGB')
W, H = scr.size
# display corners (TL, TR, BR, BL) in the output frame taken at t = 2 s of the source (frame 30 here)
quad = [(569, 385), (949, 394), (1034, 648), (644, 701)]
REF = 30
BOX = (500, 320, 1080, 760)          # the patch around the laptop used to measure the drift
g = lambda im: np.asarray(im.crop(BOX).convert('L'), float)
files = sorted(glob.glob('screen/raw/*.jpg'))
ref = g(Image.open(files[REF])); win = np.outer(np.hanning(ref.shape[0]), np.hanning(ref.shape[1]))
FR = np.fft.fft2((ref - ref.mean()) * win)
def shift(a):
    F = np.fft.fft2((a - a.mean()) * win); R = F * np.conj(FR); R /= np.abs(R) + 1e-9
    c = np.real(np.fft.ifft2(R)); y, x = np.unravel_index(np.argmax(c), c.shape)
    def sub(v0, v1, v2): d = v0 - 2 * v1 + v2; return 0 if d == 0 else 0.5 * (v0 - v2) / d
    dy = y + sub(c[y - 1, x], c[y, x], c[(y + 1) % c.shape[0], x]); dx = x + sub(c[y, x - 1], c[y, x], c[y, (x + 1) % c.shape[1]])
    return (dx - c.shape[1] if dx > c.shape[1] / 2 else dx), (dy - c.shape[0] if dy > c.shape[0] / 2 else dy)
def coeffs(dst, src):
    A = []; B = []
    for (x, y), (u, v) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B.append(v)
    return np.linalg.solve(np.array(A, float), np.array(B, float))
S = 3  # drawn larger, then reduced, so the screen's edges are smooth
shifts = []
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB'); dx, dy = shift(g(im)); shifts.append((dx, dy))
    q = [((x + dx) * S, (y + dy) * S) for x, y in quad]
    size = (im.width * S, im.height * S)
    warped = scr.transform(size, Image.PERSPECTIVE, coeffs(q, [(0, 0), (W, 0), (W, H), (0, H)]), Image.BICUBIC)
    mask = Image.new('L', size, 0); ImageDraw.Draw(mask).polygon(q, fill=255)
    warped = warped.resize(im.size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.5))
    mask = mask.resize(im.size, Image.LANCZOS)
    im.paste(warped, (0, 0), mask)
    im.save('stage/a/bg2/%03d.jpg' % i, quality=92)
s = np.array(shifts); print('frames', len(files), 'drift px x', s[:, 0].min().round(1), s[:, 0].max().round(1), 'y', s[:, 1].min().round(1), s[:, 1].max().round(1))
