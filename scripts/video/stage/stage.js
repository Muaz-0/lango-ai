// The intro video, drawn as a pure function of time: renderAt(t) sets every style from t (seconds).
// App screens are real captures of the app; nothing here is a mock-up of app UI except the
// operating system's microphone question, which is drawn as a generic prompt.
const V = new URLSearchParams(location.search).get('layout') !== 'w';
document.body.className = V ? 'v' : 'w';
const $ = (id) => document.getElementById(id);
const cl = (x) => Math.min(1, Math.max(0, x));
const pr = (t, a, b) => cl((t - a) / (b - a));
const E = { io: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), out: (x) => 1 - Math.pow(1 - x, 3), back: (x) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2) };
// 0 before a, rises over d, stays 1, falls over d2 before b
const vis = (t, a, b, d = 0.45, d2 = 0.3) => Math.min(E.out(pr(t, a, a + d)), 1 - E.io(pr(t, b - d2, b)));
const kf = (t, pts, ease = E.io) => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + (vb - va) * ease(pr(t, a, b)); } return pts[pts.length - 1][1]; };
const TOTAL = 61;

// ---------- timeline ----------
const REC0 = 13.5, STOP = 24.3;
const SCREENS = [
  { id: 'reportA', in: 25.9, out: 30.45, pan: [[25.9, 0], [28.3, 70], [29.3, 985], [30.0, 1020]] },
  { id: 'reportB', in: 30.05, out: 34.75, pan: [[30.05, 1540], [30.75, 1648], [32.1, 1664], [32.95, 168], [34.5, 232]] },
  { id: 'home', in: 34.35, out: 36.2, pan: [[34.35, 0], [36.0, 36]] },
  { id: 'master', in: 35.8, out: 39.75, pan: [[35.8, 0], [38.9, 44]] },
  { id: 'masterwhy', in: 39.35, out: 42.5, pan: [[39.3, 44], [42.0, 70]] },
  { id: 'skill', in: 42.1, out: 45.2, pan: [[42.1, 60], [43.4, 133]] },
  { id: 'skillright', in: 44.8, out: 47.5, pan: [[44.8, 520], [45.6, 599]] },
  { id: 'learn', in: 47.1, out: 50.75, pan: [[47.1, 0], [50.4, 330]] },
  { id: 'progress', in: 50.35, out: 53.85, pan: [[50.35, 40], [53.5, 330]] },
  { id: 'weekly', in: 53.45, out: 57.5, pan: [[53.45, 0], [56.4, 250]] },
];
// taps on the phone screen: time, x, y in app points
const TAPS = [[9.85, 195, 425], [13.2, 262, 439], [STOP, 195, 462], [39.05, 300, 0], [44.3, 70, 0]];
const ic = (code, color) => `<i class="i" style="background:${color}">&#x${code};</i>`;
const STEPS = [
  { n: 1, a: 5.5, b: 16.0, h: 'Turn on recording', sub: 'One tap when a conversation starts.',
    chips: [[11.3, 'f454', '#EC2D5E', 'Asks for your microphone first'], [13.8, 'f578', '#22B07D', 'Only listens after you tap']] },
  { n: 2, a: 16.0, b: 24.8, h: 'Talk like you normally do', sub: 'Let people know you’re recording. Up to 3 minutes each time.',
    chips: [[20.1, 'f2e6', '#6C4BD8', 'You always see when it’s on'], [22.1, 'f59f', '#1C2033', 'Stop or cancel anytime']] },
  { n: 3, a: 24.8, b: 35.6, h: 'Get your report', sub: 'Ready seconds after each conversation.',
    chips: [[28.8, 'f24b', '#E5484D', 'Grammar mistakes'], [29.8, 'f1a5', '#3B82F6', 'Word choices'], [31.1, 'f212', '#F59E0B', 'Filler words'], [32.2, 'f58c', '#22B07D', 'More natural phrasing']] },
  { n: 4, a: 35.6, b: 47.0, h: 'Learn from your mistakes', sub: 'Lango shows what went wrong, and why.',
    chips: [[38.7, 'f1c0', '#F5B301', 'Explained in your own language'], [42.3, 'f454', '#EC2D5E', 'New sentences to say out loud']] },
  { n: 5, a: 47.0, b: 56.5, h: 'Improve every day', sub: '',
    chips: [[47.5, 'f24b', '#8B90A7', 'No hours of studying'], [49.3, 'f24b', '#8B90A7', 'No artificial exercises'], [51.4, 'f21e', '#22B07D', 'Just your real conversations']] },
];
const HOOK_END = 5.3, END0 = 56.5;

