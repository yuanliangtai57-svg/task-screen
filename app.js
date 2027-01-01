'use strict';

// 画面の動き。言葉は words.js、色は style.css にある。
// タスク名などの文字は、必ず esc() を通してから画面に入れる（HTMLとして実行させない）
(function () {

/* ========== 共通 ========== */
const W = window.WORDS, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const t = (k, v = {}) => W[k].replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const phone = matchMedia('(max-width:1079px)');
const CHECK = '<span class="ring"><svg viewBox="0 0 14 14"><path d="m3 7.300 2.700 2.700L11 4.300"/></svg></span>';
const CHEV = '<svg class="chev" viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg>';
const X = '<svg viewBox="0 0 18 18"><path d="m4 4 10 10M14 4 4 14"/></svg>';
const CATEGORIES = ['仕事', 'プライベート'];
const COLORS = 16; // style.css の .c0〜.c15
const MAX_NOTE = 2000; // src/tags.js と同じ

const PARTS = window.PARTS, HOST = window.TASK_HOST; // Orca のパネルの中だけにある。読み書きの頼み先が変わる

/* ========== 日付 ========== */
let today = '';
const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const localDay = stamp => iso(new Date(stamp)); // 保存されている日時 → このパソコンの日付
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const diff = s => Math.round((parse(s) - parse(today)) / 864e5);
const parts = s => { const d = parse(s); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), w: W.weekdays[d.getDay()] }; };
function md(s) { const p = parts(s); return (Math.abs(diff(s)) > 180 ? p.y + '/' : '') + p.m + '/' + p.d; }
// 詳細に出す期限。目安は、決まった期限と見分けられるように書く
function dueFull(x) {
  if (!x.due) return W.noDue;
  const n = diff(x.due), late = n < 0 && !x.done;
  if (x.dueApprox) return t(late ? 'dateApproxPast' : 'dateApproxFull', { date: md(x.due) });
  const date = t('dateWeekday', { date: md(x.due), w: parts(x.due).w });
  return late ? t('dateOverdue', { date }) : n === 0 && !x.done ? t('dateIsToday', { date }) : date;
}
function dueText(s, approx) {
  const n = diff(s);
  if (approx) return t('dateApprox', { date: md(s) });
  if (n < 0) return t('dateAgo', { date: md(s), n: -n });
  if (n === 0) return W.dateToday;
  if (n === 1) return W.dateTomorrow;
  return t('dateWeekday', { date: md(s), w: parts(s).w });
}

/* ========== 状態 ========== */
// filter: 左の階層で選んだもの, facets: 選んだ札（大・中・小）。両方に合うものだけを出す
let tasks = [], view = 'open', filter = [], facets = [], selected = null, draft = null, original = null, base = null, conflict = null, pending = null, opener = null, busy = false;
let composing = false; // 日本語の変換の途中か
document.addEventListener('compositionstart', () => { composing = true; });
document.addEventListener('compositionend', () => { composing = false; });
let approxTouched = false, readHtml = ''; // 目安を自分で切り替えたか、今出している読む画面
const treeOpen = new Map(CATEGORIES.map(c => [keyOf([c]), true]));
const fold = window.PARTS.createFold(() => HOST?.storage ?? localStorage);
let toastTimer, renderTimer, undoFn = null;

function keyOf(path) { return JSON.stringify(path); }
const starts = (tag, p) => p.every((x, i) => tag[i] === x);
const under = (x, p) => x.tags.some(tag => starts(tag, p)); // どれか1つのタグが、その階層の中にある
const find = id => tasks.find(x => x.id === id);
const colorClass = n => (n === null || n === undefined ? '' : ` c${n % COLORS}`);
// 会社と案件の組の色。案件まで選んでいなければ、会社だけのタグの色
function pathColor(p) {
  if (p[1]) for (const x of tasks) { const i = x.tags.findIndex(tag => tag[1] === p[1] && tag[2] === p[2]); if (i > -1) return x.colors[i]; }
}
const companyOrder = name => Math.min(...tasks.filter(x => x.tags.some(tag => tag[1] === name)).map(x => x.id));
const pathChip = (p, i) => `chip${i > 1 || (i && p.length === 2) ? colorClass(pathColor(p)) : ''}`;
// 左の階層で選んだ道すじを、順に並べる
const pathHtml = p => `<span class="path">${p.map((name, i) =>
  `${i ? '<span aria-hidden="true">›</span>' : ''}<span class="${pathChip(p, i)}"><span>${esc(name)}</span></span>`).join('')}</span>`;

