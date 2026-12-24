"""Kontroll av en färdig film: blinkningar, svarta och frusna bitar, och att smällar i bild och ljud faller på samma bildruta.
uv run --no-project --with numpy python tools/filmkoll.py ut/three-words.mp4"""
import json, subprocess, sys
import numpy as np
f, W, H, FPS = sys.argv[1], 32, 18, 30
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-an', '-vf', f'scale={W}:{H}:flags=area,format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
Y = np.frombuffer(raw, np.uint8).reshape(-1, H * W).astype(np.float32); n = len(Y)
L = np.clip((Y - 16) / 219, 0, 1) ** 2.2  # relativ ljushet 0..1
print(f'{n} rutor, {n / FPS:.1f} s, medelljus {L.mean():.3f}')
T = json.load(open('app/data/timeline.json')); sc = T['scenes']
def var(t):
    for s in sc:
        if s['start'] <= t < s['end']: return f"{s['id']} {t - s['start']:.1f}"
    return f'{t:.1f}'
# blinkning enligt WCAG 2.3.1: ett par motsatta ändringar på minst 0,1 där den mörkare är under 0,8. Högst tre på en sekund, på mer än en fjärdedel av ytan.
flips = np.zeros((n, H * W), bool); ext = L[0].copy(); d = np.zeros(H * W, int)
for i in range(1, n):
    x = L[i]; up = (x - ext >= .1) & (ext < .8); dn = (ext - x >= .1) & (x < .8)
    new_up, new_dn = up & (d != 1), dn & (d != -1); flips[i] = new_up | new_dn; d = np.where(new_up, 1, np.where(new_dn, -1, d))
    ext = np.where(flips[i], x, np.where(d == 1, np.maximum(ext, x), np.where(d == -1, np.minimum(ext, x), ext)))
c = np.cumsum(np.vstack([np.zeros(H * W, int), flips.astype(int)]), 0); w1 = c[FPS:] - c[:-FPS] if n > FPS else c[-1:]; area = (w1 > 6).mean(1)  # fler än sex omslag = fler än tre blinkningar
bad = np.where(area > .25)[0]; print('BLINKAR FÖR FORT vid', sorted({var(b / FPS) for b in bad[::15]}) if len(bad) else 'ingenstans', f'(värst {area.max() * 100:.0f} % av ytan, vid {var(area.argmax() / FPS)}; flest omslag på en sekund {w1.max()})')
m = L.mean(1); blk = m < .0004; k = 0; runs = []
for i in range(n + 1):
    if i < n and blk[i]: k += 1
    else:
        if k > FPS * .7: runs.append(f'{var((i - k) / FPS)} ({k / FPS:.1f} s)')
        k = 0
print('helt svart:', runs or 'aldrig')
still = np.abs(np.diff(Y, axis=0)).mean(1) < .02; k = 0; runs = []
for i in range(n):
    if i < n - 1 and still[i]: k += 1
    else:
        if k > FPS * 1.2: runs.append(f'{var((i - k) / FPS)} ({k / FPS:.1f} s)')
        k = 0
print('helt stilla:', runs or 'aldrig')
# hopp: rutor som ändras mycket mer än grannarna. Ett hopp nära en händelse är väntat, andra är misstänkta (något poppar fram, kameran rycker)
D = np.r_[0, np.abs(np.diff(Y, axis=0)).mean(1)]; med = np.array([np.median(D[max(0, i - 12):i + 13]) for i in range(n)]); hopp = [i for i in range(1, n) if D[i] > 4 * med[i] + 1.2 and D[i] == D[max(0, i - 6):i + 7].max()]
def ev(t):
    near = [(abs(s['start'] + e - t), f"{s['id']}.{k}") for s in sc for k, e in s['ev'].items()] + [(abs(s['start'] - t), 'klipp till ' + s['id']) for s in sc]; d, k = min(near); return k if d < .2 else None
fel = [i for i in hopp if not ev(i / FPS)]; print('hopp vid händelser:', ', '.join(sorted({ev(i / FPS) for i in hopp if ev(i / FPS)})) or 'inga'); print('hopp UTAN händelse:', ', '.join(f'{var(i / FPS)} (×{D[i] / (med[i] + .3):.0f})' for i in sorted(fel, key=lambda i: -D[i] / (med[i] + .3))[:25]) or 'inga')
a = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-vn', '-ac', '1', '-ar', '12000', '-f', 'f32le', '-'], capture_output=True).stdout, np.float32); e = np.sqrt(np.convolve(a * a, np.ones(60) / 60, 'same'))
for s, ev in [('cylinder', 'bang'), ('spiken', 'nail'), ('vaxjo', 'spot')]:
    S = next(x for x in sc if x['id'] == s); t = S['start'] + S['ev'][ev]; i0 = int((t - .5) * FPS); dm = np.abs(np.diff(Y[i0:i0 + 30], axis=0)).mean(1); vi = (i0 + 1 + dm.argmax()) / FPS; j0 = int((t - .5) * 12000); w = e[j0:j0 + 12000]; r = np.diff(np.maximum(w[::60], 1e-6)); ai = (j0 + 60 * (r.argmax() + 1)) / 12000
    print(f'{s}.{ev}: ska vara {t:.2f}, bilden ändras mest {vi:.2f}, ljudet slår till {ai:.2f}')
