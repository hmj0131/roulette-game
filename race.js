// 경주 엔진: 화면과 무관한 순수 로직 (test.js가 Node에서 그대로 실행한다)
const W = 1000, GATE = 320, STEP = 1 / 240, MAX_MARBLES = 300;

// "홍길동, 김철수*3" 또는 줄바꿈 목록을 구슬 이름 배열로 바꾼다
function parseNames(text) {
  const names = [];
  let over = false;
  for (const raw of text.split(/[\n,]/)) {
    const s = raw.trim();
    if (!s) continue;
    const m = s.match(/^(.+?)\s*\*\s*(\d+)$/);
    const count = m ? Number(m[2]) : 1;
    if (names.length + count > MAX_MARBLES) { over = true; break; }
    for (let i = 0; i < count; i++) names.push(m ? m[1] : s);
  }
  return { names, over };
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    // 나머지 연산의 치우침을 없애려고 범위를 넘는 난수는 버린다
    const n = i + 1, limit = Math.floor(2 ** 32 / n) * n, buf = new Uint32Array(1);
    do crypto.getRandomValues(buf); while (buf[0] >= limit);
    const j = buf[0] % n;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 계절 맵 구간. look은 자리 이름이라 계절마다 다른 그림(꽃, 조개, 도토리, 눈덩이)으로 그린다
const flower = (c, x, y, r, kick, look) => c.circles.push({ x, y, r, kick, look });
const SEASON = {
  blossoms(c, y) {
    [[170, 390, 610, 830], [80, 280, 500, 720, 920], [170, 390, 610, 830]].forEach((xs, row) => {
      for (const x of xs) flower(c, x, y + 80 + row * 150, 34, 350, row % 2 ? "tulip" : "blossom");
    });
    return 500;
  },
  daisies(c, y) {
    for (let row = 0; row < 6; row++)
      for (let x = row % 2 ? 150 : 100; x <= 900; x += 100) flower(c, x, y + 40 + row * 78, 15, 210, row % 3 === 1 ? "yellow" : "daisy");
    return 500;
  },
  clovers(c, y) {
    for (const [x, dy, half, w] of [[170, 140, 92, 2.2], [500, 140, 92, -2], [830, 140, 92, 2.2], [335, 390, 92, -1.8], [665, 390, 92, 1.8], [80, 430, 45, 3], [920, 430, 45, -3]])
      c.rotors.push({ x, y: y + dy, half, w });
    return 550;
  },
  // 바람에 흔들리는 잎
  breeze(c, y) {
    for (const [x, dy, w] of [[170, 80, 1.6], [500, 80, -1.6], [830, 80, 1.6], [335, 240, 1.9], [665, 240, -1.9], [170, 400, -1.6], [500, 400, 1.6], [830, 400, -1.6]])
      c.roofs.push({ x, y: y + dy, half: 75, amp: 45, w });
    for (const x of [75, 500, 925]) flower(c, x, y + 250, 24, 330, "blossom");
    return 500;
  },
  // 비스듬한 잎 사이로 지그재그
  foliage(c, y) {
    for (let row = 0; row < 5; row++)
      for (const x of row % 2 ? [190, 440, 690] : [60, 310, 560, 810]) {
        const top = y + 30 + row * 105, tilt = row % 2 ? -55 : 55;
        addLine(c, x, top + Math.max(0, -tilt), x + 130, top + Math.max(0, tilt), undefined, { kick: 150 });
        if (x < 800) flower(c, x + 185, top + 70, 13, 130, "bud"); // 벽 쪽은 비워 구슬이 빠져나가게 한다
      }
    return 570;
  },
  garden(c, y) {
    for (const [x, dy] of [[230, 120], [770, 120], [500, 330], [230, 540], [770, 540]]) flower(c, x, y + dy, 72, 320, "big");
    for (const [x, dy] of [[500, 100], [80, 330], [920, 330], [500, 560]]) c.rotors.push({ x, y: y + dy, half: 62, w: x > 500 ? -2.4 : 2.4 });
    return 660;
  },
};

// 겨울 전용 구간. 줄마다 반 칸씩 어긋나게 놓고 벽에는 얼음 조각을 붙여, 옆 틈으로 곧장 떨어지는 길이 없다
const flake = (c, x, y, half, w) => c.rotors.push({ x, y, half, w, flake: true });
// 벽에 붙은 얼음 조각: 비탈이 구슬을 안쪽으로 튕긴다
function shards(c, y, reach = 80, h = 130) {
  addPolygon(c, [[0, y], [reach, y + h * 0.6], [0, y + h]], "ice", 180);
  addPolygon(c, [[c.w, y], [c.w - reach, y + h * 0.6], [c.w, y + h]], "ice", 180);
}
const hexagon = (c, x, y, r) => addPolygon(c, Array.from({ length: 6 }, (_, i) => [x + r * Math.sin((i * Math.PI) / 3), y - r * Math.cos((i * Math.PI) / 3)]), "ice", 240);
const WINTER = {
  // 바람개비처럼 도는 눈송이
  flakes(c, y) {
    [[170, 500, 830], [335, 665], [170, 500, 830]].forEach((xs, row) =>
      xs.forEach((x) => flake(c, x, y + 120 + row * 225, 88, x < 500 ? -1.9 : 1.9))); // 벽 쪽 날개가 아래로 돌아야 구슬이 벽에 끼지 않는다
    shards(c, y + 215, 72, 140); shards(c, y + 620, 72, 140);
    for (const x of [335, 665]) { flower(c, x, y + 120, 30, 300, "bead"); flower(c, x, y + 570, 30, 300, "bead"); }
    return 720;
  },
  crystals(c, y) {
    for (let row = 0; row < 4; row++) {
      const top = y + 20 + row * 165;
      for (let x = row % 2 ? 200 : 100; x < c.w; x += 200) addPolygon(c, [[x, top], [x + 47, top + 66], [x, top + 132], [x - 47, top + 66]], "ice", 200);
      if (row % 2) shards(c, top, 70, 132);
    }
    return 680;
  },
  orbs(c, y) {
    for (let row = 0; row < 4; row++)
      for (let x = row % 2 ? 0 : 100; x <= c.w; x += 200) flower(c, x, y + 70 + row * 135, 44, 340, "orb");
    return 550;
  },
  beads(c, y) {
    for (let row = 0; row < 6; row++)
      for (let x = row % 2 ? 0 : 50; x <= c.w; x += 100) flower(c, x, y + 30 + row * 88, 14, 190, "bead");
    return 540;
  },
  // 번갈아 기운 얼음 막대
  slats(c, y) {
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 4; i++) {
        const top = y + 20 + row * 150, x = i * 250 + (row % 2 ? 100 : 0);
        addLine(c, x, row % 2 ? top + 52 : top, x + 150, row % 2 ? top : top + 52, undefined, { kick: 150 });
        // 벽 쪽 틈에는 알갱이를 벽에 붙여야 구슬이 끼지 않는다
        const gap = x + (row % 2 ? -50 : 200), edge = gap < 100 ? 0 : gap > 900 ? c.w : gap;
        flower(c, edge, top + 92, edge === gap ? 14 : 34, 270, "bead");
      }
    return 630;
  },
  plates(c, y) {
    for (const [row, hexes, flakes] of [[0, [250, 750], [500]], [1, [500], [195, 805]], [2, [250, 750], [500]]]) {
      for (const x of hexes) hexagon(c, x, y + 100 + row * 245, 82);
      for (const x of flakes) flake(c, x, y + 100 + row * 245, 72, x < 500 ? -2.2 : 2.2);
    }
    for (const x of [378, 622]) for (const dy of [222, 467, 712]) flower(c, x, y + dy, 21, 300, "bead");
    for (const x of [132, 868]) flower(c, x, y + 712, 20, 300, "bead");
    shards(c, y + 30, 110, 120); shards(c, y + 175, 60, 110); shards(c, y + 520, 110, 120);
    return 760;
  },
};
// 겨울 맵마다 한 번 나오는 큰 눈송이 둘. 가지가 성겨서 구슬이 결정 안으로 들어갔다가 돌면서 빠져나온다
function giants(c, top) {
  const y = top + 30;
  c.rotors.push({ x: 280, y: y + 240, half: 205, w: -0.8, flake: true, big: true }, { x: 720, y: y + 590, half: 205, w: 0.8, flake: true, big: true });
  flake(c, 640, y + 120, 60, 1.9); flake(c, 830, y + 130, 75, 1.9);
  flake(c, 360, y + 710, 60, -1.9); flake(c, 170, y + 700, 75, -1.9);
  for (const [x, dy, r] of [[535, -10, 20], [465, 840, 20], [710, 265, 26], [905, 300, 26], [290, 565, 26], [95, 530, 26]]) flower(c, x, y + dy, r, 300, "bead");
  for (const dy of [10, 360, 710]) shards(c, y + dy, 65, 110);
  return 910;
}
const SECTIONS = { ...SEASON, ...WINTER, giants };