/* ========== 保存先とのやりとり ========== */
async function api(url, options) {
  let res;
  try { res = await (HOST ? HOST.fetch(url, options) : fetch(url, options)); } catch (err) {
    throw err.shown ? err : Object.assign(new Error(W.errNetwork), { offline: true });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || W.errNetwork), res.status === 409 ? { conflict: body } : {});
  return body;
}
async function patch(id, change) {
  try {
    return await refresher.write(async () => {
      const { task } = await api(`/api/tasks/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change),
      });
      tasks = tasks.map(x => (x.id === id ? task : x));
      return task;
    });
  } catch (err) {
    if (err.offline) refresher.run(); // 止まっていることを知らせ、動き出すのを待つ
    throw err;
  }
}
// 自動の読み直し。見えている間は1分ごと、画面に戻った時、止まった後に動き出した時
let pressing = false; // 押している途中で一覧を作り直すと、その操作が消えるため
const refresher = window.PARTS.createRefresher({
  get: async () => {
    const data = await api('/api/state', { signal: AbortSignal.timeout(10000) });
    if (!Array.isArray(data.tasks)) throw new Error(W.errNetwork);
    return data;
  },
  apply: refresh,
  blocked: () => pressing || !!$('.leaving'),
  visible: () => !document.hidden,
  every: () => (requests.some(r => r.state === 'searching') ? 15000 : window.PARTS.EVERY), // 案を待っている間は、早めに読む
  trouble: err => { const text = err ? (err.offline ? W.stopped : err.message) : ''; if ($('#notice').textContent !== text) $('#notice').textContent = text; },
});
function refresh(data) {
  (data.unsent || []).forEach(backTopic);
  if (data.today === today && JSON.stringify(data.tasks) === JSON.stringify(tasks)) return setRequests(data.requests);
  keepPlace(() => {
    today = data.today; tasks = data.tasks;
    $('#date').textContent = t('todayLine', parts(today));
    render();
  }, $('#main').scrollTop > 0);
  setRequests(data.requests);
  if (selected !== null && !draft && find(selected)) drawRead();
  // 編集中の入力はそのまま。完了の印だけ、今の状態に合わせる（押した時に逆の動きにならないように）
  const x = selected !== null && find(selected), state = $('#detail .state');
  if (x && state) { state.classList.toggle('is-done', x.done); state.setAttribute('aria-checked', x.done); }
}

// 見えている行の位置を覚えておき、draw で上に何か増えても同じ場所を見せ続ける。moved は、自分から動く行
function keepPlace(draw, on = true, moved) {
  const main = $('#main'), rows = on ? $$('.row', main).filter(r => +r.dataset.id !== moved).map(r => [r.dataset.id, r.getBoundingClientRect()]).filter(([, r]) => r.bottom > 44) : [];
  draw();
  for (const [id, rect] of rows) {
    const el = $(`.row[data-id="${id}"]`, main);
    if (el) { main.scrollTop += el.getBoundingClientRect().top - rect.top; break; }
  }
}

/* ========== 追加 ========== */
// 文章を送ると、裏で調べた案がカードで出る。「入れる」を押した時だけタスクになる
let requests = [], requestsHtml = '';
const ADD_KEY = 'taskapp-add', store = () => HOST?.storage ?? localStorage;
// 書きかけ。閉じても、読み込み直しても残す。token は、送り直しても受付が1つになるための合い言葉
const writing = (() => {
  let old = {};
  try { old = JSON.parse(store().getItem(ADD_KEY)) || {}; } catch { /* 読めない時は空から */ }
  const text = v => (typeof v === 'string' ? v : '');
  return { text: text(old.text), token: text(old.token), id: Number.isInteger(old.id) ? old.id : null, extra: text(old.extra) }; // id と extra は「違う所を伝える」の分
})();
function keepWriting() { try { store().setItem(ADD_KEY, JSON.stringify(writing)); } catch { /* 覚えられないだけで、送ることはできる */ } }
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
const addHint = () => (matchMedia('(pointer:coarse)').matches ? W.addHintTouch : W.addHint);
const reqBusy = new Set(); // 返事を待っている受付
let sending = false;

// 入力欄の下に出す言葉。だめな時だけ返す
function badText(text) {
  const n = text.trim().length;
  return !n ? W.errAdd : n > MAX_NOTE ? t('errAddLong', { max: MAX_NOTE, n }) : '';
}
function openAdd() {
  if ($('#addBox').firstChild) return closeAdd();
  $('#addBox').innerHTML = `<div class="ask"><label class="lb" for="addText">${esc(W.addLabel)}</label>
    <textarea class="in area" id="addText" rows="4" placeholder="${esc(W.addPlaceholder)}" aria-describedby="addHint eAdd"></textarea>
    <p class="tip" id="addHint">${esc(addHint())}</p><p class="err" id="eAdd" role="alert"></p>
    <div class="acts"><button type="button" class="btn pri" data-act="sendAdd">${esc(W.addSend)}</button><button type="button" class="btn" data-act="closeAdd">${esc(W.close)}</button></div></div>`;
  $('#addText').value = writing.text;
  $('#addbtn').setAttribute('aria-expanded', 'true');
  $('#main').scrollTop = 0; $('#addText').focus({ preventScroll: true });
}
function closeAdd() { $('#addBox').innerHTML = ''; $('#addbtn').setAttribute('aria-expanded', 'false'); $('#addbtn').focus({ preventScroll: true }); }
async function post(url, body) {
  try {
    return await refresher.write(async () => {
      const out = await api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      requests = out.requests;
      if (out.task) tasks = find(out.task.id) ? tasks.map(x => (x.id === out.task.id ? out.task : x)) : [...tasks, out.task];
      return out;
    });
  } finally { refresher.run(); }
}
async function sendAdd() {
  if (sending) return;
  const area = $('#addText'), text = area.value, bad = badText(text);
  $('#eAdd').textContent = bad;
  if (bad) return area.focus();
  if (!writing.token) { writing.token = newToken(); keepWriting(); }
  const sent = writing.token;
  sending = true; area.readOnly = true; $('[data-act=sendAdd]').setAttribute('aria-disabled', 'true');
  try {
    await post('/api/requests', { token: sent, text });
    Object.assign(writing, { text: '', token: '' }); keepWriting();
    if ($('#addText')) closeAdd();
    drawRequests(true); toast(W.addSent);
  } catch (err) {
    if ($('#eAdd')) $('#eAdd').textContent = err.message; else toast(err.message);
  } finally {
    sending = false;
    const now = $('#addText');
    if (now) { now.readOnly = false; now.value = writing.text; $('[data-act=sendAdd]').removeAttribute('aria-disabled'); }
  }
}

function setRequests(next) {
  requests = Array.isArray(next) ? next : [];
  keepPlace(() => drawRequests(), $('#main').scrollTop > 0);
}
// 書いている途中は描き直さない（文字の変換が切れるため）。次の読み直しか、操作の後に描く
function drawRequests(force) {
  if (!today && !force) return;
  const html = requests.map(requestHtml).join(''), a = document.activeElement;
  if (html === requestsHtml || (!force && a?.id === 'reqText')) return;
  const key = a?.closest('#requests') && a.dataset.key;
  $('#requests').innerHTML = requestsHtml = html;
  if ($('#reqText')) $('#reqText').value = writing.extra;
  if (key) $(`#requests [data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
function requestHtml(r) {
  const off = reqBusy.has(r.id) ? ' aria-disabled="true"' : '';
  const button = (act, label, { pri, key = '', aria } = {}) =>
    `<button type="button" class="btn${pri ? ' pri' : ''}" data-act="${act}" data-pick="${esc(key)}" data-key="q${r.id}-${act}-${esc(key)}"${aria ? ` aria-label="${esc(aria)}"` : ''}${off}>${esc(label)}</button>`;
  const head = `<p class="said">${esc(r.text)}</p>`;
  if (r.waiting) return `<section class="ask small" data-req="${r.id}"><h2>${esc(W.reqWaiting)}</h2>${head}</section>`;
  const open = writing.id === r.id && r.state !== 'searching', say = r.state === 'ready' ? W.reqRevise : W.reqAnswer;
  const form = open ? `<label class="lb" for="reqText">${esc(r.state === 'asking' ? W.reqAnswerLabel : W.reqReviseLabel)}</label><textarea class="in area" id="reqText" data-key="q${r.id}-text" rows="3" aria-describedby="reqHint eReq"></textarea>
    <p class="tip" id="reqHint">${esc(addHint())}</p><p class="err" id="eReq" role="alert"></p>
    <div class="acts">${button('sendRevise', W.reqSend, { pri: true })}${button('closeRevise', W.close)}</div>` : '';
  if (r.state === 'searching') {
    const stuck = r.stalled || r.launch === 'unknown';
    return `<section class="ask small" data-req="${r.id}"><h2>${esc(r.stalled ? W.reqStalled : stuck ? W.reqUnknown : W.reqSearching)}</h2>${head}
      <div class="acts">${stuck ? button('retryReq', W.reqRetry) : ''}${button('cancelReq', W.reqDrop)}</div></section>`;
  }
  if (r.state !== 'ready') {
    const asking = r.state === 'asking';
    return `<section class="ask" data-req="${r.id}"><h2>${esc(asking ? W.reqAsking : r.launch === 'failed' ? W.reqNoLaunch : W.reqFailed)}</h2>${r.message ? `<p class="note">${esc(r.message)}</p>` : ''}${head}
      ${form || `<div class="acts">${asking ? button('openRevise', say, { pri: true }) : button('retryReq', W.reqRetry, { pri: true })}${button('cancelReq', W.reqDrop)}</div>`}</section>`;
  }
  // 同じ物が一覧にあれば、まとめるか別々に入れるかを選んでもらう。済んだ物には足せないので、知らせるだけ
  const twin = p => p.sameAs && !p.sameAs.done && !p.sameAs.dismissed;
  const cards = r.proposals.map(p => `<article class="plan"><h3>${esc(p.title)}</h3>
    ${p.sameAs ? `<p class="same">${esc(t(twin(p) ? 'reqSameAsk' : 'reqSame', { title: p.sameAs.title }))}</p>` : ''}
    <p class="line">${chips(p)}<span class="due">${esc(p.due ? dueFull(p) : W.noDue)}</span></p>
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    ${p.adding ? `<p class="tip">${esc(W.reqAdding)}</p>` : open ? '' : `${twin(p) ? `<p class="tip">${esc(W.reqMergeHint)}</p>` : ''}<div class="acts">${twin(p)
      ? button('mergeReq', W.reqMerge, { pri: true, key: p.key, aria: t('reqMergeLabel', { title: p.sameAs.title }) }) + button('acceptReq', W.reqSeparate, { key: p.key, aria: t('reqSeparateLabel', { title: p.title }) })
      : button('acceptReq', W.reqAccept, { pri: true, key: p.key, aria: t('reqAcceptLabel', { title: p.title }) })}${
      r.proposals.length === 1 ? button('openRevise', say) : ''}${button('dropReq', W.reqDrop, { key: p.key, aria: t('reqDropLabel', { title: p.title }) })}</div>`}</article>`).join('');
  return `<section class="ask" data-req="${r.id}"><h2>${esc(W.reqReady)}</h2>${head}${cards}${form || (r.proposals.length > 1 ? `<div class="acts">${button('openRevise', say)}</div>` : '')}</section>`;
}
const reqOf = b => requests.find(r => String(r.id) === b.closest('[data-req]').dataset.req);
// 受付への頼みを1つ送る。返事が来るまで、その受付のボタンは押せない
async function askReq(r, action, body, done) {
  if (reqBusy.has(r.id)) return;
  reqBusy.add(r.id); drawRequests(true);
  const mark = `q${r.id}`; taps.press(mark, spot); // 押した位置に上がってきた別のボタンや行を、続けて押さないようにする
  let out, error;
  try { out = await post(`/api/requests/${r.id}/${action}`, body); } catch (err) { error = err; }
  reqBusy.delete(r.id);
  if (error) { taps.release(mark); drawRequests(true); if ($('#eReq')) $('#eReq').textContent = error.message; else toast(error.message); return; }
  taps.settle(mark); done(out); drawRequests(true);
}
function openRevise(b) {
  const r = reqOf(b);
  if (writing.id !== r.id) Object.assign(writing, { id: r.id, extra: '' });
  keepWriting(); drawRequests(true); $('#reqText').focus({ preventScroll: true });
}
function sendRevise(b) {
  const r = reqOf(b), text = $('#reqText').value, bad = badText(text);
  $('#eReq').textContent = bad;
  if (bad) return $('#reqText').focus();
  askReq(r, 'revise', { round: r.round, text }, () => { Object.assign(writing, { id: null, extra: '' }); keepWriting(); toast(W.addSent); });
}
function acceptReq(b, action = 'accept') {
  const r = reqOf(b), p = r.proposals.find(x => x.key === b.dataset.pick);
  askReq(r, action, { key: p.key }, out => {
    if (!out.task) return toast(W.reqAdding, p.title); // スマホでは、パソコンが受け取ってから入る
    keepPlace(render, $('#main').scrollTop > 0);
    toast(action === 'merge' ? W.toastMerged : out.created ? W.toastAdded : W.toastExisting, out.task.title);
  });
}

/* ========== 一覧 ========== */
const active = () => tasks.filter(x => !x.dismissed);
const inView = () => (view === 'dismissed' ? tasks.filter(x => x.dismissed) : active().filter(x => x.done === (view === 'done')));
const narrowed = () => filter.length + facets.length > 0;
const matches = x => under(x, filter) && PARTS.hasTags(x.tags, facets);
const shown = () => inView().filter(matches);
const dueNow = x => !!x.due && !x.dueApprox && diff(x.due) <= 0; // 決まった期限が今日か過ぎた。自動で「今日やる」に入る
function groupOf(x) {
  if (x.done) { const n = -diff(localDay(x.doneAt)); return n <= 0 ? 'doneToday' : n <= 7 ? 'doneWeek' : 'doneBefore'; }
  if (dueNow(x) || x.todayBy) return 'todayList';
  if (!x.due) return 'noDue';
  const n = diff(x.due); return n < 0 ? 'approxPast' : n === 0 ? 'today' : n <= 7 ? 'week' : 'later';
}
function sections() {
  const keys = view === 'open' ? ['todayList', 'today', 'approxPast', 'week', 'later', 'noDue'] : ['doneToday', 'doneWeek', 'doneBefore'];
  const all = shown();
  const list = keys.map(k => ({ k, items: all.filter(x => groupOf(x) === k) })).filter(s => s.items.length);
  const filled = list.map(s => s.k).filter(k => k !== 'todayList');
  list.forEach(s => {
    s.items.sort((a, b) => (s.k.startsWith('done') ? b.doneAt.localeCompare(a.doneAt) : (a.due || '9999').localeCompare(b.due || '9999') || a.id - b.id));
    s.open = s.k === 'todayList' || fold.isOpen(s.k, filled);
  });
  return list;
}
// 大・中・小を縦に並べ、同じ段の札だけを横に並べる。色は案件（なければ会社）の札に付ける
// press: 詳細用。段の名前を付け、札を押すとその札で絞り込む
function chips(x, press) {
  const all = PARTS.tagChips(x.tags);
  return `<span class="chips${press ? ' is-press' : ''}" title="${esc(x.tagText)}">${[0, 1, 2, 3].map(level => {
    const row = all.filter(c => c.level === level).map(c => {
      const cls = `chip${level === 2 || (level === 1 && c.last) ? colorClass(pathColor(c.path)) : ''}`, name = `<span>${esc(c.name)}</span>`;
      return press ? `<button type="button" class="${cls} press" data-only="${esc(PARTS.tagKey(level, c.name))}" aria-label="${esc(t('filterBy', { name: c.name }))}">${name}</button>` : `<span class="${cls}">${name}</span>`;
    });
    return row.length ? `<span class="lvl">${press ? `<small>${esc(W.levelShort[level])}</small>` : ''}<span class="same">${row.join('')}</span></span>` : '';
  }).join('')}</span>`;
}
const memo = x => { const line = (x.note || '').split('\n').find(s => s.trim()); return line ? `<span class="memo">${esc(line.trim())}</span>` : ''; };
const newDot = `<span class="dot" role="img" aria-label="${esc(W.newItem)}"></span>`;
const isNew = x => !x.seen && !x.done;
function row(x) {
  if (picks) return pickRow(x);
  const due = x.done ? `<span class="due">${esc(t('dateDone', { date: md(localDay(x.doneAt)) }))}</span>`
    : `<span class="due${x.due && !x.dueApprox && diff(x.due) < 0 ? ' late' : ''}">${x.due ? esc(dueText(x.due, x.dueApprox)) : ''}</span>`;
  return `<li class="row${x.done ? ' is-done' : ''}${selected === x.id ? ' is-sel' : ''}" data-id="${x.id}">
    <button type="button" class="check" data-key="c${x.id}" role="checkbox" aria-checked="${x.done}" aria-label="${esc(t('checkLabel', { title: x.title }))}" title="${esc(W.check)}">${CHECK}</button>
    <button type="button" class="open" data-key="o${x.id}"><span class="txt"><span class="ttl">${isNew(x) ? newDot : ''}${esc(x.title)}</span>${chips(x)}</span>${due}</button>${x.done || groupOf(x) === 'todayList' ? ''
    : `<button type="button" class="add" data-act="toToday" data-key="n${x.id}" aria-label="${esc(t('toTodayLabel', { title: x.title }))}"><span>${esc(W.toToday)}</span></button>`}</li>`;
}
function render(focusKey) {
  if (!today) return;
  focusKey = focusKey || document.activeElement?.dataset?.key;
  if (picks) prunePicks();
  const cnt = d => active().filter(x => x.done === d && matches(x)).length;
  $$('.tab').forEach(b => {
    const d = b.dataset.view === 'done';
    b.innerHTML = `${esc(d ? W.done : W.open)}<span>${cnt(d)}</span>`;
    b.setAttribute('aria-pressed', String(b.dataset.view === view));
  });
  const fresh = active().filter(isNew).length;
  $('#newcount').innerHTML = fresh ? `<span class="dot"></span>${esc(t('newCount', { n: fresh }))}` : '';
  $('#filter').innerHTML = narrowed() ? `<div class="filter">${filter.length ? pathHtml(filter) : ''}${facets.map(key => facetHtml(key, JSON.parse(key)[1], X, 'u')).join('')}
    <button type="button" class="icon" data-act="clear" data-key="clear" aria-label="${esc(W.clearFilter)}" title="${esc(W.clearFilter)}">${X}</button></div>` : '';
  $('#list').innerHTML = view === 'dismissed' ? dismissedHtml() : listHtml() + dismissedLink();
  renderTree(); drawPick();
  if (focusKey) $(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}
function listHtml() {
  const secs = sections();
  if (!secs.length) return emptyHtml(view === 'done' ? W.emptyDone : W.emptyOpen);
  if (view === 'done') return secs.map(s => sectionHtml(s, 'h2')).join('');
  // 「今日やる」はいつも出す。ほかの期限の見出しは「ほかのタスク」の中に入れる
  const now = secs.find(s => s.k === 'todayList')?.items || [], rest = secs.filter(s => s.k !== 'todayList'), items = rest.flatMap(s => s.items);
  return `<section class="sec todayList"><h2><span>${esc(W.todayList)}</span><span class="n">${now.length}</span></h2>
    ${now.length ? `<ul>${now.map(row).join('')}</ul>` : `<p class="hint">${esc(W.todayEmpty)}</p>`}</section>
    ${items.length ? sectionHtml({ k: 'rest', items, open: fold.isOpen('rest', []), body: rest.map(s => sectionHtml(s, 'h3')).join('') }, 'h2') : ''}`;
}
function sectionHtml({ k, items, open, body }, h) {
  return `<section class="sec ${k}"><${h}><button type="button" class="secbtn" data-fold="${k}" data-key="s${k}" aria-expanded="${open}">
    ${CHEV}<span>${esc(W[k])}</span><span class="n">${items.length}</span>${!open && items.some(isNew) ? newDot : ''}</button></${h}>
    ${open ? body || `<ul>${items.map(row).join('')}</ul>` : ''}</section>`;
}
function emptyHtml(msg) {
  return `<div class="empty">${CHECK}<strong>${esc(narrowed() ? W.emptyFilter : msg)}</strong>${narrowed() ? `<button type="button" class="btn" data-act="clear">${esc(W.clearFilter)}</button>` : ''}</div>`;
}

/* ========== タスクではないもの ========== */
// 一覧のいちばん下に、小さく置く。1件もなければ出さない
function dismissedLink() {
  const n = tasks.length - active().length;
  return n ? `<div class="gone"><button type="button" data-act="showDismissed" data-key="gone">${esc(t('dismissedLink', { n }))}</button></div>` : '';
}
function dismissedHtml() {
  const items = shown().sort((a, b) => b.dismissedAt.localeCompare(a.dismissedAt));
  return `<div class="gonehead"><button type="button" class="icon" data-act="leaveDismissed" data-key="back" aria-label="${esc(W.back)}" title="${esc(W.back)}"><svg viewBox="0 0 16 16"><path d="m6 4 4 4-4 4"/></svg></button><h2>${esc(W.dismissedTitle)}</h2></div>
    ${items.length ? `<ul>${items.map(x => `<li class="row gonerow" data-id="${x.id}"><div><span class="ttl">${esc(x.title)}</span>${memo(x)}${chips(x)}${x.source ? `<small>${esc(W.source)}：${esc(x.source)}</small>` : ''}</div>
      <button type="button" class="btn" data-act="restore" data-key="r${x.id}" aria-label="${esc(t('restoreLabel', { title: x.title }))}">${esc(W.restore)}</button></li>`).join('')}</ul>` : emptyHtml(W.emptyDismissed)}`;
}
// 一時的に開いたものを戻す。絞り込み中は、結果が隠れないように全部開いておく
function resetFold() { fold.reset(); if (narrowed()) ['rest', 'today', 'approxPast', 'week', 'later', 'noDue'].forEach(k => fold.show(k)); }
function setView(v) { view = v; if (v !== 'open') endPick(); resetFold(); $('#main').scrollTop = 0; render(); }

/* ========== タグの絞り込み ========== */
// 札のボタン。押すと入れ切りする。end: 件数か、外す印
const facetHtml = (key, name, end, kind = 'f') => { const on = facets.includes(key); return `<button type="button" class="facet${on ? ' is-on' : ''}" data-facet="${esc(key)}" data-key="${kind}${esc(key)}" ${kind === 'u' ? `aria-label="${esc(t('unfilter', { name }))}"` : `aria-pressed="${on}"`}><span>${esc(name)}</span>${end}</button>`; };
function facetsHtml() {
  const levels = PARTS.tagChoices(shown().map(x => x.tags), facets);
  if (!levels.some(l => l.length)) return '';
  return `<div class="facets" role="group" aria-label="${esc(W.pickTags)}"><p class="none">${esc(W.pickTagsHint)}</p>${levels.map((list, i) => (list.length
    ? `<h3 class="lb">${esc(W.levels[i + 1])}</h3><div class="set">${list.map(c => facetHtml(c.key, c.name, `<small>${c.n}</small>`)).join('')}</div>` : '')).join('')}</div><h3 class="lb treehead">${esc(W.treeTitle)}</h3>`;
}
function renderTree() {
  const pool = inView().filter(x => PARTS.hasTags(x.tags, facets));
  const walk = prefix => {
    const lv = prefix.length; if (lv > 3) return '';
    const names = [...new Set(pool.flatMap(x => x.tags).filter(tag => starts(tag, prefix) && tag[lv]).map(tag => tag[lv]))];
    if (starts(filter, prefix) && filter[lv] && !names.includes(filter[lv])) names.push(filter[lv]); // 選択中は0件でも残す
    const order = n => (lv === 0 ? CATEGORIES.indexOf(n) : lv === 1 ? companyOrder(n) : 0);
    names.sort((a, b) => order(a) - order(b) || a.localeCompare(b, 'ja'));
    return names.map(n => {
      const path = [...prefix, n], key = esc(keyOf(path)), kids = pool.some(x => x.tags.some(tag => starts(tag, path) && tag[lv + 1])), open = !!treeOpen.get(keyOf(path));
      const on = keyOf(filter) === keyOf(path), color = lv === 1 || lv === 2 ? pathColor(path) : undefined;
      return `<li><div class="node${on ? ' is-on' : ''}"><button type="button" class="pick lv${lv}" data-path="${key}" data-key="p${key}" aria-pressed="${on}">
        ${color !== undefined && color !== null ? `<span class="sw${colorClass(color)}"></span>` : ''}<span class="nm">${esc(n)}</span><span class="n">${pool.filter(x => under(x, path)).length}</span></button>
        ${kids ? `<button type="button" class="tog" data-tog="${key}" data-key="t${key}" aria-expanded="${open}" aria-label="${esc(t(open ? 'collapse' : 'expand', { title: n }))}">${CHEV}</button>` : '<span class="gap"></span>'}</div>
        ${kids && open ? `<ul>${walk(path)}</ul>` : ''}</li>`;
    }).join('');
  };
  const body = walk([]);
  $('#tree').innerHTML = `${facetsHtml()}<ul><li><div class="node${narrowed() ? '' : ' is-on'}"><button type="button" class="pick lv0" data-path="[]" data-key="p" aria-pressed="${!narrowed()}">
    <span class="nm">${esc(W.allTags)}</span><span class="n">${inView().length}</span></button><span class="gap"></span></div></li>${body}</ul>${body ? '' : `<p class="none">${esc(W.tagsEmpty)}</p>`}`;
  $('#showResult').textContent = t('showResult', { n: shown().length });
}
// 階層で選ぶ。札の選びはそのまま。「すべて」と「解除」は、両方を外す
function setFilter(p, keys = p.length ? facets : []) {
  filter = p; facets = keys; resetFold();
  for (let i = 1; i < p.length; i++) treeOpen.set(keyOf(p.slice(0, i)), true);
  $('#main').scrollTop = 0; render();
}

function toggleFacet(key) { setFilter(filter, facets.includes(key) ? facets.filter(k => k !== key) : [...facets, key]); }
// 詳細の札を押した時。その札だけで絞る。スマホでは一覧が見えるように詳細を閉じる
function onlyFacet(key) { if (phone.matches) closeDetail(false); setFilter([], [key]); }

/* ========== 完了・タスクではない・今日へ の切り替え ========== */
const taps = window.PARTS.createTapGuard();
let spot = [0, 0]; // 今押した位置
const saved = new Set(); // 保存が済み、描き直しを待っている番号
function settle() { saved.forEach(id => taps.settle(id)); saved.clear(); }
// 変更を保存し、行を薄くしてから一覧を描き直す。change: 保存する内容, back: 取り消しで保存する内容
async function change(id, changeTo, back, message, focusKind) {
  const x = find(id), el = $(`.row[data-id="${id}"]`);
  if (!x || el?.classList.contains('leaving')) return;
  const keys = $$('.row').map(r => +r.dataset.id), at = keys.indexOf(id), next = keys[at + 1] ?? keys[at - 1];
  const key = focusKind + id, hadFocus = document.activeElement?.dataset?.key === key;
  if (el) {
    if ('done' in changeTo) { el.classList.toggle('is-done', changeTo.done); $('.check', el)?.setAttribute('aria-checked', changeTo.done); }
    el.classList.add('leaving');
  }
  taps.press(id, spot);
  try {
    await patch(id, changeTo);
  } catch (err) {
    taps.release(id); render(); toast(err.message, x.title);
    return;
  }
  saved.add(id); clearTimeout(renderTimer);
  const draw = () => render(hadFocus && document.activeElement?.dataset?.key === key && next ? focusKind + next : undefined);
  // 「今日へ」は、上の「今日やる」が1行増えるので、見ている場所を保つ
  renderTimer = setTimeout(() => { keepPlace(draw, 'today' in changeTo, id); settle(); }, 320);
  toast(message, x.title, async () => {
    clearTimeout(renderTimer); taps.release(id); settle();
    try { reveal(await patch(id, back), focusKind); } catch (err) { render(); toast(err.message, x.title); }
  });
}
function toggle(id) {
  const x = find(id);
  return change(id, { done: !x.done }, x.done ? { done: true, doneAt: x.doneAt } : { done: false }, x.done ? W.toastOpen : W.toastDone, 'c');
}
const dismiss = id => change(id, { dismissed: true }, { dismissed: false }, W.toastDismissed, 'o');
const restore = id => change(id, { dismissed: false }, { dismissed: true }, W.toastRestored, 'r');

async function toToday(id) {
  await change(id, { today: true }, { today: false }, W.toastToday, 'n');
  if (selected === id && !draft) drawRead();
}

// 元に戻したもの・保存したものを、見える場所に出す
function reveal(x, k) {
  if (view !== 'dismissed' && shown().includes(x)) {
    const s = sections().find(y => y.items.includes(x));
    if (!s.open) fold.show(s.k);
    if (view === 'open' && s.k !== 'todayList') fold.show('rest');
  }
  render(k + x.id);
  const el = $(`.row[data-id="${x.id}"]`); if (el) { el.scrollIntoView({ block: 'nearest' }); el.classList.add('flash'); }
}
function toast(msg, sub, undo) {
  undoFn = undo || null;
  $('#toastArea').innerHTML = `<div class="toast"><p>${esc(msg)}${sub ? `<small>${esc(sub)}</small>` : ''}</p>${undo ? `<button type="button" data-act="undo">${esc(W.undo)}</button>` : ''}</div>`;
  armToast();
}
function armToast() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if ($('.toast:hover') || $('#toastArea').contains(document.activeElement)) armToast(); else hideToast();
  }, 7000);
}
function hideToast() { clearTimeout(toastTimer); $('#toastArea').innerHTML = ''; undoFn = null; }
function undo() { const f = undoFn; hideToast(); if (f) f(); }

/* ========== 詳細 ========== */
const dirty = () => !!draft && (JSON.stringify(draft) !== JSON.stringify(original) || !!$('#fDue')?.validity.badInput);
function guard(fn) { if (dirty()) { pending = fn; drawFoot(); $('#detailFoot button').focus(); } else fn(); }
function openDetail(id) {
  const x = find(id);
  selected = id; pending = null; conflict = null;
  if (!x.seen) { x.seen = true; patch(id, { seen: true }).catch(() => {}); } // 次に開いた時も新着にしない
  draft = null; opener = 'o' + id; readHtml = ''; todaySaid = ''; consultSaid.delete(id); groupSaid.clear();
  drawRead(); render();
  $('#detail').classList.add('is-open'); modal();
  if (phone.matches) hideToast(); // 下のボタンに重なるため
  if (phone.matches) $('#detail .icon').focus({ preventScroll: true });
  $(`.row[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}
const awayHtml = `<div class="away"><button type="button" class="btn" data-act="dismissSel" aria-describedby="awayHint">${esc(W.dismiss)}</button><span id="awayHint">${esc(W.dismissHint)}</span></div>`;
const infoHtml = x => `${x.source ? `<dt>${esc(W.source)}</dt><dd>${esc(x.source)}</dd>` : ''}<dt>${esc(W.added)}</dt><dd>${esc(t('dateFull', parts(localDay(x.createdAt))))}</dd>`;
// 相談。押した後の知らせは、読む画面のボタンの下に出す（細い画面では、下のお知らせがボタンに重なるため）
const consulting = new Map(), consultSaid = new Map(); // 番号 → 待っている間の言葉 / 結果の言葉
const CONSULT_SAYS = { opened: 'consultOpened', resumed: 'consultOpened', failed: 'consultFailed', openFailed: 'consultOpenFailed' };
// 相談したいこと。新しい会話を始める時だけ出す（続きの時は、会話に直接書ける）。書きかけは、送れるまで残す
const topics = new Map(); // 番号か組か 'pick' → 書いた文
const topicHtml = key => `<label class="topic">${esc(W.topicLabel)}<textarea class="in area" rows="2" maxlength="1000" data-topic="${key}" data-key="topic-${key}" placeholder="${esc(W.topicPlaceholder)}"></textarea></label>`;
// スマホから送ったが、相談役に渡らなかった文を、欄に戻す（1つにつき1回）
const backed = new Set();
function backTopic({ id, key, topic }) {
  if (backed.has(id)) return;
  backed.add(id);
  if (!topics.get(key)?.trim()) topics.set(key, topic);
}
const topicBody = text => (text?.trim() ? { topic: text.trim() } : {});
// 前の会話が開いた時など。書いた文は渡っていないので、消さずに知らせる
const notPassed = (topic, result, state) => topic && (state === 'open' || ['resumed', 'starting'].includes(result));
function consultHtml(x) {
  if (x.done) return '';
  const state = x.consult?.state, wait = consulting.get(x.id) || (state === 'starting' ? W.consultStarting : '');
  const stuck = state === 'lost' ? W.consultLost : state === 'unknown' ? W.consultUnknown : '';
  const said = wait ? '' : consultSaid.get(x.id) || stuck;
  const label = wait || (stuck ? W.consultNew : state === 'open' ? W.consultResume : W.consult);
  return groupsHtml(x, `<div class="consult"><button type="button" class="btn" data-act="consult"${wait ? ' aria-disabled="true"' : ''}>${esc(label)}</button>${
    said ? `<p role="alert">${esc(said)}</p>` : state || wait ? '' : `<p>${esc(W.consultHint)}</p>`}${wait || (state === 'open' && !topics.get(x.id + '')) ? '' : topicHtml(x.id)}</div>`);
}

/* ========== 選んで、まとめて相談 ========== */
// picks: 選んでいる番号。null なら、いつもの一覧。選んでいる間は、行のどこを押しても選ぶだけ（完了や詳細は動かない）
const PICK_MIN = 2, PICK_MAX = 5; // src/consult.js と同じ
let picks = null, pickSaid = '';
const groupWait = new Map(), groupSaid = new Map(); // 組 → 待っている間の言葉 / 詳細に出す結果の言葉
const groupKey = ids => [...ids].sort((a, b) => a - b).join(',');
const groupFor = ids => (find(ids[0])?.groups || []).find(g => groupKey(g.ids) === groupKey(ids));
// 押すボタンの言葉と、下に出す言葉。1件だけの相談（consultHtml）と同じ決まり
function groupLook(ids, first) {
  const state = groupFor(ids)?.state, wait = groupWait.get(groupKey(ids)) || (state === 'starting' ? W.consultStarting : '');
  const stuck = state === 'lost' ? W.consultLost : state === 'unknown' ? W.consultUnknown : '';
  return { wait, stuck, label: wait || (stuck ? W.consultNew : state === 'open' ? W.consultResume : first) };
}
// 詳細に、そのタスクが入っている組を1つずつ出す
function groupsHtml(x, own) {
  return own + (x.groups || []).map(({ ids }) => {
    const { wait, stuck, label } = groupLook(ids, W.consultResume), said = wait ? '' : groupSaid.get(groupKey(ids)) || stuck;
    return `<div class="consult group"><p>${esc(t('groupWith', { n: ids.length, titles: ids.map(id => find(id)?.title || '').join('、') }))}</p>
      <button type="button" class="btn" data-act="consultGroup" data-key="g${groupKey(ids)}" data-ids="${groupKey(ids)}"${wait ? ' aria-disabled="true"' : ''}>${esc(label)}</button>${said ? `<p role="alert">${esc(said)}</p>` : ''}${!wait && (stuck || topics.get(groupKey(ids))) ? topicHtml(groupKey(ids)) : ''}</div>`;
  }).join('');
}
function pickRow(x) {
  const on = picks.has(x.id);
  return `<li class="row pickrow${on ? ' is-sel' : ''}" data-id="${x.id}"><button type="button" class="open" data-key="o${x.id}" role="checkbox" aria-checked="${on}"><span class="box">${CHECK}</span><span class="txt"><span class="ttl">${esc(x.title)}</span>${chips(x)}</span>${
    x.due ? `<span class="due${!x.dueApprox && diff(x.due) < 0 ? ' late' : ''}">${esc(dueText(x.due, x.dueApprox))}</span>` : ''}</button></li>`;
}
function startPick() {
  guard(() => {
    if (selected !== null) closeDetail(false);
    hideToast(); picks = new Set(); pickSaid = '';
    if (view !== 'open') setView('open'); else render();
    ($('#list .pickrow .open') || $('#pickBar button'))?.focus({ preventScroll: true });
  });
}
function endPick() { picks = null; pickSaid = ''; pickFor = null; topics.delete('pick'); }
// 書いた文は、書いた時に選んでいたタスクの物。全部入れ替わったら、その組にしまって欄を空ける。同じ組を選べば戻る
let pickFor = null;
function swapTopic(ids) {
  const text = topics.get('pick')?.trim(), key = groupKey(ids);
  if (text && pickFor && ids.length && !ids.some(id => pickFor.includes(id))) { topics.set(groupKey(pickFor), text); topics.delete('pick'); }
  if (!topics.get('pick')?.trim() && ids.length >= PICK_MIN && topics.get(key)?.trim()) { topics.set('pick', topics.get(key)); pickFor = ids; }
}
function stopPick() { endPick(); render('pick'); }
// 選んでいる間に、ほかで完了などになった分を外す
function prunePicks() {
  const gone = [...picks].filter(id => { const x = find(id); return !x || x.done || x.dismissed; });
  gone.forEach(id => picks.delete(id));
  if (gone.length) pickSaid = t('pickDropped', { n: gone.length });
}
function pick(id) {
  if (groupWait.has(groupKey(picks))) return; // 頼んでいる間は変えない
  if (!picks.has(id) && picks.size >= PICK_MAX) pickSaid = t('pickFull', { max: PICK_MAX });
  else { pickSaid = ''; if (!picks.delete(id)) picks.add(id); }
  render();
}
function drawPick() {
  $('#pickbtn').hidden = !!picks || view !== 'open';
  $('#main').classList.toggle('is-picking', !!picks);
  if (!picks) { $('#pickBar').innerHTML = ''; return; }
  const ids = [...picks], n = ids.length, enough = n >= PICK_MIN, { wait, stuck, label } = enough ? groupLook(ids, t('pickSend', { n })) : { label: t('pickSend', { n }) };
  const hidden = ids.filter(id => !$(`#list .row[data-id="${id}"]`)).map(find); // 絞り込みや、閉じた見出しで隠れた分
  const said = wait ? '' : pickSaid || stuck || (enough ? '' : t('pickHint', { max: PICK_MAX }));
  swapTopic(ids);
  // 書く欄は作り直さない（書いている途中の変換が切れないように）
  if (!$('.pickbar')) $('#pickBar').innerHTML = `<div class="pickbar" role="region" aria-label="${esc(W.pickStart)}"><div class="picktop"></div>${topicHtml('pick')}</div>`;
  const box = $('.pickbar textarea');
  if (box.value !== (topics.get('pick') || '')) box.value = topics.get('pick') || '';
  $('.pickbar .topic').hidden = !enough || !!wait || (label === W.consultResume && !topics.get('pick'));
  $('.picktop').innerHTML = `
    ${hidden.length ? `<div class="hid"><small>${esc(W.pickHidden)}</small>${hidden.map(x => `<button type="button" class="facet" data-unpick="${x.id}" data-key="u${x.id}" aria-label="${esc(t('pickRemove', { title: x.title }))}"><span>${esc(x.title)}</span>${X}</button>`).join('')}</div>` : ''}
    <p class="cnt" role="status"><b>${esc(t('pickCount', { n, max: PICK_MAX }))}</b>${said ? `<span>${esc(said)}</span>` : ''}</p>
    <div class="acts"><button type="button" class="btn" data-act="stopPick" data-key="stopPick">${esc(W.pickCancel)}</button><button type="button" class="btn pri" data-act="sendPick" data-key="sendPick"${!enough || wait ? ' aria-disabled="true"' : ''}>${esc(label)}</button></div>`;
}
// 戻り値: うまくいかなかった時の言葉。始まった・開けた時は空
async function askGroup(ids, from = groupKey(ids)) {
  const key = groupKey(ids), state = groupFor(ids)?.state, { topic } = topicBody(topics.get(from));
  if (topic) topics.set(key, topic); // 待つ間に選ぶのをやめても、渡らなければ残る
  groupWait.set(key, state === 'open' ? W.consultResuming : W.consultStarting); groupSaid.delete(key);
  const show = () => { if (picks) render(); if (selected !== null && !draft) drawRead(); };
  show();
  let bad = '';
  try {
    const out = await api('/api/consults', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tasks: key.split(',').map(Number), fresh: state === 'lost' || state === 'unknown', ...(state === 'open' ? {} : { topic }) }),
    });
    await refresher.write(async () => { tasks = tasks.map(y => out.tasks.find(z => z.id === y.id) || y); });
    bad = { failed: W.consultFailed, openFailed: W.consultOpenFailed, lost: W.consultLost, unknown: W.consultUnknown }[out.result] || (notPassed(topic, out.result, state) ? W.topicKept : '');
    if (!bad && topic) for (const k of [from, key]) if (topics.get(k)?.trim() === topic) topics.delete(k);
    if (!bad) toast(out.result === 'opened' || out.result === 'resumed' ? W.consultOpened : W.consultStarting);
  } catch (err) {
    bad = err.message;
    refresher.run();
  }
  groupWait.delete(key);
  return { bad, show };
}
async function sendPick() {
  const ids = [...picks];
  if (ids.length < PICK_MIN || groupLook(ids, '').wait) return;
  const mine = picks, { bad, show } = await askGroup(ids, 'pick');
  if (picks !== mine) { if (bad) toast(bad); return show(); } // 待つ間にやめた
  if (bad) { pickSaid = bad; render(); } else stopPick();
}
async function consultGroup(key) {
  const ids = key.split(',').map(Number), id = selected;
  if (groupLook(ids, '').wait) return;
  const { bad, show } = await askGroup(ids);
  if (bad) { if (selected === id && !draft) groupSaid.set(key, bad); else toast(bad); }
  show();
}
// 今日やるに入れる／外す。期限で自動で入ったものは外せない
let todaySaid = '', todayBusy = false;
function todayHtml(x) {
  if (x.done) return '';
  const fixed = dueNow(x), said = todaySaid || (fixed ? W.todayFixed : '');
  return `<div class="consult"><button type="button" class="btn" data-act="todaySel"${fixed ? ' aria-disabled="true"' : ''}>${esc(fixed || x.todayBy ? W.unpickToday : W.pickToday)}</button>${
    said ? `<p${todaySaid ? ' role="alert"' : ''}>${esc(said)}</p>` : ''}</div>`;
}
async function todaySel() {
  const id = selected, x = find(id);
  if (dueNow(x) || todayBusy) return;
  todayBusy = true; todaySaid = '';
  try { await patch(id, { today: !x.todayBy }); } catch (err) { if (selected === id) todaySaid = err.message; }
  todayBusy = false;
  keepPlace(render, $('#main').scrollTop > 0, id);
  if (selected === id && !draft) drawRead();
}
async function consult() {
  const id = selected, x = find(id), state = x.consult?.state, { topic } = topicBody(topics.get(id + ''));
  if (consulting.has(id) || state === 'starting') return;
  const show = () => { if (selected === id && !draft) drawRead(); };
  consulting.set(id, state === 'open' ? W.consultResuming : W.consultStarting);
  consultSaid.delete(id); show();
  let said = '';
  try {
    const { result, task } = await api(`/api/tasks/${id}/consult`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fresh: state === 'lost' || state === 'unknown', ...(state === 'open' ? {} : { topic }) }),
    });
    // 待つ間も自動の読み直しは続ける。結果を入れる時だけ、古い内容で上書きされないようにする
    await refresher.write(async () => { tasks = tasks.map(y => (y.id === id ? task : y)); });
    said = notPassed(topic, result, state) ? W.topicKept : W[CONSULT_SAYS[result]] || '';
    if (['opened', 'started'].includes(result) && !notPassed(topic, result, state)) topics.delete(id + ''); // スマホ（started）は、渡らなければ後で欄に戻る
  } catch (err) {
    said = err.message;
    refresher.run();
  }
  consulting.delete(id);
  if (selected === id && !draft) { if (said) consultSaid.set(id, said); show(); }
  else toast(said || { lost: W.consultLost, unknown: W.consultUnknown }[find(id)?.consult?.state] || W.consultStarting, x.title);
}
// まず読む画面。中身が変わった時だけ描き直す（自動の読み直しで、読んでいる場所や選んだ文字が動かないように）
function drawRead() {
  const x = find(selected), html = `<div class="form read">
    <div class="ph"><h2 id="detailTitle">${esc(W.detail)}</h2><button type="button" class="icon" data-act="closeDetail" aria-label="${esc(W.close)}">${X}</button></div>
    <div class="body" tabindex="-1">
      <h3 class="rt">${esc(x.title)}</h3>
      <p class="note${x.note ? '' : ' no'}">${esc(x.note || W.noNote)}</p>
      ${consultHtml(x)}
      ${todayHtml(x)}
      <dl class="info"><dt>${esc(W.fieldDue)}</dt><dd>${esc(dueFull(x))}</dd><dt>${esc(W.tags)}</dt><dd>${chips(x, true)}</dd>${infoHtml(x)}</dl>
      ${awayHtml}
    </div><div class="foot"><button type="button" class="btn" data-act="edit">${esc(W.edit)}</button><button type="button" class="btn pri" data-act="toggleSel">${esc(x.done ? W.toOpen : W.check)}</button></div></div>`;
  if (html === readHtml || (composing && document.activeElement?.dataset.topic)) return; // 変換の途中は、次の読み直しまで待つ
  const top = $('#detail .read .body')?.scrollTop || 0, act = $('#detail').contains(document.activeElement) && document.activeElement.dataset.act, group = act && document.activeElement.dataset.ids;
  const box = document.activeElement?.closest?.('#detail [data-topic]'), caret = box && [box.dataset.topic, box.selectionStart, box.selectionEnd];
  $('#detail').innerHTML = readHtml = html;
  for (const a of $$('#detail [data-topic]')) {
    a.value = topics.get(a.dataset.topic) || '';
    if (caret?.[0] === a.dataset.topic) { a.focus({ preventScroll: true }); a.setSelectionRange(caret[1], caret[2]); }
  }
  $('#detail .body').scrollTop = top;
  if (act) $(`#detail [data-act="${act}"]${group ? `[data-ids="${group}"]` : ''}`)?.focus({ preventScroll: true });
}
// 編集をやめて、読む画面に戻る
function backToRead() {
  draft = null; pending = null; conflict = null; readHtml = '';
  drawRead(); $('#detail [data-act=edit]').focus({ preventScroll: true });
}
// 編集中のタグ1つ。names: 区分・大・中・小, fresh: その段は新しい名前を入力している
const draftTag = tag => ({ names: [0, 1, 2, 3].map(i => tag[i] || ''), fresh: [false, false, false, false] });
function startEdit() {
  const x = find(selected), note = x.note || '', approx = !!x.dueApprox;
  pending = null; conflict = null; approxTouched = false;
  draft = { title: x.title, note, due: x.due || '', approx, tags: x.tags.map(draftTag) };
  original = structuredClone(draft); base = { title: x.title, note, due: x.due, dueApprox: approx, tags: x.tags };
  $('#detail').innerHTML = `<form class="form" id="form" novalidate>
    <div class="ph"><h2 id="detailTitle">${esc(W.detail)}</h2><button type="button" class="icon" data-act="closeDetail" aria-label="${esc(W.close)}">${X}</button></div>
    <div class="body">
      <button type="button" class="state${x.done ? ' is-done' : ''}" data-act="toggleSel" role="checkbox" aria-checked="${x.done}"><span class="check">${CHECK}</span>${esc(W.check)}</button>
      <div><label class="lb" for="fTitle">${esc(W.fieldTitle)}</label><textarea class="in" id="fTitle" rows="1" maxlength="200" aria-describedby="eTitle">${esc(x.title)}</textarea><p class="err" id="eTitle" role="alert"></p></div>
      <div class="f"><label class="lb" for="fNote">${esc(W.note)}</label><textarea class="in area" id="fNote" rows="4" aria-describedby="eNote">${esc('\n' + note)}</textarea><p class="err" id="eNote" role="alert"></p></div>
      <div class="f"><label class="lb" for="fDue">${esc(W.fieldDue)}</label><div class="duel"><input class="in" type="date" id="fDue" max="9999-12-31" value="${esc(draft.due)}" aria-describedby="eDue"><button type="button" class="btn" data-act="clearDue">${esc(W.clearDue)}</button></div><label class="ck"><input type="checkbox" id="fApprox">${esc(W.approx)}<small>${esc(W.approxHint)}</small></label><p class="err" id="eDue" role="alert"></p></div>
      <div class="f" role="group" aria-label="${esc(W.tags)}"><span class="lb">${esc(W.tags)}</span><div id="levels"></div></div>
      <dl class="info">${infoHtml(x)}</dl>
      ${awayHtml}
    </div><div class="foot" id="detailFoot"></div></form>`;
  drawLevels(); drawFoot(); drawApprox(); grow();
  if (phone.matches) hideToast();
  $('#detail .icon').focus({ preventScroll: true });
}
function drawApprox() { const a = $('#fApprox'); a.disabled = !draft.due; a.checked = draft.approx; }
function closeDetail(back = true) {
  selected = null; draft = null; pending = null; conflict = null;
  $('#detail').classList.remove('is-open'); modal();
  if (!phone.matches) $('#detail').innerHTML = '';
  if (back) render(opener);
}
function grow() {
  const body = $('#detail .body'), top = body?.scrollTop;
  for (const a of $$('#fTitle,#fNote')) { a.style.height = 'auto'; a.style.height = a.scrollHeight + 2 + 'px'; }
  if (body) body.scrollTop = top; // 高さを測り直す間に動いた分を戻す
}
// 重なった項目の最新の値。選ぶ前に見えるようにする
function conflictHtml() {
  const x = conflict.task, now = { title: [W.fieldTitle, x.title], note: [W.note, x.note || W.noNote], due: [W.fieldDue, dueFull(x)], tags: [W.tags, x.tagText] };
  return `<p id="conflictMsg" role="alert" tabindex="-1">${esc(W.conflict)}</p>${conflict.fields.map(f =>
    `<p class="now">${esc(t('conflictNow', { name: now[f][0], value: now[f][1] }))}</p>`).join('')}
    <button type="button" class="btn" data-act="showLatest">${esc(W.showLatest)}</button><button type="button" class="btn" data-act="saveMine">${esc(W.saveMine)}</button>`;
}
// 重なった項目と、触っていない項目を最新にする。ほかの項目の入力は、未保存のまま残す
function showLatest() {
  const mine = draft, start = original, startBase = base, clashed = conflict.fields;
  const edited = { title: mine.title !== start.title, note: mine.note !== start.note, due: mine.due !== start.due || mine.approx !== start.approx, tags: keyOf(mine.tags) !== keyOf(start.tags) };
  const touched = approxTouched;
  startEdit();
  for (const f of Object.keys(edited)) {
    if (!edited[f] || clashed.includes(f)) continue;
    draft[f] = mine[f]; base[f] = startBase[f];
    if (f === 'due') { draft.approx = mine.approx; base.dueApprox = startBase.dueApprox; approxTouched = touched; }
  }
  $('#fTitle').value = draft.title; $('#fNote').value = draft.note; $('#fDue').value = draft.due;
  drawLevels(); drawApprox(); grow();
  $('#fTitle').focus({ preventScroll: true });
}
function drawFoot(error) {
  $('#detailFoot').innerHTML = pending
    ? `<p role="alert">${esc(W.unsaved)}</p><button type="button" class="btn pri" data-act="keep">${esc(W.keepEditing)}</button><button type="button" class="btn" data-act="discard">${esc(W.discard)}</button>`
    : conflict ? conflictHtml()
    : `${error ? `<p role="alert">${esc(error)}</p>` : ''}<button type="button" class="btn" data-act="cancel">${esc(W.cancel)}</button><button type="button" class="btn pri" data-act="save">${esc(W.save)}</button>`;
}
// n: 何個目のタグか, i: 段
const optionsFor = ({ names, fresh }, i) => [...new Set([
  ...active().flatMap(x => x.tags).filter(tag => names.slice(0, i).every((v, j) => tag[j] === v) && tag[i]).map(tag => tag[i]),
  ...(names[i] && !fresh[i] ? [names[i]] : []),
])];
function drawLevels() {
  const many = draft.tags.length > 1;
  $('#levels').innerHTML = draft.tags.map((d, n) => `<fieldset class="tagset"><legend class="lb">${esc(t('tagNumber', { n: n + 1 }))}</legend>${W.levels.map((name, i) => {
    const opts = i === 0 ? CATEGORIES : optionsFor(d, i), v = d.names[i], off = i > 1 && !d.names[i - 1], at = `${n}-${i}`;
    return `<div class="lv"><label class="lb" for="lv${at}">${esc(name)}</label><select class="in" id="lv${at}" data-lv="${at}"${off ? ' disabled' : ''}>
      ${i ? `<option value="">${esc(W.none)}</option>` : ''}${opts.map(o => `<option value="=${esc(o)}"${!d.fresh[i] && o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}
      ${i ? `<option value="+"${d.fresh[i] ? ' selected' : ''}>${esc(W.newName)}</option>` : ''}</select>
      ${d.fresh[i] ? `<input class="in nw" data-nw="${at}" value="${esc(v)}" maxlength="40" aria-label="${esc(t('newNameLabel', { title: name }))}"><p class="err" data-enw="${at}" role="alert"></p>` : ''}</div>`;
  }).join('')}<p class="err" id="eTag${n}" role="alert"></p>${many ? `<button type="button" class="btn sm" data-act="removeTag" data-n="${n}">${esc(W.removeTag)}</button>` : ''}</fieldset>`).join('')
    + `<button type="button" class="btn sm" data-act="addTag">${esc(W.addTag)}</button>`;
}
function addTag() { draft.tags.push(draftTag([CATEGORIES[0]])); drawLevels(); $(`#lv${draft.tags.length - 1}-1`).focus(); }
function removeTag(b) { draft.tags.splice(+b.dataset.n, 1); drawLevels(); $('[data-act=addTag]').focus(); }
async function save() {
  if (busy) return;
  const title = draft.title.replace(/\s+/g, ' ').trim();
  $$('#detail .err').forEach(e => { e.textContent = ''; });
  if (!title) { $('#eTitle').textContent = W.errTitle; $('#fTitle').focus(); return; }
  const note = draft.note.replace(/[^\S\n]+$/gm, '').replace(/^\n+|\n+$/g, ''); // src/tags.js の cleanNote と同じ
  if (note.length > MAX_NOTE) { $('#eNote').textContent = t('errNote', { max: MAX_NOTE, n: note.length }); $('#fNote').focus(); return; }
  if ($('#fDue').validity.badInput) { $('#eDue').textContent = W.errDate; $('#fDue').focus(); return; }
  for (const [n, d] of draft.tags.entries()) {
    const miss = d.fresh.findIndex((f, i) => f && !d.names[i].trim());
    if (miss > -1) { $(`[data-enw="${n}-${miss}"]`).textContent = W.errName; $(`[data-nw="${n}-${miss}"]`).focus(); return; }
    if (d.names[0] === '仕事' && !d.names[1]) { $('#eTag' + n).textContent = W.errCompany; $(`#lv${n}-1`).focus(); return; }
  }
  const tags = draft.tags.map(d => d.names.map(s => s.trim()).filter(Boolean));

  // 直した項目だけ送る（開いている間に、秘書ボットが直した別の項目を上書きしない）
  const edit = {};
  if (title !== base.title) edit.title = title;
  if (note !== base.note) edit.note = note;
  const approx = draft.approx && !!draft.due;
  if ((draft.due || null) !== base.due || approx !== base.dueApprox) { edit.due = draft.due || null; edit.dueApprox = approx; }
  if (keyOf(tags) !== keyOf(base.tags)) edit.tags = tags;
  const id = selected;
  let x = find(id);
  if (Object.keys(edit).length) {
    busy = true;
    try { x = await patch(id, { ...edit, base }); } catch (err) {
      conflict = err.conflict || null;
      if (conflict) conflict.fields = [...new Set(conflict.fields.map(f => (f === 'dueApprox' ? 'due' : f)))]; // 期限と目安は1組
      if (conflict) { tasks = tasks.map(y => (y.id === id ? conflict.task : y)); render(); } // 一覧は最新に。入力はそのまま残す
      drawFoot(err.message); $('#conflictMsg')?.focus();
      return;
    } finally { busy = false; }
  }
  if (selected === id) closeDetail(false);
  reveal(x, 'o'); toast(W.toastSaved, x.title);
}

/* ========== スマホの下から出る画面 ========== */
function modal() {
  const d = phone.matches && $('#detail').classList.contains('is-open'), s = phone.matches && $('#side').classList.contains('is-open');
  $('#scrim').classList.toggle('is-open', d || s); $('#main').inert = d || s;
  for (const [el, on] of [[$('#detail'), d], [$('#side'), s]]) {
    if (on) { el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); } else { el.removeAttribute('role'); el.removeAttribute('aria-modal'); }
  }
}
function openSide() { hideToast(); $('#side').classList.add('is-open'); modal(); $('#side .close').focus({ preventScroll: true }); }
function closeSide(back = true) { $('#side').classList.remove('is-open'); modal(); if (back) $('#tagbtn').focus(); }
phone.addEventListener('change', () => { $('#side').classList.remove('is-open'); modal(); grow(); });

