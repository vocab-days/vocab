'use strict';

/* ---------- small helpers ---------- */
const $app = document.getElementById('app');
const DAY = 864e5;
const INTERVALS = [10 * 60e3, DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY, 90 * DAY];
const POS = { 'n.': '名詞', 'v.': '動詞', 'adj.': '形容詞', 'adv.': '副詞', 'prep.': '前置詞', 'conj.': '接続詞', 'phr.': '熟語' };
const LEVELS = {
  1: { name: '初級', about: '基本の単語（TOEIC 〜450）' },
  2: { name: '中級', about: '日常と仕事でよく使う単語（450〜600）' },
  3: { name: '準上級', about: 'ニュースや仕事の文章の単語（600〜800）' },
  4: { name: '上級', about: '難しいビジネス単語（800〜900+）' }
};

const LS = {
  get(k, d) {
    try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ }
  }
};
const setting = (k, d) => LS.get('vf_set_' + k, d);
const setSetting = (k, v) => LS.set('vf_set_' + k, v);
const pick = a => a[Math.floor(Math.random() * a.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
function show(...kids) {
  $app.replaceChildren(...kids.flat().filter(Boolean));
  window.scrollTo(0, 0);
}
const btn = (label, onclick, cls = '') => h('button', { class: 'btn ' + cls, onclick }, label);
const posText = p => POS[p] ? `${p} ${POS[p]}` : p;

/* ---------- words and progress ---------- */
let ALL = [];
let ACTIVE = []; // words in the chosen levels, plus the user's own words
const key = w => w.word.toLowerCase();
const mine = () => LS.get('vf_custom', []);
const getProg = () => LS.get('vf_prog', {});
function chosenLevels() {
  const a = setting('levels', [2]);
  const ok = Array.isArray(a) ? a.filter(x => LEVELS[x]) : [];
  return ok.length ? ok : [2];
}
const levelNames = () => chosenLevels().map(l => LEVELS[l].name).join('・');

function loadWords() {
  const map = new Map();
  let level = 1;
  for (const line of window.WORDS.split('\n')) {
    if (line.startsWith('#level ')) { level = Number(line.slice(7)); continue; }
    const p = line.split('|').map(s => s.trim());
    if (p.length === 5) map.set(p[0].toLowerCase(), { word: p[0], pos: p[1], ja: p[2], meaning: p[3], example: p[4], level });
  }
  for (const w of mine()) map.set(key(w), { ...w, custom: true });
  ALL = [...map.values()];
  const on = chosenLevels();
  ACTIVE = ALL.filter(w => w.custom || on.includes(w.level));
  if (!ACTIVE.length) ACTIVE = ALL;
}

/** Due words first (own words, then lowest level), then new words, then whatever is due soonest. */
function nextWord(skip) {
  const p = getProg(), now = Date.now();
  let list = ACTIVE.filter(w => !skip.has(key(w)));
  if (!list.length) list = ACTIVE;
  const box = w => p[key(w)][0];
  const due = list.filter(w => p[key(w)] && p[key(w)][1] <= now);
  if (due.length) {
    const own = due.filter(w => w.custom && box(w) === 0);
    if (own.length) return pick(own);
    const min = Math.min(...due.map(box));
    return pick(due.filter(w => box(w) === min));
  }
  const fresh = list.filter(w => !p[key(w)]);
  if (fresh.length) return pick(fresh);
  return list.reduce((a, b) => p[key(a)][1] <= p[key(b)][1] ? a : b);
}

/** Saves the result. Returns true when this answer completes today's goal. */
function grade(w, ok) {
  const p = getProg();
  const old = p[key(w)] ? p[key(w)][0] : 0;
  const box = ok ? Math.min(old + 1, 6) : 0;
  p[key(w)] = [box, Date.now() + INTERVALS[box]];
  LS.set('vf_prog', p);

  const t = dayInfo();
  t.n++;
  LS.set('vf_day', t);
  const s = LS.get('vf_streak', { last: '', n: 0 });
  if (t.n >= goal() && s.last !== dateStr(0)) {
    LS.set('vf_streak', { last: dateStr(0), n: s.last === dateStr(-1) ? s.n + 1 : 1 });
    return true;
  }
  return false;
}
function dateStr(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
const goal = () => setting('goal', 10);
function dayInfo() {
  const t = LS.get('vf_day', null);
  return t && t.d === dateStr(0) ? t : { d: dateStr(0), n: 0 };
}
function streak() {
  const s = LS.get('vf_streak', { last: '', n: 0 });
  return s.last === dateStr(0) || s.last === dateStr(-1) ? s.n : 0;
}
function stats(words) {
  const p = getProg();
  let fresh = 0, learning = 0, mastered = 0;
  for (const w of words) {
    const s = p[key(w)];
    if (!s) fresh++; else if (s[0] >= 4) mastered++; else learning++;
  }
  return { fresh, learning, mastered };
}

/* ---------- speech ---------- */
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  const vs = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-') === 'en-US');
  const v = vs.find(x => /Samantha|Ava|Allison/.test(x.name)) || vs.find(x => x.default);
  if (v) u.voice = v;
  u.rate = setting('rate', 0.85);
  speechSynthesis.speak(u);
}
const listen = text => h('button', { class: 'speak', onclick: () => speak(text) }, '🔊 発音を聞く');
const exampleLine = w => w.example && h('button', { class: 'ex', onclick: () => speak(w.example) }, w.example + ' 🔊');

/** English is the main line, Japanese the smaller one (same as the Android version). */
function meaningLines(w, forceJa) {
  const ja = w.ja && (forceJa || setting('ja', true) || !w.meaning);
  return [w.meaning && h('div', { class: 'en', lang: 'en' }, w.meaning), ja && h('div', { class: 'ja' }, w.ja), exampleLine(w)];
}

/* ---------- screens ---------- */
let screen = '';
const topbar = title => h('div', { class: 'top' }, h('button', { class: 'back', onclick: home }, '‹ ホーム'), h('span', {}, title));

function home() {
  screen = 'home';
  const s = stats(ACTIVE), n = dayInfo().n, g = goal(), st = streak();
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  show(
    h('h1', {}, 'VocabForce'),
    h('div', { class: 'panel' },
      h('div', { class: 'note' }, '今日の単語'),
      h('div', { class: 'big' }, `${n} / ${g}`),
      h('div', { class: 'bar' }, h('div', { style: `width:${Math.min(100, n / g * 100)}%` })),
      h('div', { class: 'note', style: 'margin-top:10px' }, n >= g ? `🎉 今日の目標達成！ 🔥 ${st}日連続` : st ? `🔥 ${st}日連続` : '目標まで続けてみよう')),
    btn('📖 単語カード', study, 'primary'),
    btn('🎯 4択クイズ（10問）', startQuiz),
    btn(`📚 難易度：${levelNames()}`, levels),
    btn(`➕ 見かけた単語を追加（${mine().length}）`, addWord),
    btn('⚙️ 設定', settings),
    h('div', { class: 'note' }, `選択中 ${ACTIVE.length}語：未学習 ${s.fresh}・学習中 ${s.learning}・覚えた ${s.mastered}`),
    !standalone && h('div', { class: 'panel note' }, '📱 iPhoneのSafariで共有ボタン（□に↑）を押し、「ホーム画面に追加」を選ぶと、アプリのように使えます。記録はそのアイコンから開いたときのものが残ります。')
  );
}

let last = '';
function study() {
  screen = 'study';
  const w = nextWord(new Set([last]));
  last = key(w);
  const lv = getProg()[key(w)];
  const done = ok => grade(w, ok) ? celebrate() : study();
  const slot = h('div', {}, btn('意味を見る', () => slot.replaceChildren(
    ...meaningLines(w).filter(Boolean),
    h('div', { class: 'row' }, btn('まだ', () => done(false), 'no'), btn('覚えた', () => done(true), 'yes'))
  ), 'primary'));
  show(
    topbar(`今日 ${dayInfo().n} / ${goal()}`),
    h('div', { class: 'card' },
      h('div', { class: 'meta' }, (lv ? `復習・レベル${lv[0]}` : '新しい単語') + (w.custom ? '・自分で追加' : '・' + LEVELS[w.level].name)),
      h('div', { class: 'word', lang: 'en' }, w.word),
      h('div', { class: 'pos' }, posText(w.pos)),
      listen(w.word),
      slot)
  );
}

function celebrate() {
  screen = 'celebrate';
  show(topbar(''), h('div', { class: 'card' },
    h('div', { class: 'word' }, '🎉'),
    h('div', { class: 'en' }, '今日の目標達成！'),
    h('div', { class: 'ja' }, `🔥 ${streak()}日連続`),
    h('div', { class: 'row' }, btn('ホームへ', home, 'no'), btn('もっと続ける', study, 'yes'))));
}

/* levels */
function levels() {
  screen = 'levels';
  const on = chosenLevels();
  const toggle = l => {
    const now = on.includes(l) ? on.filter(x => x !== l) : [...on, l].sort();
    if (!now.length) { $app.querySelector('[role=status]').textContent = '1つ以上えらんでください。'; return; }
    setSetting('levels', now);
    loadWords();
    levels();
  };
  show(
    topbar('難易度をえらぶ'),
    h('div', { class: 'note', role: 'status' }, 'いくつでも選べます。押すとオン・オフが切り替わります。'),
    Object.keys(LEVELS).map(Number).map(l => {
      const words = ALL.filter(w => w.level === l), s = stats(words), sel = on.includes(l);
      return h('button', { class: 'level' + (sel ? ' on' : ''), 'aria-pressed': String(sel), onclick: () => toggle(l) },
        h('span', { class: 'tick' }, sel ? '✓' : ''),
        h('span', {}, h('b', {}, LEVELS[l].name), h('small', {}, LEVELS[l].about),
          h('small', {}, `${words.length}語・学習中 ${s.learning}・覚えた ${s.mastered}`)));
    }),
    btn('📖 この難易度で始める', study, 'primary'),
    h('div', { class: 'note' }, '難易度を変えても学習記録は消えません。オフにした難易度の単語は、オンに戻すまで出てきません。自分で追加した単語はいつも出ます。')
  );
}

/* quiz */
function distractors(w, jaChoices) {
  const label = o => jaChoices ? o.ja : key(o);
  // Skip choices that share a meaning with the answer, so only one choice is correct.
  const senses = o => o.ja.replace(/[(（].*?[)）]/g, '').split('・');
  const answer = new Set(senses(w));
  const seen = new Set([label(w)]);
  const pool = shuffle(ACTIVE.filter(o => o !== w && o.ja && !senses(o).some(x => answer.has(x))));
  pool.sort((a, b) => (b.pos === w.pos) - (a.pos === w.pos));
  const out = [];
  for (const o of pool) {
    if (seen.has(label(o))) continue;
    seen.add(label(o));
    out.push(o);
    if (out.length === 3) break;
  }
  return out;
}

function startQuiz() { question({ i: 0, score: 0, used: new Set() }); }

function question(st) {
  screen = 'quiz';
  let w = nextWord(st.used);
  if (!w.ja) w = pick(ACTIVE.filter(o => o.ja && !st.used.has(key(o))));
  st.used.add(key(w));
  const jaToEn = Math.random() < 0.3;
  const opts = shuffle([w, ...distractors(w, !jaToEn)]);
  const result = h('div', { class: 'answer', 'aria-live': 'polite' });
  const buttons = opts.map(o => btn(jaToEn ? o.word : o.ja, () => {
    const ok = o === w;
    if (ok) st.score++;
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (opts[i] === w) b.classList.add('ok'); else if (opts[i] === o) b.classList.add('bad');
    });
    grade(w, ok);
    result.replaceChildren(...[
      h('div', { class: 'verdict' }, ok ? '✅ 正解！' : '❌ ざんねん'),
      h('div', { class: 'head' }, w.word + ' ', h('span', { class: 'pos' }, posText(w.pos)),
        h('button', { class: 'speak', 'aria-label': '発音を聞く', onclick: () => speak(w.word) }, '🔊')),
      ...meaningLines(w, true),
      h('div', { class: 'row' }, btn(st.i === 9 ? '結果を見る' : '次へ', () => { st.i++; st.i < 10 ? question(st) : quizEnd(st); }, 'primary'))
    ].filter(Boolean));
    result.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, 'choice'));
  show(
    topbar(`問題 ${st.i + 1} / 10・正解 ${st.score}`),
    h('div', { class: 'card' },
      h('div', { class: 'meta' }, jaToEn ? 'この意味の英語は？' : 'この単語の意味は？'),
      jaToEn ? h('div', { class: 'qja' }, w.ja) : [h('div', { class: 'word', lang: 'en' }, w.word), listen(w.word)],
      h('div', { class: 'choices' }, buttons),
      result)
  );
}

function quizEnd(st) {
  screen = 'quizEnd';
  const msg = st.score === 10 ? 'パーフェクト！' : st.score >= 7 ? 'すごい！その調子！' : st.score >= 4 ? 'いい感じ！もう一回やってみよう' : '大丈夫。まちがえた単語はまた出てきます';
  show(topbar('クイズ結果'), h('div', { class: 'card' },
    h('div', { class: 'word' }, `${st.score} / 10`),
    h('div', { class: 'ja' }, msg),
    h('div', { class: 'row' }, btn('ホームへ', home, 'no'), btn('もう一回', startQuiz, 'yes'))));
}

/* add a word */
const cleanWord = s => s.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\s+/g, ' ');