// 모임 이름 글자. 가로세로 0~1 상자 안에서 굵은 획의 가운데 선을 적었다. |는 획 구분, @는 타원 호(중심 x,y, 반지름 x,y, 시작 각도, 끝 각도)
const GLYPHS = {
  A: "0,1 .5,0 1,1|.2,.64 .8,.64", B: "0,.47 .55,.47 @.55,.235,.36,.235,90,-90 0,0 0,1 .58,1 @.58,.735,.42,.265,90,-90", C: "@.5,.5,.5,.5,-42,-318", D: "0,0 .4,0 @.4,.5,.6,.5,-90,90 0,1 0,0",
  E: "1,0 0,0 0,1 1,1|0,.5 .85,.5", F: "1,0 0,0 0,1|0,.5 .82,.5", G: "@.5,.5,.5,.5,-42,-360 .55,.5", H: "0,0 0,1|1,0 1,1|0,.5 1,.5", I: ".5,0 .5,1",
  J: ".3,0 1,0|.72,0 .72,.68 @.37,.68,.35,.32,0,180", K: "0,0 0,1|1,0 0,.62|.36,.4 1,1", L: "0,0 0,1 .9,1", M: "0,1 0,0 .5,.65 1,0 1,1", N: "0,1 0,0 1,1 1,0", O: "@.5,.5,.5,.5,0,360",
  P: "0,1 0,0 .58,0 @.58,.28,.42,.28,-90,90 0,.56", Q: "@.5,.5,.5,.5,0,360|.62,.7 1,1.02", R: "0,1 0,0 .58,0 @.58,.28,.42,.28,-90,90 0,.56|.5,.56 1,1",
  S: "@.5,.25,.45,.25,-25,-270 @.5,.75,.48,.25,-90,155", T: "0,0 1,0|.5,0 .5,1", U: "0,0 0,.55 @.5,.55,.5,.45,180,0 1,0", V: "0,0 .5,1 1,0", W: "0,0 .22,1 .5,.3 .78,1 1,0", X: "0,0 1,1|1,0 0,1", Y: "0,0 .5,.5 1,0|.5,.5 .5,1", Z: "0,0 1,0 0,1 1,1",
  0: "@.5,.5,.42,.5,0,360", 1: ".2,.2 .55,0 .55,1", 2: "@.5,.28,.43,.28,-170,28 .03,1 1,1", 3: "@.46,.24,.42,.24,-150,90|@.46,.74,.48,.26,-90,150", 4: ".72,1 .72,0 0,.7 1,.7", 5: ".9,0 .17,0 .12,.46 @.48,.68,.48,.32,-138,150",
  6: ".72,0 .1,.55|@.5,.68,.45,.32,0,360", 7: "0,0 1,0 .35,1", 8: "@.5,.24,.37,.24,0,360|@.5,.74,.46,.26,0,360", 9: "@.5,.32,.45,.32,0,360|.92,.42 .35,1",
  ㄱ: "0,0 1,0 .88,1", ㄴ: "0,0 0,1 1,1", ㄷ: "1,0 0,0 0,1 1,1", ㄹ: "0,0 1,0 1,.5 0,.5 0,1 1,1", ㅁ: "0,0 1,0 1,1 0,1 0,0", ㅂ: "0,0 0,1 1,1 1,0|0,.5 1,.5", ㅅ: ".5,0 .45,.36 0,1|.46,.36 1,1", ㅇ: "@.5,.5,.5,.5,0,360",
  ㅈ: "0,0 1,0|.5,0 .46,.42 0,1|.47,.42 1,1", ㅊ: ".5,-.06 .5,.2|0,.2 1,.2|.5,.2 .46,.52 0,1|.47,.52 1,1", ㅋ: "0,0 1,0 .88,1|0,.48 .92,.48", ㅌ: "1,0 0,0 0,1 1,1|0,.5 .9,.5", ㅍ: "0,0 1,0|.28,0 .28,1|.72,0 .72,1|0,1 1,1", ㅎ: ".5,-.06 .5,.2|0,.2 1,.2|@.5,.7,.38,.3,0,360",
  ㅏ: "0,0 0,1|0,.45 1,.45", ㅑ: "0,0 0,1|0,.3 1,.3|0,.62 1,.62", ㅓ: "1,0 1,1|0,.45 1,.45", ㅕ: "1,0 1,1|0,.3 1,.3|0,.62 1,.62", ㅣ: ".5,0 .5,1",
  ㅐ: "0,0 0,1|1,0 1,1|0,.45 1,.45", ㅒ: "0,0 0,1|1,0 1,1|0,.3 1,.3|0,.62 1,.62", ㅔ: ".52,0 .52,1|1,0 1,1|0,.45 .52,.45", ㅖ: ".52,0 .52,1|1,0 1,1|0,.3 .52,.3|0,.62 .52,.62",
  ㅗ: "0,.9 1,.9|.5,.1 .5,.9", ㅛ: "0,.9 1,.9|.3,.1 .3,.9|.7,.1 .7,.9", ㅜ: "0,0 1,0|.5,0 .5,1", ㅠ: "0,0 1,0|.3,0 .3,1|.7,0 .7,1", ㅡ: "0,.5 1,.5",
  ㅘ: "0,.92 .64,.92|.32,.64 .32,.92|.82,0 .82,1|.82,.45 1,.45", ㅙ: "0,.92 .58,.92|.29,.64 .29,.92|.75,0 .75,1|1,0 1,1|.75,.45 1,.45", ㅚ: "0,.92 .76,.92|.38,.64 .38,.92|.96,0 .96,1",
  ㅝ: "0,.62 .76,.62|.34,.62 .34,1|.96,0 .96,1|.64,.82 .96,.82", ㅞ: "0,.62 .59,.62|.26,.62 .26,1|.77,0 .77,1|1,0 1,1|.5,.82 .77,.82", ㅟ: "0,.62 .76,.62|.38,.62 .38,1|.96,0 .96,1", ㅢ: "0,.84 .76,.84|.96,0 .96,1",
};
// 한글 첫소리, 가운뎃소리, 받침을 유니코드 순서로 적었다. 두 글자가 겹친 자음은 반쪽 둘을 나란히 그린다
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ", JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ", JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";
const PAIRS = { ㄲ: "ㄱㄱ", ㄸ: "ㄷㄷ", ㅃ: "ㅂㅂ", ㅆ: "ㅅㅅ", ㅉ: "ㅈㅈ", ㄳ: "ㄱㅅ", ㄵ: "ㄴㅈ", ㄶ: "ㄴㅎ", ㄺ: "ㄹㄱ", ㄻ: "ㄹㅁ", ㄼ: "ㄹㅂ", ㄽ: "ㄹㅅ", ㄾ: "ㄹㅌ", ㄿ: "ㄹㅍ", ㅀ: "ㄹㅎ", ㅄ: "ㅂㅅ" };
const VOWEL_WIDE = { ㅏ: 0.2, ㅑ: 0.2, ㅓ: 0.22, ㅕ: 0.22, ㅣ: 0.08, ㅐ: 0.24, ㅒ: 0.24, ㅔ: 0.4, ㅖ: 0.4 }; // 첫소리 오른쪽에 서는 모음의 너비
const isSyllable = (ch) => ch >= "가" && ch <= "힣";