/* ========== 明るさ ========== */
function labelTheme() {
  const text = window.THEME.get() === 'dark' ? W.toLight : W.toDark;
  $('#theme').setAttribute('aria-label', text); $('#theme').title = text;
}

/* ========== 操作 ========== */
async function openBig() {
  let out = {};
  try { out = await HOST.open('tasks'); } catch { /* 下で知らせる */ }
  if (out.opened === 'browser') toast(W.openedBrowser); else if (!out.opened) toast(W.openFailed);
}
if (HOST?.open) {
  $('#theme').insertAdjacentHTML('beforebegin', `<button type="button" class="icon big" data-act="openBig" aria-label="${esc(W.openBig)}" title="${esc(W.openBig)}"><svg viewBox="0 0 18 18"><path d="M10.500 3H15v4.500M15 3l-6 6M7.500 4H4.500A1.500 1.500 0 0 0 3 5.500v8A1.500 1.500 0 0 0 4.500 15h8a1.500 1.500 0 0 0 1.500-1.500V10.500"/></svg></button>`);
}
const acts = {
  openAdd, closeAdd, sendAdd: () => { sendAdd(); }, openRevise, sendRevise, acceptReq: b => acceptReq(b), mergeReq: b => acceptReq(b, 'merge'),
  closeRevise: () => { writing.id = null; keepWriting(); drawRequests(true); },
  retryReq: b => { const r = reqOf(b); askReq(r, 'retry', { round: r.round }, () => {}); },
  dropReq: b => { askReq(reqOf(b), 'drop', { key: b.dataset.pick }, () => toast(W.toastDropped)); },
  cancelReq: b => { askReq(reqOf(b), 'cancel', {}, () => toast(W.toastDropped)); },
  openBig, consult: () => { consult(); }, startPick, stopPick, sendPick: () => { sendPick(); }, consultGroup: b => { consultGroup(b.dataset.ids); }, todaySel: () => { todaySel(); },
  toToday: b => { toToday(+b.closest('.row').dataset.id); },
  openSide, closeSide: () => closeSide(), undo, clear: () => setFilter([]),
  theme: () => { window.THEME.set(window.THEME.get() === 'dark' ? 'light' : 'dark'); labelTheme(); },
  addTag, removeTag, closeDetail: () => guard(() => closeDetail()), cancel: backToRead, edit: startEdit, save: () => save(),
  keep: () => { pending = null; drawFoot(); $('#fTitle').focus(); },
  discard: () => { const f = pending; draft = null; pending = null; f(); },
  showLatest,
  // 見えている最新の値を確かめた上で保存する。その間にまた変わっていれば、もう一度知らせる
  saveMine: () => { conflict.fields.forEach(f => { base[f] = conflict.task[f]; if (f === 'due') base.dueApprox = conflict.task.dueApprox; }); conflict = null; drawFoot(); save(); },
  clearDue: () => { $('#fDue').value = ''; draft.due = ''; draft.approx = false; drawApprox(); $('#eDue').textContent = ''; },
  toggleSel: () => { const id = selected; guard(() => { closeDetail(); toggle(id); }); },
  dismissSel: () => { const id = selected; guard(() => { closeDetail(); dismiss(id); }); },
  restore: b => restore(+b.closest('.row').dataset.id),
  showDismissed: () => guard(() => { if (selected !== null) closeDetail(false); filter = []; facets = []; setView('dismissed'); $('[data-key=back]').focus({ preventScroll: true }); }),
  leaveDismissed: () => { filter = []; facets = []; setView('open'); },
};
document.addEventListener('click', e => {
  if (e.target.id === 'scrim') return $('#detail').classList.contains('is-open') ? acts.closeDetail() : closeSide();
  const b = e.target.closest('button'); if (busy) return;
  const box = b?.getBoundingClientRect();
  spot = e.detail || !box ? [e.clientX, e.clientY] : [box.x + box.width / 2, box.y + box.height / 2]; // キーで押した時は、ボタンの真ん中
  if (e.target.closest('#list,#requests') && taps.blocks(spot)) return;
  if (!b) { // 行のすき間を押しても、丸のほかなら詳細を開く
    const r = e.target.closest('#list .row:not(.gonerow,.leaving)'), n = +r?.dataset.id;
    if (r && picks) pick(n);
    else if (r && selected !== n) guard(() => openDetail(n));
    return;
  }
  const d = b.dataset, id = +b.closest('.row')?.dataset.id;
  if (d.act) acts[d.act](b);
  else if (d.unpick) pick(+d.unpick);
  else if (picks && b.closest('#list .row')) pick(id);
  else if (d.view) setView(d.view);
  else if (d.fold) { fold.set(d.fold, b.getAttribute('aria-expanded') !== 'true'); render('s' + d.fold); }
  else if (d.tog) { treeOpen.set(d.tog, !treeOpen.get(d.tog)); render('t' + d.tog); }
  else if (d.facet) toggleFacet(d.facet);
  else if (d.only) onlyFacet(d.only);
  else if (d.path !== undefined) setFilter(JSON.parse(d.path));
  else if (b.classList.contains('check')) { if (selected === id) acts.toggleSel(); else toggle(id); }
  else if (b.classList.contains('open') && selected !== id && !b.closest('.leaving')) guard(() => openDetail(id));
});
document.addEventListener('submit', e => e.preventDefault()); // 保存はボタンと Enter から。Orca の中では submit が届かないことがある
document.addEventListener('input', e => {
  const at = e.target.dataset.topic;
  if (at) {
    topics.set(at, e.target.value);
    if (at === 'pick') { pickFor = [...picks]; if (!e.target.value.trim()) topics.delete(groupKey(picks)); } // 消した文は戻さない
    return;
  }
  const el = e.target;
  if (el.id === 'addText') { writing.text = el.value; writing.token = ''; keepWriting(); $('#eAdd').textContent = ''; }
  if (el.id === 'reqText') { writing.extra = el.value; keepWriting(); $('#eReq').textContent = ''; }
  if (el.id === 'fTitle') { draft.title = el.value; grow(); }
  if (el.id === 'fNote') { draft.note = el.value; grow(); }
  if (el.id === 'fApprox') { draft.approx = el.checked; approxTouched = true; }
  if (el.id === 'fDue') { // 日付を直したら、決まった期限とみなす。目安を自分で選んだ後は、それに従う
    draft.due = el.value;
    if (!draft.due || !approxTouched) draft.approx = false;
    drawApprox();
  }
  if (el.dataset.nw) { const [n, i] = el.dataset.nw.split('-'); draft.tags[n].names[i] = el.value; }
});
document.addEventListener('change', e => {
  const at = e.target.dataset.lv; if (!at) return;
  const [n, i] = at.split('-').map(Number), d = draft.tags[n], v = e.target.value;
  d.fresh[i] = v === '+'; d.names[i] = v[0] === '=' ? v.slice(1) : '';
  for (let j = i + 1; j < 4; j++) { d.names[j] = ''; d.fresh[j] = false; } // 上の階層を変えたら、下は選び直す
  drawLevels(); (d.fresh[i] ? $(`[data-nw="${at}"]`) : $('#lv' + at)).focus();
});
document.addEventListener('keydown', e => {
  if (e.isComposing) return;
  const a = document.activeElement;
  if (e.key === 'Enter' && a.id === 'fTitle') return e.preventDefault();
  if (e.key === 'Enter' && a.matches('#form input:not([type=checkbox])')) { e.preventDefault(); if (!pending && !conflict && !busy) save(); return; }
  if (e.key === 'Escape') {
    if (a.id === 'addText') return closeAdd();
    if (a.id === 'reqText') return acts.closeRevise();
    if (a.dataset.topic) return a.blur(); // 書いた文を、うっかり消さない
    if (pending) acts.keep(); else if (draft) guard(backToRead); else if ($('#detail').classList.contains('is-open')) acts.closeDetail(); else if ($('#side').classList.contains('is-open')) closeSide(); else if (picks) stopPick();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && undoFn && !a.matches('input,textarea')) { e.preventDefault(); return undo(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { // 上下キーで一覧とタグを移動
    const set = a.matches('.check,.open,.secbtn,.add') ? $$(a.matches('.check') ? '#list .check' : a.matches('.add') ? '#list .add' : '#list .secbtn,#list .open') : a.matches('.pick') ? $$('.pick') : null;
    if (set) { e.preventDefault(); set[set.indexOf(a) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); }
  }
  if (e.key === 'Tab') { // 下から出た画面の中だけを回る
    const box = $('[aria-modal]'); if (!box) return;
    const f = $$('button,input,select,textarea', box).filter(x => !x.disabled && x.offsetParent), first = f[0], last = f.at(-1);
    if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
});

$$('[data-t]').forEach(el => { el.textContent = W[el.dataset.t]; });
$$('[data-label]').forEach(el => el.setAttribute('aria-label', W[el.dataset.label]));
$('#side').setAttribute('aria-labelledby', 'sideTitle');
labelTheme();
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => { setTimeout(() => { pressing = false; }); }, true);
refresher.run();
addEventListener('focus', () => refresher.run());
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresher.run(); });

})();
