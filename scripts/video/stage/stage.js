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
const TOTAL = 60;

// ---------- timeline (seconds). The narration starts its lines at 0.6, 5.2, 10.6, 16.8, 24.2, 31.6, 37.6, 44.2, 50.6, 57.2 ----------
const DAY0 = 10.5, HOOK_END = 4.9, END0 = 50.3, TAP_COACH = 8.4, VP0 = 16.3, VP1 = 23.9, NIGHT0 = 31.2, NIGHT1 = 37.3, TAP_START = 39.6, TAP_CHECK = 40.9;
let SCREENS = [], TAPS = [];
function plan() {
  SCREENS = [
    { id: 'homeoff', in: 0, out: 9.0, pan: [[0, 0]] },
    { id: 'homeon', in: 8.55, out: 17.0, pan: [[8.55, 0]] },
    { id: 'report', in: 23.4, out: 31.8, pan: [[24.2, 0], [25.0, 0], [25.9, 520], [26.4, 540], [27.3, 900], [29.0, 940], [30.0, 1610], [31.5, 1640]] },
    { id: 'daily', in: 31.4, out: 34.5, pan: [[31.6, 0], [34.3, 147]] },
    { id: 'performance', in: 34.1, out: 37.9, pan: [[34.3, 0], [36.2, 0], [37.6, 150]] },
    { id: 'learn', in: 37.5, out: 40.0, pan: [[37.6, 0], [38.4, 0], [39.2, 110]] },
    { id: 'before', in: 39.75, out: 41.2, pan: [[39.75, 0]] },
    { id: 'c1', in: 41.1, out: 41.22, pan: [[0, 0]], cut: true },
    { id: 'c2', in: 41.22, out: 41.5, pan: [[0, 0]], cut: true },
    { id: 'c3', in: 41.5, out: 43.1, pan: [[0, 0]], cut: true },
    { id: 'c4', in: 43.1, out: 43.25, pan: [[0, 0]], cut: true },
    { id: 'c6', in: 43.25, out: 44.3, pan: [[0, 0]], cut: true },
    { id: 'performance', key: 'improve', in: 43.9, out: 51.2, pan: [[43.9, 620], [46.0, 640], [47.6, 1240], [48.4, 1270], [50.4, 1560]] },
  ];
  // taps on the phone screen: time, x, y in app points
  TAPS = [[TAP_COACH, 195, 312], [TAP_START, 195, 596 - 110], [TAP_CHECK, 195, 815]];
}
const ic = (code, color) => `<i class="i" style="background:${color}">&#x${code};</i>`;
const STEPS = [
  { pill: 'DURING YOUR DAY', a: 5.0, b: 10.55, h: 'Turn on the Live Coach', sub: 'One tap before your day starts.', chips: [] },
  { pill: 'WHILE IT IS ON', a: 10.55, b: 16.4, h: 'Your conversations, tracked', sub: 'While the coach is on and the app is open.',
    chips: [[13.4, 'f2e6', '#EC2D5E', 'A sign always shows it'], [14.7, 'f4e7', '#F5835A', 'Turn it off any time']] },
  { pill: 'VOICE FINGERPRINT', a: 16.4, b: 23.9, h: 'Your voiceprint', sub: 'In recordings with others, it focuses on you.', chips: [] },
  { pill: 'AFTER YOU TALK', a: 23.9, b: 31.3, h: 'Your mistakes, sorted', sub: 'From what you actually said.',
    chips: [[27.6, 'f113', '#E5484D', 'Grammar'], [28.6, 'f5b0', '#3B82F6', 'Word choice'], [29.6, 'f212', '#F59E0B', 'Filler words']] },
  { pill: 'AT WORK AND EVERY DAY', a: 31.1, b: 37.3, h: 'Speak with more confidence', sub: 'Meetings and daily conversations. Communicate better.', chips: [] },
  { pill: 'THEN PRACTISE', a: 37.3, b: 43.9, h: 'Your speaking profile', sub: 'Learn from your daily mistakes.',
    chips: [[38.7, 'f3bb', '#1C2033', 'Your training plan'], [43.0, 'f595', '#F5B301', 'Earn points']] },
  { pill: 'WEEK BY WEEK', a: 43.9, b: 50.4, h: 'See yourself improve', sub: '',
    chips: [[46.3, 'f49f', '#3B82F6', 'With your team'], [47.2, 'f1b1', '#1C2033', 'With your manager'], [48.3, 'f212', '#EC2D5E', 'In meetings']] },
];
// Conversations from one day, while the coach is on (drawn: these are examples, not app screens).
const DAY = [
  { at: 10.7, y: 232, side: 'left', icon: 'f49f', when: '9:15 · Team meeting', says: [['me', '<u>We was</u> discussing the new plan.'], ['', 'Good idea. Send it to me.']] },
  { at: 11.85, y: 512, side: 'right', icon: 'f1d8', when: '11:30 · Client call', says: [['', 'How long have you been there?'], ['me', '<u>I am working</u> here since two years.']] },
  { at: 13.0, y: 792, side: 'left', icon: 'f361', when: '13:00 · Lunch with friends', says: [['', 'How was your weekend?'], ['me', 'We <u>was</u> at the beach!']] },
  { at: 14.15, y: 1072, side: 'right', icon: 'f1b1', when: '16:45 · With your manager', says: [['', 'Is the report ready?'], ['me', 'Um, she <u>said me</u> to finish it.']] },
];
const WHO = [[18.6, 'f49f', '#3B82F6', 'Meetings'], [19.6, 'f361', '#F5835A', 'Friends'], [20.6, 'f1b1', '#22B07D', 'Sales calls']];
const SAMPLE = [[24.2, 31.0], [44.2, 50.2], [37.7, 43.6]];
const frame = async (id, dir, n) => { const src = `a/${dir}/${String(n).padStart(3, '0')}.jpg`; const im = $(id); if (im.getAttribute('src') !== src) { im.src = src; await im.decode(); } };