// 모임 이름을 장애물로 만들 글자로 바꾼다: 한글은 자음과 모음을 모은 글자 그대로, 영어는 대문자, 숫자는 그대로
function groupLetters(text) {
  return [...text.normalize("NFC").toUpperCase()].filter((ch) => isSyllable(ch) || Object.hasOwn(GLYPHS, ch) || Object.hasOwn(PAIRS, ch));
}
// 글자를 이루는 낱자와 놓을 자리 [낱자, x, y, 너비, 높이]. 0~1 상자 기준이다
function letterParts(ch) {
  const put = (jamo, x, y, w, h) => (PAIRS[jamo] ? [[PAIRS[jamo][0], x, y, w * 0.41, h], [PAIRS[jamo][1], x + w * 0.59, y, w * 0.41, h]] : [[jamo, x, y, w, h]]);
  if (!isSyllable(ch)) return put(ch, 0, 0, 1, 1);
  const code = ch.charCodeAt(0) - 0xac00, cho = CHO[Math.floor(code / 588)], jung = JUNG[Math.floor(code / 28) % 21], jong = JONG[code % 28];
  const tall = jong === " " ? 1 : 0.6, wide = VOWEL_WIDE[jung], parts = [];
  if (wide) parts.push(...put(cho, 0, 0.06 * tall, 0.85 - wide, 0.8 * tall), [jung, 1 - wide, 0, wide, tall]);
  else if ("ㅗㅛㅜㅠㅡ".includes(jung)) parts.push(...put(cho, 0.14, 0, 0.72, 0.42 * tall), [jung, 0, 0.6 * tall, 1, 0.4 * tall]);
  else parts.push(...put(cho, 0, 0, Number(GLYPHS[jung].match(/ (\S+?),/)[1]), 0.42 * tall), [jung, 0, 0, 1, tall]); // ㅘ, ㅝ 등: 가로획 너비만큼 첫소리를 얹는다
  if (jong !== " ") parts.push(...put(jong, 0.08, 0.75, 0.84, 0.25));
  return parts;
}

