# Speech start and end of each narration line: caption cue boundaries refined with measured silences.
import json, re, subprocess, sys
name = sys.argv[1] if len(sys.argv) > 1 else 'sarah'
f = f'vo/{name}.mp3'
txt = json.load(open(f'vo/{name}.txt'))['clips'][0]['caption']
ts = lambda s: sum(float(x) * m for x, m in zip(s.split(':'), (3600, 60, 1)))
cues = [(ts(a), ts(b)) for a, b in re.findall(r'(\d\d:\d\d:\d\d\.\d+) --> (\d\d:\d\d:\d\d\.\d+)', txt)]
out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-af', 'silencedetect=noise=-36dB:d=0.12', '-f', 'null', '-'], capture_output=True, text=True).stderr
st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', out)]; en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', out)]
sil = list(zip(st, en + [1e9] * (len(st) - len(en))))
dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout)
lines = []
for i, (a, b) in enumerate(cues):
    # boundary to the next line: the silence nearest to the cue end
    if i < len(cues) - 1:
        s = min(sil, key=lambda x: abs((x[0] + x[1]) / 2 - b))
        end, nxt = s[0], s[1]
    else:
        tail = [x for x in sil if x[0] > b - 0.6]
        end, nxt = (tail[0][0] if tail else dur), dur
    start = lines[-1]['next'] if lines else (sil[0][1] if sil and sil[0][0] < 0.05 else 0.0)
    lines.append({'id': '%02d' % (i + 1), 'start': round(start, 3), 'end': round(end, 3), 'next': round(nxt, 3), 'dur': round(end - start, 3), 'gap': round(nxt - end, 3)})
json.dump(lines, open('vo/lines-' + name + '.json', 'w'), indent=1)
for l in lines: print(l)
print('speech total', round(sum(l['dur'] for l in lines), 2), 'file', dur)