// ---------- build ----------
let META, layers = {}, textEls = [];
async function build() {
  META = await (await fetch('a/meta.json')).json();
  for (const s of SCREENS) {
    const m = META[s.id]; const el = document.createElement('div'); el.className = 'abs layer';
    const bodyH = 844 - m.top - m.bot;
    el.innerHTML = `${m.top ? `<img class="top" src="a/${s.id}-top.jpg">` : ''}<div class="body" style="top:${m.top}px;height:${bodyH}px"><img src="a/${s.id}.jpg"></div>${m.bot ? `<img class="bot" src="a/${s.id}-bot.jpg">` : ''}`;
    $('layers').appendChild(el); layers[s.id] = { el, img: el.querySelector('.body img'), max: Math.max(0, m.h - bodyH) };
  }
  for (const st of STEPS) {
    const el = document.createElement('div'); el.className = 'abs blk'; el.style.cssText = 'left:0;top:0;width:100%';
    el.innerHTML = `<div id="head"><span class="pill">STEP ${st.n} OF 5</span><span class="dots">${[1, 2, 3, 4, 5].map((k) => `<span style="${k <= st.n ? 'background:#EC2D5E' : ''}${k === st.n ? ';width:2.4em' : ''}"></span>`).join('')}</span></div><div class="h">${st.h}</div>${st.sub ? `<div class="sub">${st.sub}</div>` : ''}<div class="chips">${st.chips.map((c) => `<span class="chip">${ic(c[1], c[2])}${c[3]}</span>`).join('')}</div>`;
    $('text').appendChild(el); textEls.push({ st, el, parts: [el.querySelector('#head'), el.querySelector('.h'), el.querySelector('.sub')].filter(Boolean), chips: [...el.querySelectorAll('.chip')] });
  }
  $('bubbles').innerHTML = `<div class="abs bub l" id="bu1" style="left:0;top:0">How was your weekend?</div><div class="abs bub r" id="bu2" style="right:0;top:2.6em">We <span class="fixw" id="fixw"><span id="wrong" class="abs" style="left:0;top:0">was</span><span id="right" class="abs" style="left:0;top:0;color:#17A673;font-weight:700">were</span></span> at the beach all day!</div><div class="abs bub l" id="bu3" style="left:0;top:5.2em">Sounds amazing!</div>`;
  $('hooktitle').innerHTML = ['Your', 'everyday', 'conversations', 'are', 'your', 'English', 'lessons.'].map((w) => `<span class="hw" style="display:inline-block;margin:0 .13em">${w}</span>`).join('');
  await document.fonts.ready;
  META.fw = [$('wrong').offsetWidth, $('right').offsetWidth];
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
}
const ready = build();