// 충돌 계산은 늘 위쪽 끝점이 먼저 온다고 여긴다
function addLine(c, x1, y1, x2, y2, tone, shape) {
  const s = y1 <= y2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
  s.tone = tone; s.shape = shape;
  c.segs.push(s);
}
function addPolygon(c, points, fill, kick) {
  const shape = { points, fill, kick, y: Math.min(...points.map((p) => p[1])) };
  c.shapes.push(shape);
  points.forEach(([x, y], i) => addLine(c, x, y, ...points[(i + 1) % points.length], "shape", shape));
}

// 두꺼운 획 하나. 화면은 strokes를 그리고, 구슬은 같은 모양의 선에 부딪힌다. mid는 휘어진 판에서 통째로 옮길 기준 높이
function thickStroke(c, pts, half, tone, kick, mid) {
  // 호가 앞 점과 같은 자리에서 시작하면 길이 0인 선이 생기므로 겹친 점을 뺀다
  pts = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.5);
  const shape = { kick };
  c.strokes.push({ pts, half, tone, mid, y: Math.min(...pts.map((p) => p[1])) });
  for (let i = 1; i < pts.length; i++) {
    addLine(c, ...pts[i - 1], ...pts[i], tone, shape);
    Object.assign(c.segs.at(-1), { half, mid });
  }
}
function drawLetter(c, letter, left, top, wide, tall, half) {
  const parts = letterParts(letter), mid = top + tall / 2;
  // 낱자가 여럿이면 획을 가늘게 하고, 바깥 크기는 다른 글자와 같게 맞춘다
  const thin = parts.length > 1 || "ㅐㅒㅔㅖㅘㅙㅚㅝㅞㅟㅢ".includes(letter) ? (parts.length > 2 ? 12 : 15) : half, grow = half - thin;
  left -= grow; top -= grow; wide += grow * 2; tall += grow * 2;
  for (const [jamo, px, py, pw, ph] of parts) for (const stroke of GLYPHS[jamo].split("|")) {
    const pts = stroke.split(" ").flatMap((token) => {
      const v = token.replace("@", "").split(",").map(Number);
      if (token[0] !== "@") return [v];
      const [cx, cy, rx, ry, from, to] = v, n = Math.ceil(Math.abs(to - from) / 15);
      return Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
    });
    thickStroke(c, pts.map(([x, y]) => [left + (px + x * pw) * wide, top + (py + y * ph) * tall]), thin, "letter", 420, mid);
  }
}

// 모임 이름 맵: 고른 계절 안에서 글자를 한 번씩 차례로 크게 놓고, 빈 쪽은 바람개비, 선반, 큰 꽃(겨울은 눈송이와 얼음)을 무작위로 채운다
function nameCourse(c, y, letters) {
  const pick = (a, b) => a + Math.random() * (b - a), lean = maxLean(c.bend);
  let right = Math.random() < 0.5;
  for (let i = 0; i < letters.length; i++, right = !right, y += 520) {
    // 왼쪽에 글자를 놓는 것으로 적고, 오른쪽 차례에는 좌우를 뒤집는다. 글자 모양은 뒤집지 않는다
    const flip = (x) => (right ? c.w - x : x), left = pick(185, 225), size = 230, half = 28;
    drawLetter(c, letters[i], right ? c.w - left - size : left, y + 40, size, 290, half);
    const fin = (reach, top, side = 0) => {
      const x = (v) => flip(side ? c.w - v : v);
      addPolygon(c, [[x(0), top], [x(reach), top + reach * 0.75], [x(reach * 0.45), top + reach * 0.95], [x(0), top + reach * 1.5]], c.winter ? "ice" : "leaf", 230);
    };
    const shelf = (pts) => thickStroke(c, pts.map(([u, v]) => [flip(u), y + v]), 9, "shelf", 170);
    // 벽 쪽 날개가 아래로 돌아야 구슬이 벽에 끼지 않는다
    const fan = (x, dy, half) => c.rotors.push({ x: flip(x), y: y + dy, half, w: pick(1.8, 2.6) * (right ? -1 : 1), [c.winter ? "flake" : "fan"]: true });
    const ball = (x, dy, r) => flower(c, flip(x), y + dy, r, 300, c.winter ? "orb" : "big");
    // 글자와 벽 사이의 틈. 벽이 많이 기울수록 짧게 해서 글자와의 사이가 좁아지지 않게 한다
    const reach = left - half - 62 - lean * 110;
    fin(reach, y + 40); fin(reach, y + 230);
    // 글자 줄 사이에 엇갈린 알갱이 두 줄이 곧장 떨어지는 길을 모두 막는다
    for (let k = 0; k < 13; k++) flower(c, 74 + k * 71, y + (k % 2 ? 485 : 412), 20, 240, c.winter ? "bead" : "daisy");
    const a = left + size + half;
    [() => {
      fan((a + 1000) / 2, 105, 68);
      shelf([[1000, 175], [955, 222], [800, 268]]);
      fan(a + 115, 268, 68);
      fin(75, y + 330, 1);
    }, () => {
      shelf([[a + 75, 130], [a + 250, 85], [a + 295, 35]]);
      fin(80, y + 70, 1);
      fan(850, 258, 76);
      shelf([[a + 65, 215], [a + 105, 262], [a + 215, 300]]);
      fin(60, y + 350, 1);
    }, () => {
      fan(a + 140, 120, 76);
      fan(862, 225, 76);
      fin(85, y + 20, 1);
      shelf([[a + 75, 330], [a + 235, 285], [a + 275, 245]]);
      fin(70, y + 310, 1);
    }, () => {
      ball(a + 125, 90, 52); ball(858, 150, 52);
      fan(a + 165, 268, 70);
      fin(75, y + 260, 1);
    }][Math.floor(Math.random() * 4)]();
  }
  return y;
}