async function getJson(url) {
  const r = await fetch(url, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function lookup(word) {
  const q = encodeURIComponent(word), out = { pos: '', ja: '', meaning: '', example: '' };
  const en = getJson('https://api.dictionaryapi.dev/api/v2/entries/en/' + q).then(j => {
    const ms = j[0].meanings;
    const short = { noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', preposition: 'prep.', conjunction: 'conj.' };
    out.pos = short[ms[0].partOfSpeech] || ms[0].partOfSpeech;
    out.meaning = ms[0].definitions[0].definition;
    const d = ms.flatMap(m => m.definitions).find(x => x.example);
    out.example = d ? d.example : '';
  }).catch(() => {});
  const ja = getJson('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ja&dt=t&dt=bd&q=' + q).then(j => {
    const senses = (j[1] || []).flatMap(g => g[1] || []);
    out.ja = senses.length ? [...new Set(senses)].slice(0, 4).join('・') : j[0][0][0];
  }).catch(() => getJson('https://api.mymemory.translated.net/get?langpair=en|ja&q=' + q).then(j => {
    out.ja = j.responseData.translatedText;
  })).catch(() => {});
  await Promise.all([en, ja]);
  return out;
}

function addWord() {
  screen = 'add';
  const field = (label, ph) => {
    const input = h('input', { type: 'text', placeholder: ph, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' });
    return { input, el: h('label', {}, label, input) };
  };
  const f = {
    word: field('英単語', '例: postpone'), ja: field('日本語の意味', ''), meaning: field('英語の意味', ''),
    pos: field('品詞', 'n. / v. / adj. など'), example: field('例文', '')
  };
  const status = h('div', { class: 'note', role: 'status' });
  const fill = r => { for (const k of ['ja', 'meaning', 'pos', 'example']) f[k].input.value = r[k] || ''; };
  let id = 0;
  const run = async () => {
    const word = cleanWord(f.word.input.value);
    if (!word) return;
    f.word.input.value = word;
    const my = ++id;
    const known = ALL.find(w => key(w) === word.toLowerCase());
    if (known) { fill(known); status.textContent = 'この単語はもう入っています。保存すると、次のカードに出ます。'; return; }
    status.textContent = '調べています…';
    const r = await lookup(word);
    if (my !== id) return;
    fill(r);
    status.textContent = r.ja || r.meaning ? '見つかりました。必要なら直して保存してください。' : '見つかりませんでした。通信を確認するか、意味を自分で入力してください。';
  };
  const save = () => {
    const w = { word: cleanWord(f.word.input.value) };
    for (const k of ['ja', 'meaning', 'pos', 'example']) w[k] = f[k].input.value.trim();
    if (!w.word || !(w.ja || w.meaning)) { status.textContent = '単語と意味を入れてください。'; return; }
    LS.set('vf_custom', [...mine().filter(x => key(x) !== key(w)), w]);
    const p = getProg();
    p[key(w)] = [0, Date.now()];
    LS.set('vf_prog', p);
    loadWords();
    addWord();
    $app.querySelector('[role=status]').textContent = `「${w.word}」を保存しました。次のカードに出ます。`;
  };
  const remove = w => {
    if (!confirm(`「${w.word}」を削除しますか？`)) return;
    LS.set('vf_custom', mine().filter(x => key(x) !== key(w)));
    loadWords();
    addWord();
  };
  f.word.input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); run(); } });
  show(
    topbar('見かけた単語を追加'),
    f.word.el, btn('🔎 意味を調べる', run, 'primary'), status,
    f.ja.el, f.meaning.el, f.pos.el, f.example.el,
    btn('保存する', save, 'yes'),
    h('h2', {}, `追加した単語（${mine().length}）`),
    h('div', {}, mine().slice().reverse().map(w => h('div', { class: 'item' },
      h('span', {}, `${w.word} — ${w.ja || w.meaning}`),
      h('button', { class: 'del', onclick: () => remove(w) }, '削除'))))
  );
}

/* settings */
function settings() {
  screen = 'settings';
  const check = (label, k, d) => h('label', { class: 'check' }, label,
    h('input', { type: 'checkbox', checked: setting(k, d), onchange: e => setSetting(k, e.target.checked) }));
  const select = (label, k, d, opts) => h('label', {}, label,
    h('select', { onchange: e => setSetting(k, Number(e.target.value)) },
      opts.map(([v, t]) => h('option', { value: v, selected: setting(k, d) === v }, t))));
  show(
    topbar('設定'),
    h('div', { class: 'panel' },
      check('カードに日本語訳を出す', 'ja', true),
      check('開いたらすぐ単語カードを出す', 'auto', true)),
    select('1日の目標', 'goal', 10, [[5, '5語'], [10, '10語'], [20, '20語'], [30, '30語']]),
    select('発音の速さ', 'rate', 0.85, [[0.6, 'ゆっくり'], [0.85, 'ふつう'], [1, 'はやい']]),
    btn('🔊 音を試す', () => speak('Nice to meet you.')),
    h('p', { class: 'note' }, '「覚えた」を押した単語は 1日→3日→7日→16日→35日→90日 と間をあけて、「まだ」は10分後から、また出てきます。'),
    btn('学習記録をリセット', () => {
      if (!confirm('学習記録と連続日数をすべて消しますか？（追加した単語は残ります）')) return;
      for (const k of ['vf_prog', 'vf_day', 'vf_streak']) localStorage.removeItem(k);
      home();
    }, 'danger')
  );
}

/* ---------- start ---------- */
/** Until today's goal is met, opening the app goes straight to a card. */
function open() { setting('auto', true) && dayInfo().n < goal() ? study() : home(); }

loadWords();
open();
let openedOn = dateStr(0);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (screen === 'home' || (openedOn !== dateStr(0) && screen !== 'add')) open();
  openedOn = dateStr(0);
});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
