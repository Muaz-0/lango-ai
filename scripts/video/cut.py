# Cuts the captures (shots/, frames/) into the pictures the stage draws: a/<id>.jpg (+ -top, -bot), a/f/*.jpg, a/meta.json.
import json, subprocess, os, shutil
HD, TB, VIEW = 52, 96, 844
def info(n): return json.load(open(f'shots/{n}.json'))
def size(n):
    w, h = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f'shots/{n}.png'], capture_output=True, text=True).stdout.strip().split(',')
    return int(w), int(h)
def crop(n, out, y, h):
    w, _ = size(n); k = w / 390
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'shots/{n}.png', '-vf', f'crop={w}:{round(h*k)}:0:{round(y*k)},scale=780:-1:flags=lanczos', '-q:v', '2', f'stage/a/{out}.jpg'], check=True)
rep = info('report'); at = lambda n: rep['pos'][n]['y'] - HD
S = at('Score breakdown') - 16; TX = at('Tap a colour to fix it.') - 64; N = at('More ways to say it') - 16
why = json.load(open('shots/why.json')); sk = info('skill'); sr = info('skill-right')
micY = sk['pos']['Record your answer']['y'] + sk['pos']['Record your answer']['h'] / 2 + 8
R = sr['pos']['You used it right!']['y'] - HD - 362
meta = {'marks': {'S': S, 'T': TX, 'N': N, 'whyX': why['x'] + why['width'] / 2, 'whyY': why['y'] + why['height'] / 2, 'skillMicY': micY, 'R': R}}
# id: (shot, top, bot, y0, wanted body height or None for all)
plan = {'reportA': ('report', HD, 0, HD, TX + 260 + VIEW), 'reportB': ('report', HD, 0, HD, N + 200 + VIEW), 'home': ('home', 0, TB, 0, 36 + VIEW + 60),
        'master': ('master', HD, 0, HD, 44 + VIEW + 60), 'masterwhy': ('master-why', HD, 0, HD, 70 + VIEW + 60), 'skill': ('skill', HD, 0, HD, None), 'skillright': ('skill-right', HD, 0, HD, None),
        'learn': ('learn', 0, TB, 0, 330 + VIEW + 60), 'progress': ('progress', HD, 0, HD, 330 + VIEW + 60), 'weekly': ('weekly', HD, 0, HD, 250 + VIEW + 60)}
for id_, (shot, top, bot, y0, want) in plan.items():
    H = info(shot)['height']; avail = H - y0 - bot; h = min(avail, want) if want else avail
    crop(shot, id_, y0, h)
    if top: crop(shot, id_ + '-top', 0, top)
    if bot: crop(shot, id_ + '-bot', H - bot, bot)
    meta[id_] = {'h': h, 'top': top, 'bot': bot, 'y0': y0}
idx = json.load(open('frames/index.json'))
meta['frames'] = {}
for key, src in (('pre', 'pre'), ('rec', 'frames'), ('busy', 'busy')):
    lst = [x for x in idx[src] if key != 'rec' or x['t'] <= 11500]
    meta['frames'][key] = [{'t': x['t'], 'n': x['name']} for x in lst]
    for x in lst: shutil.copy(f"frames/{x['name']}", f"stage/a/f/{x['name']}")
meta['mic'] = idx['mic']; meta['stop'] = idx['stop']
json.dump(meta, open('stage/a/meta.json', 'w'))
print({k: v for k, v in meta.items() if k != 'frames'}); print({k: len(v) for k, v in meta['frames'].items()})