// 마지막 구간: 알갱이 줄을 지난 구슬이 깔때기에 모이기 전에 한 번 더 뒤섞인다
function finale(c, y) {
  const fan = (x, dy, half, w) => c.rotors.push({ x, y: y + dy, half, w, [c.winter ? "flake" : "fan"]: true });
  const ball = (x, dy, r) => flower(c, x, y + dy, r, 320, c.winter ? "orb" : "big");
  for (const x of [372, 628]) flower(c, x, y + 40, 20, 240, c.winter ? "bead" : "daisy");
  fan(190, 190, 90, -2); fan(500, 165, 76, -2); fan(810, 190, 90, 2);
  shards(c, y + 20, 70, 110); shards(c, y + 290, 95, 130);
  ball(345, 350, 62); ball(655, 350, 62);
  fan(500, 480, 70, 2.3); ball(205, 455, 62); ball(795, 455, 62);
  for (const side of [0, 1]) {
    const x = (v) => (side ? c.w - v : v);
    thickStroke(c, [[x(300), y + 520], [x(345), y + 572], [x(410), y + 600]], 9, "shelf", 170);
  }
  return 680;
}

// 맵: 어떤 장애물이 나오는지가 경기 느낌을 정한다. 순서는 판마다 섞는다
const MAPS = {
  spring: { name: "봄", note: "금장과 장미색 에나멜 장애물 사이를 핑퐁처럼 튑니다.", length: 7, sections: Object.keys(SEASON) },
  summer: { name: "여름", note: "은과 바다 유리 장애물에 부딪혀 튑니다.", length: 7, sections: ["blossoms", "daisies", "breeze", "foliage", "garden"] },
  autumn: { name: "가을", note: "구리와 호박 장애물이 순위를 뒤섞습니다.", length: 7, sections: ["clovers", "breeze", "garden", "blossoms", "daisies"] },
  winter: { name: "겨울", note: "바람개비처럼 도는 눈송이와 얼음 사이를 핑퐁처럼 튑니다.", length: 5, sections: Object.keys(WINTER) },
};

// 판 모양: step마다 좌우로 번갈아 amp만큼 옮겨진다. round면 둥글게, 아니면 꺾어서 잇는다
const SHAPES = {
  straight: { name: "직선" },
  wavy: { name: "꼬불꼬불", amp: 90, step: 560, round: true },
  zigzag: { name: "지그재그", amp: 80, step: 400 },
  bent: { name: "살짝 꺾임", amp: 70, step: 800 },
};
const maxLean = (bend) => (bend ? ((bend.amp * 2) / bend.step) * (bend.round ? Math.PI / 2 : 1) : 0);
// 그 높이에서 판이 옆으로 옮겨진 거리
function bendAt({ bend }, y) {
  if (!bend) return 0;
  const t = (y - bend.from) / bend.step, k = Math.floor(t), knot = (i) => (i <= 0 || i >= bend.count ? 0 : i % 2 ? bend.amp : -bend.amp);
  return knot(k) + (knot(k + 1) - knot(k)) * (bend.round ? (1 - Math.cos((t - k) * Math.PI)) / 2 : t - k);
}
function bendCourse(c, from, to) {
  const count = Math.round((to - from) / c.bend.step);
  c.bend = { ...c.bend, from, count, step: (to - from) / count };
  for (const s of c.segs) { s[0] += bendAt(c, s.mid ?? s[1]); s[2] += bendAt(c, s.mid ?? s[3]); }
  // 글자는 모양이 일그러지지 않게 통째로 옮긴다
  for (const o of [...c.shapes, ...c.strokes]) {
    const move = ([x, y]) => [x + bendAt(c, o.mid ?? y), y];
    if (o.pts) o.pts = o.pts.map(move); else o.points = o.points.map(move);
  }
  for (const o of [...c.circles, ...c.rotors, ...c.roofs]) o.x += bendAt(c, o.y);
}