const frameAt = (list, ms) => { let f = list[0]; for (const x of list) { if (x.t <= ms) f = x; else break; } return f; };
let lastFlip = '';
window.renderAt = async (t) => {
  await ready;
  const W = innerWidth, H = innerHeight;
  // background blobs drift slowly
  $('b1').style.transform = `translate(${Math.sin(t * 0.21) * 70}px,${Math.cos(t * 0.17) * 50}px)`;
  $('b2').style.transform = `translate(${Math.cos(t * 0.19) * 60}px,${Math.sin(t * 0.23) * 60}px)`;
  $('b3').style.transform = `translate(${Math.sin(t * 0.13 + 1) * 90}px,${Math.cos(t * 0.11) * 40}px)`;

  // ----- hook and end card (brand gradient) -----
  const hook = 1 - E.io(pr(t, HOOK_END - 0.55, HOOK_END + 0.15));
  const end = E.io(pr(t, END0, END0 + 0.6));
  const g = Math.max(t < 10 ? hook : 0, end);
  $('grad').style.opacity = g; $('grad').style.display = g > 0 ? 'block' : 'none';
  // bubbles
  const bl = t < 10 ? hook : 0;
  const lift = E.io(pr(t, 2.6, 3.3));
  $('bubbles').style.display = bl > 0 ? 'block' : 'none';
  $('bubbles').style.opacity = bl * (1 - 0.72 * lift);
  $('bubbles').style.transform = `translateY(${-lift * (V ? 110 : 40)}px) scale(${1 - 0.08 * lift})`;
  [['bu1', 0.25], ['bu2', 0.95], ['bu3', 1.75]].forEach(([id, at]) => { const k = E.back(pr(t, at, at + 0.5)); $(id).style.opacity = cl(pr(t, at, at + 0.25)); $(id).style.transform = `translateY(${(1 - k) * 40}px) scale(${0.9 + 0.1 * k})`; });
  const fix = E.out(pr(t, 2.05, 2.45));
  $('wrong').style.cssText = `position:absolute;left:0;top:0;color:${fix > 0.05 ? '#E5484D' : 'inherit'};opacity:${1 - fix};text-decoration:${t > 1.7 ? 'underline wavy #E5484D' : 'none'};text-underline-offset:.18em`;
  $('right').style.opacity = fix; $('right').style.transform = `translateY(${(1 - fix) * 14}px)`;
  $('fixw').style.width = (META.fw[0] + (META.fw[1] - META.fw[0]) * E.io(pr(t, 1.85, 2.1))) + 'px';
  // hook title, word by word
  const hw = document.querySelectorAll('.hw');
  $('hooktitle').style.display = bl > 0 ? 'block' : 'none'; $('hooktitle').style.opacity = bl;
  hw.forEach((el, i) => { const a = 2.75 + i * 0.13; const k = E.out(pr(t, a, a + 0.5)); el.style.opacity = k; el.style.transform = `translateY(${(1 - k) * 36}px)`; });
  // logo: top on the hook, centre on the end card
  const lg = $('logo');
  if (t < 10) { lg.style.display = bl > 0 ? 'block' : 'none'; lg.style.opacity = bl * cl(pr(t, 0, 0.4)); lg.style.top = (V ? 120 : 60) + 'px'; lg.style.transform = `scale(0.6)`; }
  else { const k = E.back(pr(t, END0 + 0.35, END0 + 0.95)); lg.style.display = end > 0 ? 'block' : 'none'; lg.style.opacity = cl(pr(t, END0 + 0.35, END0 + 0.6)); lg.style.top = (V ? 470 : 150) + 'px'; lg.style.transform = `scale(${0.7 + 0.3 * k})`; }
  [['endtitle', END0 + 0.6], ['endsub', END0 + 1.5], ['endfoot', END0 + 2.3]].forEach(([id, at]) => { const k = E.out(pr(t, at, at + 0.6)); const el = $(id); el.style.display = end > 0 ? 'block' : 'none'; el.style.opacity = k; el.style.transform = `translateY(${(1 - k) * 30}px)`; });

  // ----- phone -----
  const pin = E.out(pr(t, HOOK_END - 0.25, HOOK_END + 0.75));
  const pout = E.io(pr(t, END0 - 0.1, END0 + 0.6));
  const ph = $('phone');
  ph.style.opacity = t < HOOK_END - 0.25 ? 0 : 1;
  const off = (1 - pin) * (V ? 420 : 520) + pout * 60;
  ph.style.transform = `translateY(${off}px) scale(${0.94 + 0.06 * pin - 0.04 * pout})`;
  // the recording itself: real frames of the Record screen
  const F = META.frames; let f;
  if (t < 6.5) f = F.pre[0];
  else if (t < REC0) f = frameAt(F.pre, (t - 6.5) * 1000);
  else if (t < STOP + 0.12) f = frameAt(F.rec, (t - REC0) * 1000);
  else f = frameAt(F.busy, (t - STOP - 0.12) * 1000);
  if (f.n !== lastFlip) { lastFlip = f.n; const im = $('flipimg'); im.src = 'a/f/' + f.n; await im.decode().catch(() => {}); }
  // other screens slide in over the last one
  for (const s of SCREENS) {
    const L = layers[s.id]; const on = t >= s.in - 0.01 && t < s.out;
    L.el.style.display = on ? 'block' : 'none'; if (!on) continue;
    const k = E.out(pr(t, s.in, s.in + 0.4));
    L.el.style.opacity = cl(pr(t, s.in, s.in + 0.28));
    L.el.style.transform = `translateY(${(1 - k) * 26}px)`;
    L.img.style.transform = `translateY(${-Math.min(L.max, Math.max(0, kf(t, s.pan)))}px)`;
  }
  // microphone question (drawn, generic)
  const pm = Math.min(E.out(pr(t, 10.6, 11.0)), 1 - E.io(pr(t, 13.3, 13.5)));
  $('dim').style.display = $('perm').style.display = pm > 0 ? 'block' : 'none';
  $('dim').style.opacity = pm; $('perm').style.opacity = pm; $('perm').style.transform = `scale(${0.9 + 0.1 * pm})`;
  // taps
  let dot = 0, ring = 0, tx = 0, ty = 0, rk = 0;
  for (const [at, x, y0] of TAPS) {
    let y = y0;
    if (at === 39.05) y = 52 + (352 - 52) - kf(at, SCREENS[3].pan);
    if (at === 44.3) y = 52 + (890 - 52) - kf(at, SCREENS[5].pan);
    const a = pr(t, at - 0.35, at), b = pr(t, at, at + 0.5);
    if (t >= at - 0.35 && t <= at + 0.5) { dot = Math.min(E.out(a), 1 - b); rk = b; ring = b > 0 ? 1 - b : 0; tx = x; ty = y; }
  }
  $('tapdot').style.cssText = `left:${tx}px;top:${ty}px;opacity:${dot};transform:scale(${1.25 - 0.25 * dot})`;
  $('tapring').style.cssText = `left:${tx}px;top:${ty}px;opacity:${ring};transform:scale(${1 + rk * 1.6})`;

  // ----- step text -----
  for (const T of textEls) {
    const { st, el } = T; const on = t >= st.a - 0.05 && t <= st.b + 0.05;
    el.style.display = on ? 'block' : 'none'; if (!on) continue;
    const outK = E.io(pr(t, st.b - 0.35, st.b));
    T.parts.forEach((p, i) => { const k = E.out(pr(t, st.a + 0.1 + i * 0.12, st.a + 0.65 + i * 0.12)); p.style.opacity = k * (1 - outK); p.style.transform = `translateY(${(1 - k) * 28 - outK * 14}px)`; });
    T.chips.forEach((c, i) => { const at = st.chips[i][0]; const k = E.back(pr(t, at, at + 0.45)); c.style.opacity = cl(pr(t, at, at + 0.2)) * (1 - outK); c.style.transform = `translateY(${(1 - k) * 18}px) scale(${0.86 + 0.14 * k})`; });
  }
  $('text').style.display = t > HOOK_END - 0.3 && t < END0 + 0.2 ? 'block' : 'none';
};