// ---------- build ----------
let META, layers = {}, textEls = [];
async function build() {
  META = await (await fetch('a/meta.json')).json();
  plan();
  for (const s of SCREENS) {
    const m = META[s.id]; const el = document.createElement('div'); el.className = 'abs layer';
    const bodyH = 844 - m.top - m.bot;
    el.innerHTML = `${m.top ? `<img class="top" src="a/${s.id}-top.jpg">` : ''}<div class="body" style="top:${m.top}px;height:${bodyH}px"><img src="a/${s.id}.jpg"></div>${m.bot ? `<img class="bot" src="a/${s.id}-bot.jpg">` : ''}`;
    $('layers').appendChild(el); layers[s.key || s.id] = { el, img: el.querySelector('.body img'), max: Math.max(0, m.h - bodyH) };
  }
  for (const st of STEPS) {
    const el = document.createElement('div'); el.className = 'abs blk'; el.style.cssText = 'left:0;top:0;width:100%';
    el.innerHTML = `<div id="head"><span class="pill">${st.pill}</span></div><div class="h">${st.h}</div>${st.sub ? `<div class="sub">${st.sub}</div>` : ''}<div class="chips">${st.chips.map((c) => `<span class="chip">${ic(c[1], c[2])}${c[3]}</span>`).join('')}</div>`;
    $('text').appendChild(el); textEls.push({ st, el, parts: [el.querySelector('#head'), el.querySelector('.h'), el.querySelector('.sub')].filter(Boolean), chips: [...el.querySelectorAll('.chip')] });
  }
  for (const c of DAY) {
    const side = c.side === 'left' ? 'left:60px' : 'right:60px';
    const g = document.createElement('div'); g.className = 'conv';
    g.innerHTML = `<div class="when" style="${side};top:${c.y}px"><i class="i">&#x${c.icon};</i>${c.when}</div>` + c.says.map((m, i) => `<div class="say ${m[0]}" style="${c.side === 'left' ? `left:${60 + i * 130}px` : `right:${60 + (1 - i) * 90}px`};top:${c.y + 80 + i * 98}px">${m[1]}</div>`).join('');
    $('day').appendChild(g);
  }
  $('wave').innerHTML = Array.from({ length: 15 }, () => '<i></i>').join('');
  $('who').innerHTML = WHO.map((w) => `<span><i class="i" style="background:${w[2]}">&#x${w[1]};</i>${w[3]}</span>`).join('');
  let stars = '<b class="moon"></b>';
  for (let i = 0; i < 60; i++) { const r = 2 + (i % 3); stars += `<b style="left:${(i * 379) % 1080}px;top:${(i * 211) % 1900}px;width:${r}px;height:${r}px"></b>`; }
  $('night').innerHTML = stars;
  $('bubbles').innerHTML = `<div class="abs bub l" id="bu1" style="left:0;top:0">How was your weekend?</div><div class="abs bub r" id="bu2" style="right:0;top:2.6em">We <span class="fixw" id="fixw"><span id="wrong" class="abs" style="left:0;top:0">was</span><span id="right" class="abs" style="left:0;top:0;color:#17A673;font-weight:700">were</span></span> at the beach all day!</div><div class="abs bub l" id="bu3" style="left:0;top:5.2em">Sounds amazing!</div>`;
  $('hooktitle').innerHTML = ['Your', 'everyday', 'conversations', 'are', 'your', 'English', 'lessons.'].map((w) => `<span class="hw" style="display:inline-block;margin:0 .13em">${w}</span>`).join('');
  await document.fonts.ready;
  META.fw = [$('wrong').offsetWidth, $('right').offsetWidth];
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
}
const ready = build();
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
  // the real footage behind the hook: seen alone first, then the chat, then the title
  const vid = t < 10 ? hook : 0;
  $('vid').style.display = vid > 0 ? 'block' : 'none'; $('vid').style.opacity = vid;
  if (vid > 0) {
    await frame('vidimg', 'bg', Math.min(158, Math.round(t * 30)));
    $('vidimg').style.transform = `scale(${1 + 0.012 * t})`;
    // the second moment: someone in a meeting on the laptop
    const two = E.io(pr(t, 2.55, 2.85));
    $('vidimg2').style.opacity = two; $('vidimg').style.opacity = 1 - two;
    if (two > 0) { await frame('vidimg2', 'bg2', Math.max(0, Math.min(77, Math.round((t - 2.55) * 30)))); $('vidimg2').style.transform = `scale(${1 + 0.02 * (t - 2.55)})`; }
  }
  const lift = E.io(pr(t, 2.65, 3.0));
  $('bubbles').style.display = bl > 0 ? 'block' : 'none';
  $('bubbles').style.opacity = bl * (1 - lift);
  $('bubbles').style.transform = `translateY(${-lift * 60}px) scale(${1 - 0.06 * lift})`;
  [['bu1', 0.9], ['bu2', 1.45], ['bu3', 2.0]].forEach(([id, at]) => { const k = E.back(pr(t, at, at + 0.5)); $(id).style.opacity = cl(pr(t, at, at + 0.25)); $(id).style.transform = `translateY(${(1 - k) * 40}px) scale(${0.9 + 0.1 * k})`; });
  const fix = E.out(pr(t, 2.15, 2.5));
  $('wrong').style.cssText = `position:absolute;left:0;top:0;color:${fix > 0.05 ? '#E5484D' : 'inherit'};opacity:${1 - fix};text-decoration:${t > 1.8 ? 'underline wavy #E5484D' : 'none'};text-underline-offset:.18em`;
  $('right').style.opacity = fix; $('right').style.transform = `translateY(${(1 - fix) * 14}px)`;
  $('fixw').style.width = (META.fw[0] + (META.fw[1] - META.fw[0]) * E.io(pr(t, 1.95, 2.2))) + 'px';
  // hook title, word by word
  const hw = document.querySelectorAll('.hw');
  $('hooktitle').style.display = bl > 0 ? 'block' : 'none'; $('hooktitle').style.opacity = bl;
  hw.forEach((el, i) => { const a = 2.85 + i * 0.1; const k = E.out(pr(t, a, a + 0.5)); el.style.opacity = k; el.style.transform = `translateY(${(1 - k) * 36}px)`; });
  // logo: top on the hook, centre on the end card
  const lg = $('logo');
  if (t < 10) { lg.style.display = bl > 0 ? 'block' : 'none'; lg.style.opacity = bl * cl(pr(t, 0, 0.4)) * (1 - E.io(pr(t, 2.55, 2.85))); lg.style.top = (V ? 120 : 60) + 'px'; lg.style.transform = `scale(0.6)`; }
  else { const k = E.back(pr(t, 55.5, 56.1)); lg.style.display = end > 0 ? 'block' : 'none'; lg.style.opacity = cl(pr(t, 55.5, 55.75)); lg.style.top = (V ? 720 : 300) + 'px'; lg.style.transform = `scale(${0.7 + 0.3 * k})`; }
  [['endtitle', 50.8, 55.1], ['endname', 55.9], ['slogan', 56.8], ['endfoot', 57.9]].forEach(([id, at, until]) => { const k = E.out(pr(t, at, at + 0.6)); const el = $(id); el.style.display = end > 0 ? 'block' : 'none'; el.style.opacity = k * (until ? 1 - E.io(pr(t, until, until + 0.4)) : 1); el.style.transform = `translateY(${(1 - k) * 30}px)`; });

  // ----- night -----
  // speaking with confidence in a meeting: real footage, the phone steps aside
  const conf = Math.min(E.io(pr(t, NIGHT0 - 0.3, NIGHT0 + 0.3)), 1 - E.io(pr(t, NIGHT1 - 0.3, NIGHT1 + 0.2)));
  $('night').style.display = 'none';
  $('conf').style.display = conf > 0 ? 'block' : 'none'; $('conf').style.opacity = conf;
  if (conf > 0) { await frame('confimg', 'conf', Math.max(0, Math.min(209, Math.round((t - NIGHT0 + 0.3) * 30)))); $('confimg').style.transform = `scale(${1 + 0.008 * (t - NIGHT0 + 0.3)})`; }
  document.body.classList.toggle('night', conf > 0.5);
  // the ending: someone happy, speaking with confidence
  const happy = Math.min(E.io(pr(t, END0, END0 + 0.6)), 1 - E.io(pr(t, 55.2, 55.9)));
  $('endv').style.display = happy > 0 ? 'block' : 'none'; $('endv').style.opacity = happy;
  if (happy > 0) { await frame('endimg', 'end', Math.max(0, Math.min(299, Math.round((t - END0) * 30)))); $('endimg').style.transform = `scale(${1 + 0.008 * (t - END0)})`; }

  // ----- phone (steps aside for the voiceprint card, which is drawn) -----
  const pin = E.out(pr(t, HOOK_END - 0.25, HOOK_END + 0.75));
  const pout = E.io(pr(t, END0 - 0.1, END0 + 0.6));
  const away = Math.min(E.io(pr(t, DAY0 - 0.35, DAY0 + 0.15)), 1 - E.io(pr(t, VP1 - 0.4, VP1 + 0.2)));
  const ph = $('phone');
  ph.style.opacity = (t < HOOK_END - 0.25 ? 0 : 1) * (1 - away) * (1 - conf);
  const off = (1 - pin) * 420 + pout * 60 + away * 90;
  ph.style.transform = `translateY(${off}px) scale(${0.94 + 0.06 * pin - 0.04 * pout - 0.08 * away})`;
  $('flip').style.display = 'none';
  // screens slide in over the last one; the celebration frames simply follow each other
  for (const s of SCREENS) {
    const L = layers[s.key || s.id]; const on = t >= s.in - 0.001 && t < s.out;
    L.el.style.display = on ? 'block' : 'none'; if (!on) continue;
    const slide = !s.cut && s.in > 0;
    const k = slide ? E.out(pr(t, s.in, s.in + 0.4)) : 1;
    L.el.style.opacity = slide ? cl(pr(t, s.in, s.in + 0.28)) : 1;
    L.el.style.transform = `translateY(${(1 - k) * 26}px)`;
    L.img.style.transform = `translateY(${-Math.min(L.max, Math.max(0, kf(t, s.pan)))}px)`;
  }
  // the app's own short shake when an answer is right
  const sh = t > 41.2 && t < 41.55 ? Math.sin((t - 41.2) * 55) * 8 * (1 - pr(t, 41.2, 41.55)) : 0;
  $('layers').style.transform = `translateX(${sh}px)`;
  $('dim').style.display = $('perm').style.display = 'none';
  // taps
  let dot = 0, ring = 0, tx = 0, ty = 0, rk = 0;
  for (const [at, x, y] of TAPS) {
    const a = pr(t, at - 0.35, at), b = pr(t, at, at + 0.5);
    if (t >= at - 0.35 && t <= at + 0.5) { dot = Math.min(E.out(a), 1 - b); rk = b; ring = b > 0 ? 1 - b : 0; tx = x; ty = y; }
  }
  $('tapdot').style.cssText = `left:${tx}px;top:${ty}px;opacity:${dot};transform:scale(${1.25 - 0.25 * dot})`;
  $('tapring').style.cssText = `left:${tx}px;top:${ty}px;opacity:${ring};transform:scale(${1 + rk * 1.6})`;

  // ----- the day, heard while the coach is on: the sign stays, the conversations pop up one after another -----
  const dayOut = E.io(pr(t, 15.9, 16.3));
  $('day').style.display = t > DAY0 - 0.1 && t < 16.35 ? 'block' : 'none';
  const sg = E.out(pr(t, DAY0, DAY0 + 0.45));
  $('sign').style.opacity = sg * (1 - dayOut); $('sign').style.transform = `translateY(${(1 - sg) * -30}px)`;
  $('sign').firstElementChild.style.opacity = 0.45 + 0.55 * Math.abs(Math.sin(t * 2.6));
  [...document.querySelectorAll('#day .conv')].forEach((g, i) => {
    [...g.children].forEach((el, j) => {
      const at = DAY[i].at + j * 0.3; const k = E.back(pr(t, at, at + 0.45));
      el.style.opacity = cl(pr(t, at, at + 0.18)) * (1 - dayOut);
      el.style.transform = `translateY(${(1 - k) * 34}px) scale(${0.88 + 0.12 * k})`;
    });
  });

  // ----- voiceprint -----
  const vp = vis(t, VP0 + 0.1, VP1, 0.6, 0.35);
  $('vp').style.display = vp > 0 ? 'block' : 'none'; $('vp').style.opacity = vp; $('vp').style.transform = `translateY(${(1 - vp) * 50}px)`;
  [...document.querySelectorAll('#wave i')].forEach((el, i) => { el.style.height = (14 + 82 * Math.abs(Math.sin(t * 3.1 + i * 0.75) * Math.sin(t * 1.3 + i * 0.31)) * (1 - Math.abs(i - 7) / 11)) + 'px'; });
  // the fingerprint fills from the bottom while the voice is being recorded, then it is known
  const known = E.io(pr(t, 17.0, 18.9)); const ok = E.out(pr(t, 18.9, 19.3));
  $('fpon').style.clipPath = `inset(${110 + 250 * (1 - known)}px 0 0 0)`;
  $('scan').style.top = `${110 + 250 * (1 - known)}px`; $('scan').style.opacity = known > 0 ? 1 - ok : 0;
  $('ring').style.transform = `scale(${1 + 0.05 * Math.sin(Math.PI * ok)})`;
  $('recdot').style.opacity = 0.35 + 0.65 * Math.abs(Math.cos(t * 3.4));
  $('you1').style.opacity = 1 - ok; $('you2').style.opacity = ok;
  [...document.querySelectorAll('#who span')].forEach((el, i) => { const at = WHO[i][0]; const k = E.back(pr(t, at, at + 0.45)); el.style.opacity = cl(pr(t, at, at + 0.2)); el.style.transform = `translateY(${(1 - k) * 24}px) scale(${0.85 + 0.15 * k})`; });

  // ----- "Sample data" on every screen with numbers -----
  const sm = Math.max(...SAMPLE.map(([a, b]) => vis(t, a, b)));
  $('sample').style.display = sm > 0 ? 'block' : 'none'; $('sample').style.opacity = sm;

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