function buildCourse(map, group, shape) {
  const c = { segs: [], circles: [], rotors: [], roofs: [], shapes: [], strokes: [], finish: 0, w: W, winter: map === "winter", bend: SHAPES[shape].amp ? SHAPES[shape] : null };
  let y = GATE + 80;
  const keys = [], letters = groupLetters(group);
  if (letters.length) y = nameCourse(c, y, letters);
  // 글자가 끝나면 남은 길이는 계절 장애물로 채운다. 글자 하나는 구간 하나 몫이다
  const length = Math.max(0, MAPS[map].length - letters.length), plain = y;
  while (keys.length < length) {
    const batch = shuffle(MAPS[map].sections);
    if (batch[0] === keys.at(-1)) batch.push(batch.shift()); // 같은 구간이 연달아 나오지 않게 한다
    keys.push(...batch);
  }
  const order = keys.slice(0, length);
  if (c.winter) order.splice(Math.floor(Math.random() * (length + 1)), 0, "giants"); // 이름이 길어 계절 구간이 없어도 큰 눈송이는 나온다
  for (const key of order) y += SECTIONS[key](c, y);
  y += finale(c, y);
  c.funnel = y; // 구슬이 모이기 시작하는 높이
  const drop = 340;
  for (const x of [0, c.w]) addLine(c, x, y, c.w / 2 + (x ? 65 : -65), y + drop, undefined, { kick: 200 });
  // 모이는 곳에서 바로 떨어지지 않게 튕김 공 둘과, 깔때기 아래에서 구슬을 다시 위로 쳐 올리는 핀볼 막대 한 쌍을 둔다
  for (const x of [285, 715]) flower(c, x, y + 60, 34, 420, c.winter ? "orb" : "big");
  c.flippers = [1, -1].map((side) => ({ x: c.w / 2 - side * 175, y: y + drop + 125, side, long: 150 }));
  // 막대 바깥으로 떨어진 구슬도 비탈을 타고 막대로 굴러 온다
  for (const f of c.flippers) addLine(c, f.side > 0 ? 0 : c.w, f.y - 120, f.x, f.y - 18);
  if (c.winter) flake(c, c.w / 2, y + 110, 95, 2);
  else c.rotors.push({ x: c.w / 2, y: y + 110, half: 95, w: 2, fan: true });
  // 결승선은 깔때기 한참 아래에 있다. 빠져나온 구슬이 벌이는 마지막 낙하를 느리게 보여 준다
  c.finish = y + drop + 420;
  // 넓은 맵은 양옆 벽에도 보석을 번갈아 두어 안쪽으로 튕겨 낸다. 바람개비 옆에는 두지 않아 구슬이 지나갈 틈을 남긴다
  if (!c.winter) for (let at = plain + 140, i = 0; at < y - 60; at += 190, i++) {
    const x = i % 2 ? c.w : 0;
    // 막대나 다른 장애물과도 구슬 하나가 지나갈 만큼 떨어져야 한다
    const clear = c.segs.every(([x1, y1, x2, y2]) => {
      const lx = x2 - x1, ly = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * lx + (at - y1) * ly) / (lx * lx + ly * ly)));
      return Math.hypot(x1 + lx * t - x, y1 + ly * t - at) > 90;
    }) && c.circles.every((o) => Math.hypot(o.x - x, o.y - at) > o.r + 84);
    if (clear && c.rotors.every((o) => Math.hypot(o.x - x, o.y - at) > o.half + 122)) flower(c, x, at, 40, 380, "bush");
  }
  if (c.bend) bendCourse(c, GATE + 80, y);
  // 구슬마다 모든 장애물을 보지 않도록 높이 100 단위로 근처 장애물만 묶어 둔다
  c.near = Array.from({ length: Math.ceil(c.finish / 100) + 10 }, (_, i) => ({
    segs: c.segs.filter((s) => s[3] + 50 > i * 100 && s[1] - 50 < i * 100 + 100),
    circles: c.circles.filter((o) => o.y + o.r + 30 > i * 100 && o.y - o.r - 30 < i * 100 + 100),
  }));
  return c;
}

// 섞어도 구슬 색이 바뀌지 않게 이름에서 색을 정한다
const hueOf = (name) => ([...name].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 9973, 7) * 137.5) % 360;

function createRace(names, mode, winnerCount, map = "spring", group = "", shape = "straight") {
  const course = buildCourse(map, group, shape);
  const n = names.length;
  const r = n <= 100 ? 20 : 16; // 구슬 안에 이름이 들어가는 크기
  const gap = r * 2 + 4, cols = Math.floor((course.w - 20) / gap);
  // 출발 자리는 적힌 순서 그대로다. 앞줄이 유리하므로 화면의 섞기 버튼이 이름 순서를 고르게 섞는다
  const marbles = names.map((name, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols);
    return {
      name, r, hue: hueOf(name), done: false, best: 0, bestAt: 0, nudges: 0, pops: 0, pop: null, flicks: 0, ghostUntil: 0, letterAt: -9, vx: 0, vy: 0,
      x: course.w / 2 + ((i % cols) - (inRow - 1) / 2) * gap + (row % 2 ? 1 : -1) + Math.random() - 0.5,
      y: GATE - r - 6 - row * gap,
    };
  });
  return { map, course, marbles, mode, winnerCount, time: 0, spin: 0, finished: [], winners: null, events: [], flips: new Map() };
}

const distinct = (list) => [...new Set(list.map((m) => m.name))];

// 같은 이름은 한 사람: 서로 다른 이름 기준으로 당첨자가 정해졌는지 본다
function decide(race) {
  if (race.mode === "first") {
    const names = distinct(race.finished);
    return names.length >= race.winnerCount ? names.slice(0, race.winnerCount) : null;
  }
  const names = distinct(race.marbles.filter((m) => !m.done));
  return names.length <= race.winnerCount ? names : null;
}

function hit(m, px, py, minDist, e, wallVx, wallVy, kick) {
  let dx = m.x - px, dy = m.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist) return 0;
  const d = Math.sqrt(d2) || 1;
  if (d2 === 0) dy = -1;
  dx /= d; dy /= d;
  m.x = px + dx * minDist;
  m.y = py + dy * minDist;
  const vn = (m.vx - wallVx) * dx + (m.vy - wallVy) * dy;
  if (vn < 0) {
    const j = kick ? Math.max(kick, -0.5 * vn) - vn : // 세게 부딪힐수록 더 세게 튕긴다
      -(1 + e) * vn;
    m.vx += j * dx;
    m.vy += j * dy;
  }
  return Math.max(0, -vn);
}

// 화면이 소리와 불꽃으로 바꿀 충돌 신호. 화면이 매 프레임 비운다
function emit(race, type, m, power) {
  if (power > 90 && race.events.length < 40) race.events.push({ type, x: m.x, y: m.y, power });
}

function hitSegment(m, x1, y1, x2, y2, rotor, slideVx = 0, kick = 0, half = 4) {
  const lx = x2 - x1, ly = y2 - y1;
  const t = Math.max(0, Math.min(1, ((m.x - x1) * lx + (m.y - y1) * ly) / (lx * lx + ly * ly)));
  const px = x1 + lx * t, py = y1 + ly * t;
  return hit(m, px, py, m.r + half, 0.35, rotor ? -rotor.w * (py - rotor.y) : slideVx, rotor ? rotor.w * (px - rotor.x) : 0, kick);
}

