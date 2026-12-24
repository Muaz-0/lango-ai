# Cuts the captures into the pictures the stage draws: a/<id>.jpg and a/meta.json.
import json, subprocess
def size(n):
    w, h = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f'shots/{n}.png'], capture_output=True, text=True).stdout.strip().split(',')
    return int(w), int(h)
def crop(n, out, y, h):
    w, _ = size(n); k = w / 390
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'shots/{n}.png', '-vf', f'crop={w}:{round(h*k)}:0:{round(y*k)},scale=780:-1:flags=lanczos', '-q:v', '2', f'stage/a/{out}.jpg'], check=True)
meta = {}
# id: (shot, top, bot)  -- fixed header and tab bar heights in app points
plan = {'homeoff': ('home-off', 0, 96), 'homeon': ('home-on', 0, 96), 'report': ('report', 52, 0), 'daily': ('daily', 52, 0),
        'performance': ('performance', 0, 96), 'learn': ('learn', 0, 96), 'before': ('celebrate/before', 52, 0), 'after': ('celebrate/after', 52, 0)}
plan.update({f'c{i}': (f'celebrate/c{i}', 52, 0) for i in range(10)})
for id_, (shot, top, bot) in plan.items():
    w, hpx = size(shot); H = round(hpx / (w / 390))
    h = H - top - bot
    crop(shot, id_, top, h)
    if top: crop(shot, id_ + '-top', 0, top)
    if bot: crop(shot, id_ + '-bot', H - bot, bot)
    meta[id_] = {'h': h, 'top': top, 'bot': bot}
json.dump(meta, open('stage/a/meta.json', 'w'))
print({k: v['h'] for k, v in meta.items()})