// 눈송이: 가운데를 지나는 살 셋과, 살마다 바깥쪽으로 벌어진 가지 [붙은 자리, 길이]. 보이는 가지에 그대로 부딪힌다
const snowflake = (pairs) => Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3, at = (r, b) => [Math.cos(b) * r, Math.sin(b) * r];
  const twigs = pairs.flatMap(([from, long]) => [-1, 1].map((side) => { const [x, y] = at(from, a), [dx, dy] = at(long, a + (side * Math.PI) / 3); return [x, y, x + dx, y + dy]; }));
  return i < 3 ? [[...at(-1, a), ...at(1, a)], ...twigs] : twigs;
}).flat();
const FLAKE = snowflake([[0.55, 0.32]]), BIG_FLAKE = snowflake([[0.62, 0.28], [0.85, 0.12]]);

function rotorArms(rotor, time) {
  if (rotor.flake) {
    const cos = Math.cos(rotor.w * time) * rotor.half, sin = Math.sin(rotor.w * time) * rotor.half, { x, y } = rotor;
    return (rotor.big ? BIG_FLAKE : FLAKE).map(([a, b, c, d]) => [x + a * cos - b * sin, y + a * sin + b * cos, x + c * cos - d * sin, y + c * sin + d * cos]);
  }
  return [0, Math.PI / 2].map((offset) => {
    const a = rotor.w * time + offset, cx = Math.cos(a) * rotor.half, cy = Math.sin(a) * rotor.half;
    return [rotor.x - cx, rotor.y - cy, rotor.x + cx, rotor.y + cy];
  });
}

// 좌우로 움직이는 기와지붕: 양쪽이 비탈이라 구슬이 얹혀 있지 못한다
function roofLines(roof, time) {
  const x = roof.x + roof.amp * Math.sin(roof.w * time), { y, half } = roof;
  return [[x - half, y + 34, x, y], [x, y, x + half, y + 34]];
}

// 핀볼 막대: 구슬이 닿으면 끝을 재빨리 치켜들었다가 내린다. 두 막대 사이로 빠진 구슬만 결승선으로 간다
const FLIPPER = { thick: 18, thin: 11 }; // 축 쪽과 끝 쪽의 굵기(반지름)
// 막대를 지나는 다음 한 명으로 당첨이 정해질 때, 막대가 길어져 틈을 막고 이 시간(초) 동안 모든 구슬을 쳐 올린다
const FINAL = 6;
const flipperLong = (race, f) => f.long + 38 * Math.max(0, Math.min(1, (race.time - race.finalAt) / 0.08, (FINAL - race.time + race.finalAt) / 0.2) || 0);
function flipperTip(race, f) {
  const t = race.time - (race.flips.get(f) ?? -9), lift = t < 0.07 ? t / 0.07 : t < 0.16 ? 1 : Math.max(0, 1 - (t - 0.16) / 0.16), a = 0.5 - lift;
  const long = flipperLong(race, f);
  return [f.x + f.side * Math.cos(a) * long, f.y + Math.sin(a) * long];
}

function stepRace(race) {
  const { course } = race;
  race.time += STEP;
  if (race.finalAt === undefined && gateCloses(race)) {
    race.finalAt = race.time;
    race.held = new Set(race.marbles.filter((m) => !m.done && m.y < course.flippers[0].y + 80));
  }
  const closed = race.time - race.finalAt < FINAL;
  race.spin += STEP; // 바람개비가 돈 시간. 출발 전 화면에서도 흐른다
  const rotors = course.rotors.map((ro) => ({ ro, arms: rotorArms(ro, race.spin) }));
  const roofs = course.roofs.map((ro) => ({ ro, lines: roofLines(ro, race.spin), vx: ro.amp * ro.w * Math.cos(ro.w * race.spin) }));
  const flippers = course.flippers.map((f) => [f, ...flipperTip(race, f)]), active = [];
  for (const m of race.marbles) {
    m.vy += 900 * STEP;
    const speed = Math.hypot(m.vx, m.vy);
    if (speed > 800) { m.vx *= 800 / speed; m.vy *= 800 / speed; }
    m.x += m.vx * STEP;
    m.y += m.vy * STEP;
    if (m.done) continue;
    active.push(m);
    // 양옆 벽. 휘어진 판에서는 기울어진 벽에 수직으로 튕긴다
    const edge = bendAt(course, m.y), lean = course.bend ? bendAt(course, m.y + 1) - edge : 0, cos = 1 / Math.hypot(1, lean);
    for (const side of [1, -1]) {
      const nx = side * cos, ny = -side * lean * cos, gap = side * (m.x - edge - (side > 0 ? 0 : course.w)) * cos;
      if (gap >= m.r) continue;
      m.x += nx * (m.r - gap); m.y += ny * (m.r - gap);
      const vn = m.vx * nx + m.vy * ny;
      if (vn < 0) { const j = Math.max(-1.5 * vn, 90 - vn); m.vx += j * nx; m.vy += j * ny; }
    }
    const near = course.near[Math.max(0, Math.floor(m.y / 100))];
    for (const s of near.segs)
      if (race.time > m.ghostUntil && m.y > s[1] - 50 && m.y < s[3] + 50) {
        const kick = s.shape?.kick, power = hitSegment(m, ...s, null, 0, kick, s.half);
        if (kick && power > 20) s.shape.hitAt = race.time;
        if (power && s.tone === "letter") { m.letterAt = race.time; m.letterTop = s.mid - 173; }
        emit(race, kick ? "drum" : "wall", m, power);
      }
    for (const c of near.circles)
      if (Math.abs(m.y - c.y) < c.r + 30) {
        const power = hit(m, c.x, c.y, m.r + c.r, 0.5, 0, 0, c.kick);
        if (power > 20) c.hitAt = race.time;
        emit(race, c.kick ? "drum" : "peg", m, power);
      }
    for (const { ro, arms } of rotors)
      if (Math.abs(m.y - ro.y) < ro.half + 30 && Math.abs(m.x - ro.x) < ro.half + 30) for (const a of arms) emit(race, "wall", m, hitSegment(m, ...a, ro, 0, 190, ro.fan ? 9 : ro.big ? 6 : 4));
    for (const { ro, lines, vx } of roofs)
      if (Math.abs(m.y - ro.y) < 80) for (const l of lines) emit(race, "wall", m, hitSegment(m, ...l, null, vx, 130));
    if (m.pop && m.y < m.letterTop - m.r) { m.vx = m.pop * 280; m.pop = null; }
    if (m.y > course.flippers[0].y - 150) { // 몰린 구슬이 서로 밀어 비탈을, 마지막 승부 때는 막대까지 뚫지 못하게 한다
      const [f, tx, ty] = flippers[m.x < course.w / 2 ? 0 : 1], out = (f.x - m.x) * f.side;
      const floor = out > 0 ? f.y - 18 - out * 102 / 325 : f.y + (ty - f.y) * Math.min(1, out / ((f.x - tx) * f.side));
      if (m.y > floor - m.r && (closed ? race.held.has(m) : out > 0 && m.y < floor + 14)) { m.y = floor - m.r; m.vy = Math.min(m.vy, 0); }
    }
    for (const [f, tx, ty] of flippers) if (Math.abs(m.y - f.y) < 150) {
      const lx = tx - f.x, ly = ty - f.y, t = Math.max(0, Math.min(1, ((m.x - f.x) * lx + (m.y - f.y) * ly) / (lx * lx + ly * ly)));
      const px = f.x + lx * t, py = f.y + ly * t;
      if (!hit(m, px, py, m.r + FLIPPER.thick + (FLIPPER.thin - FLIPPER.thick) * t, 0.3, 0, 0) || m.y > py) continue;
      const since = race.time - (race.flips.get(f) ?? -9);
      if (since > 0.4) race.flips.set(f, race.time);
      if (since > 0.4 || since < 0.1) {
        m.flicks++;
        // 깔때기 입구를 지나 다시 위로 솟게 겨눈다. 세 번 맞은 구슬은 낮게 튀어 두 막대 사이로 빠진다
        // 마지막 승부 동안은 횟수와 상관없이 계속 높이 쳐 올린다
        const high = m.flicks <= 3 || closed;
        m.vy = high ? -640 - Math.random() * 160 : -260; m.vx = (course.w / 2 - m.x) * (high ? 3.3 : 1.7) + (Math.random() - 0.5) * 100;
        emit(race, "drum", m, 500);
      }
    }
    // 1.5초 넘게 못 내려가면 살짝 튕겨서 막힘을 푼다
    if (m.y > m.best + 5) { m.best = m.y; m.bestAt = race.time; m.nudges = m.pops = 0; }
    // U나 ㅂ처럼 오목한 글자에 담긴 구슬은 위로 튕겨 나온다
    else if (race.time - m.bestAt > 0.7 && race.time - m.letterAt < 1.2 && m.pops < 2) {
      m.pops++;
      m.vy = -800; m.vx = (Math.random() - 0.5) * 80;
      m.pop = m.x < course.w / 2 ? 1 : -1; // 글자 위로 솟은 뒤 넘어갈 쪽
      m.bestAt = race.time + 0.9;
      emit(race, "drum", m, 400);
    }
    // 두 번 튕겨도 못 나오면 글자 뒤로 미끄러져 내려간다
    else if (race.time - m.bestAt > 1.3 && race.time - m.letterAt < 1.2) {
      m.vx *= 0.3; m.vy = 120;
      m.bestAt = race.time;
      // 글자(높이 346)를 다 빠져나갈 때까지 통과시킨다. 중간에 단단해지면 홈으로 되밀린다
      m.ghostUntil = race.time + (Math.sqrt(14400 + 1800 * Math.max(0, m.letterTop + 346 + m.r - m.y)) - 120) / 900;
    }
    else if (race.time - m.bestAt > 1.5) {
      m.vx = (Math.random() - 0.5) * 500;
      m.vy = -250;
      m.bestAt = race.time;
      // 세 번 튕겨도 갇혀 있으면 잠깐 선을 통과시킨다
      if (++m.nudges % 3 === 0) m.ghostUntil = race.time + 0.4;
    }
  }

  active.sort((a, b) => a.y - b.y);
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    for (let j = i + 1; j < active.length && active[j].y - a.y < a.r * 2 + 4; j++) {
      const b = active[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01, overlap = a.r + b.r - d;
      if (overlap <= 0) continue;
      dx /= d; dy /= d;
      a.x -= dx * overlap / 2; a.y -= dy * overlap / 2;
      b.x += dx * overlap / 2; b.y += dy * overlap / 2;
      const vn = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
      if (vn < 0) {
        const p = -vn * 0.75;
        a.vx -= p * dx; a.vy -= p * dy;
        b.vx += p * dx; b.vy += p * dy;
      }
    }
  }

  // 같은 순간에 들어오면 더 아래에 있는 구슬이 먼저다
  for (let i = active.length - 1; i >= 0; i--) {
    const m = active[i];
    if (m.y < course.finish) continue;
    m.done = true;
    // 당첨이 정해진 뒤에도 구슬은 계속 떨어지지만 순위에는 넣지 않는다
    if (race.winners) continue;
    race.finished.push(m);
    race.winners = decide(race);
  }
}

// 막대를 이미 지난 구슬까지 치면 다음 한 명으로 당첨이 결정되는가 (마지막 승부 시작)
function gateCloses(race) {
  const { funnel, flippers: [{ y }] } = race.course, above = race.marbles.filter((m) => !m.done && m.y < y + 80);
  if (!above.some((m) => m.y > funnel)) return false;
  return race.mode === "first"
    ? distinct(race.marbles.filter((m) => m.done || m.y >= y + 80)).length >= race.winnerCount - 1
    : distinct(above).length <= race.winnerCount + 1;
}

// 다음 한 명으로 당첨이 결정되는 순간인가 (슬로모션용)
function isClimax(race) {
  const active = race.marbles.filter((m) => !m.done);
  const oneLeft = race.mode === "first"
    ? distinct(race.finished).length === race.winnerCount - 1
    : distinct(active).length === race.winnerCount + 1;
  return oneLeft && active.some((m) => m.y > race.course.funnel);
}
