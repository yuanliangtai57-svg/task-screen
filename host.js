'use strict';

// スマホ用のつなぎ役。読むのは app.json（パソコンが置く控え）、変えるのは「頼みごと」を1つ送るだけ。
// 送った分は、パソコンが受け取るまで、この端末で先に反映して見せる。画面そのものは public/ と同じ
(function (root) {
  const REPO = 'my-tasks', KEY = 'taskapp-key', SENT = 'taskapp-sent';
  const DAY = 864e5, SLOW = 3 * 60000;
  const pad = n => String(n).padStart(2, '0');
  const localToday = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  // 日付で変わる所を、今日に合わせて計算し直す（src/store.js の #toTask と同じ決まり）
  function settle(x, today) {
    const dueNow = !!x.due && !x.dueApprox && x.due <= today;
    const state = !x.due ? 'none' : x.due < today ? (x.dueApprox ? 'approx-past' : 'overdue') : x.due === today ? 'today' : 'later';
    const tags = x.tags || [x.tag]; // タグが1つだった頃の控えには tags がない
    return { ...x, tags, colors: x.colors || [x.color ?? null], tagText: tags.map(tag => tag.join(' › ')).join(' ; '), dueState: x.done ? 'none' : state, today: !x.done && !x.dismissed && (!!x.todayBy || dueNow) };
  }

  const sameIds = (a, b) => a.length === b.length && a.every(id => b.includes(id));
  const includes = (item, id) => (item.group ? item.group.tasks.includes(id) : item.task === id);

  // 頼みごと1つを、手元のタスクに反映する
  function applyLocal(x, item, tasks) {
    const c = item.change, next = { ...x };
    if (item.group) { // 入っている全部のタスクに、待っている形を出す
      const ids = item.group.tasks;
      next.groups = [{ ids, state: 'starting', startedAt: item.at }, ...(x.groups || []).filter(g => !sameIds(g.ids, ids))];
      return next;
    }
    if (item.consult) {
      next.consult = { state: 'starting', startedAt: item.at }; // 続きを開く時も、パソコンの返事までは待っている形にする
      return next;
    }
    if ('seen' in c) next.seen = true;
    if ('done' in c) Object.assign(next, { done: c.done, doneAt: c.done ? c.doneAt || item.at : null, seen: true });
    if ('dismissed' in c) Object.assign(next, { dismissed: c.dismissed, dismissedAt: c.dismissed ? item.at : null, seen: true });
    if ('today' in c) Object.assign(next, { todayBy: c.today ? 'owner' : null, seen: true });
    if ('due' in c) { next.due = c.due || null; if (!('dueApprox' in c)) next.dueApprox = false; }
    for (const k of ['title', 'note', 'dueApprox']) if (k in c) next[k] = c[k];
    const tags = c.tags || (c.tag && [c.tag, ...(x.tags || []).slice(1)]); // tag だけなのは、前の画面で送った分
    if (tags) {
      const colorOf = tag => {
        for (const y of tasks) {
          const i = (y.tags || [y.tag]).findIndex(z => z[1] === tag[1] && z[2] === tag[2]);
          if (i > -1) return (y.colors || [y.color])[i] ?? null;
        }
        return null;
      };
      const colors = tags.map(colorOf);
      Object.assign(next, { tag: tags[0], tags, color: colors[0], colors });
    }
    return next;
  }

  function merge(tasks, waiting, today) {
    let out = tasks;
    for (const item of waiting) out = out.map(x => (includes(item, x.id) ? applyLocal(x, item, tasks) : x));
    return out.map(x => settle(x, today));
  }

  // 追加の受付にも、送った頼みごとを先に反映する。waiting: パソコンがまだ受け取っていない印
  function mergeRequests(requests, waiting) {
    let out = requests;
    for (const { id: token, at, request: r } of waiting) {
      if (!r) continue;
      if (r.action === 'create') {
        out = [{ id: `w${token}`, text: r.body.text, state: 'searching', round: 1, launch: 'starting', stalled: false, message: '', createdAt: at, proposals: [], waiting: true }, ...out];
      } else if (r.action === 'cancel') out = out.filter(x => x.id !== r.id);
      else out = out.map(x => {
        if (x.id !== r.id) return x;
        if (r.action === 'accept' || r.action === 'merge') return { ...x, proposals: x.proposals.map(p => (p.key === r.body.key ? { ...p, adding: true } : p)) };
        if (r.action === 'drop') return { ...x, proposals: x.proposals.filter(p => p.key !== r.body.key) };
        return x.round === r.body.round ? { ...x, state: 'searching', stalled: false, message: '', proposals: [], waiting: true } : x;
      }).filter(x => x.state !== 'ready' || x.proposals.length);
    }
    return out;
  }

  // まだパソコンの返事を待っているもの。trying: 送れたか分からないもの（返事があれば、届いていた）
  const isWaiting = (item, reply) => (reply ? !!((item.consult || item.group) && reply.doing) : !item.trying);
  // 同じ組を、同じ内容でもう一度送る時は、前と同じ合い言葉を使う（前の分が届いていても、会話は1つだけ）
  const retryId = (sent, ids, replies, topic = '') => sent.find(i => i.trying && i.group && sameIds(i.group.tasks, ids) && (i.group.topic || '') === topic && !replies.some(a => a.id === i.id))?.id;
  // 相談役に渡らなかった「相談したいこと」。画面の欄に戻す。key は画面（public/app.js の topics）と同じ
  const topicOf = item => (item.group || item.consult)?.topic;
  const topicKey = item => (item.group ? [...item.group.tasks].sort((a, b) => a - b).join(',') : String(item.task));
  function unsentTopics(sent, replies) {
    return sent.filter(i => { const r = replies.find(a => a.id === i.id); return topicOf(i) && (r ? r.error : i.trying); })
      .map(i => ({ id: i.id, key: topicKey(i), topic: topicOf(i) }));
  }
  // 端末に残しておくもの。返事が済んだものは1日、待っているものとだめだったものは30日
  function isKept(item, reply, now) {
    const age = now - new Date(item.at);
    return age < (isWaiting(item, reply) || reply?.error ? 30 : 1) * DAY;
  }

  const encode = value => btoa(Array.from(new TextEncoder().encode(JSON.stringify(value)), b => String.fromCharCode(b)).join(''));

  if (typeof module === 'object') { module.exports = { settle, applyLocal, merge, mergeRequests, encode, localToday, isWaiting, isKept, retryId, unsentTopics }; return; }

  /* ========== ここから画面のある所だけ ========== */
  const W = root.WORDS, $ = s => document.querySelector(s);
  Object.assign(W, {
    consultHint: 'Orca に相談役の会話が開きます。パソコンが動いている時に使えます',
    consultStarting: '相談役を呼んでいます（1分ほど）',
    consultResuming: '相談役に頼んでいます',
    consultFailed: '相談を始められませんでした。パソコンの Orca を確認してください',
    topicLabel: '相談したいこと（書かなくても大丈夫です。非公開のGitHubを通って届きます）',
    reqNoLaunch: '調べ始められませんでした。パソコンの Orca を確認してください',
    addHint: 'Windowsキー＋H を押すと、声でも入れられます。書いた文は、非公開のGitHubを通ってパソコンに届きます',
    addHintTouch: 'キーボードのマイクを押すと、声でも入れられます。書いた文は、非公開のGitHubを通ってパソコンに届きます',
    stopped: 'つながりません。電波を確認してください',
    errNetwork: 'つながりません。電波を確認してください',
  });
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const owner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : root.TEST_OWNER || '';
  const base = root.TEST_API || `https://api.github.com/repos/${owner}/${REPO}`;
  let sent = read(SENT, []), snap = null;
  const saveSent = () => localStorage.setItem(SENT, JSON.stringify(sent));
  const shown = message => Object.assign(new Error(message), { shown: true });

  async function call(path, { token = read(KEY, ''), raw, ...options } = {}) {
    const res = await fetch(base + path, {
      cache: 'no-store', signal: AbortSignal.timeout(15000), ...options,
      headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
    });
    if (res.ok) return res.json();
    if (res.status === 401) throw Object.assign(shown('鍵が使えません。もう一度入れてください'), { key: true });
    if (res.status === 403 || res.status === 404) throw shown('この鍵では、タスクの置き場所を使えません');
    throw shown(`GitHub が受け付けませんでした（${res.status}）`);
  }

  // 置き場所が公開に変わっていたら、読むのも送るのも止める
  const checkPrivate = async options => { if ((await call('', options)).private !== true) throw shown('タスクの置き場所が公開になっているため、止めました'); };
  const load = async options => { await checkPrivate(options); snap = await call('/contents/app.json', { raw: true, ...options }); };
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => pad(b.toString(16))).join('');
  const send = async (body, title, token) => {
    await checkPrivate();
    const id = token || newId();
    const item = { v: 1, id, at: new Date().toISOString(), ...body };
    await call(`/issues/${snap.inbox}/comments`, { method: 'POST', body: JSON.stringify({ body: encode(item) }) });
    if (!sent.some(i => i.id === id && !i.trying)) sent = [...sent.filter(i => i.id !== id), { ...item, title }];
    if (topicOf(item)) { // 同じ相手に送り直せたので、渡らなかった前の分は忘れる
      const old = unsentTopics(sent, snap.applied).filter(u => u.key === topicKey(item) && u.id !== id).map(u => u.id);
      sent = sent.filter(i => !old.includes(i.id));
    }
    saveSent();
  };
  // 相談したいこと。受け取れない古いアプリには送らない（書いた内容が、だまって消えないように）
  function withTopic(topic) {
    if (!topic) return {};
    if (!snap.can?.includes('topic')) throw shown('パソコンのアプリが古いため、相談したいことはまだ送れません');
    return { topic };
  }
  // まとめて相談。送る前に合い言葉を残す。送った後に電波が切れても、次は同じ合い言葉で送り直す
  async function askGroup({ tasks: ids, fresh, topic }) {
    if (!snap.can?.includes('group')) throw shown('パソコンのアプリが古いため、まだ使えません');
    const id = retryId(sent, ids, snap.applied, topic || '') || newId(), group = { tasks: ids, fresh: fresh === true, ...withTopic(topic) };
    const first = snap.tasks.find(x => x.id === ids[0])?.title || '', title = `${first} ほか${ids.length - 1}件`;
    sent = [...sent.filter(i => i.id !== id), { v: 1, id, at: new Date().toISOString(), group, title, trying: true }];
    saveSent();
    await send({ group }, title, id);
  }
  const ask = (task, body) => send({ task, ...body }, snap.tasks.find(x => x.id === task)?.title || '');
  // 追加の受付への頼み。合い言葉は画面が決めるので、送り直しても受付は1つだけ
  async function request(action, id, body) {
    if (!snap.requests) throw shown('パソコンのアプリが古いため、まだ使えません');
    const old = snap.requests.find(x => x.id === id);
    const title = (old?.proposals.find(p => p.key === body.key)?.title || body.text || old?.text || '').slice(0, 30);
    const { token, ...rest } = body;
    await send({ request: { action, id, body: rest } }, title, token);
  }

  function state() {
    const now = Date.now(), done = new Map(snap.applied.map(a => [a.id, a]));
    const old = sent.length;
    sent = sent.filter(i => isKept(i, done.get(i.id), now));
    if (sent.length !== old) saveSent();
    const waiting = sent.filter(i => isWaiting(i, done.get(i.id)));
    const failed = sent.find(i => done.get(i.id)?.error && !i.read);
    const slow = waiting.filter(i => now - new Date(i.at) > SLOW).length;
    say(failed ? `「${failed.title}」: ${done.get(failed.id).error}${topicOf(failed) ? `。書いた文は、${failed.group ? '「選んで相談」で同じタスクを選ぶ' : 'そのタスクを開く'}と出ます` : ''}（押すと消えます）`
      : slow ? `パソコンが止まっているようです。${slow}件の変更は、次に動いた時に入ります` : '', failed);
    const today = localToday();
    return { today, tasks: merge(snap.tasks, waiting, today), requests: mergeRequests(snap.requests ?? [], waiting), unsent: unsentTopics(sent, snap.applied) };
  }

  function say(text, failed) {
    const el = $('#hostNotice');
    if (el.textContent !== text) el.textContent = text;
    el.onclick = failed ? () => { if (topicOf(failed)) failed.read = true; else sent = sent.filter(i => i !== failed); saveSent(); state(); } : null;
  }

  const answer = (status, body) => ({ ok: status < 300, status, json: async () => structuredClone(body) });
  root.TASK_HOST = {
    storage: localStorage,
    async fetch(url, options = {}) {
      try {
        if (url === '/api/state') { await load({ signal: options.signal }); return answer(200, state()); }
        const add = /^\/api\/requests(?:\/(\d+)\/(accept|merge|drop|revise|retry|cancel))?$/.exec(url);
        if (add) {
          await request(add[2] || 'create', add[1] && +add[1], JSON.parse(options.body));
          return answer(200, { requests: state().requests });
        }
        if (url === '/api/consults') {
          const body = JSON.parse(options.body);
          await askGroup(body);
          return answer(200, { result: 'started', tasks: state().tasks.filter(x => body.tasks.includes(x.id)) });
        }
        const [, id, talk] = /^\/api\/tasks\/(\d+)(\/consult)?$/.exec(url);
        const body = JSON.parse(options.body);
        await ask(+id, talk ? { consult: { fresh: body.fresh === true, ...withTopic(body.topic) } } : { change: body });
        const task = state().tasks.find(x => x.id === +id);
        return answer(200, talk ? { result: 'started', task } : { task });
      } catch (err) {
        if (err.key) { localStorage.removeItem(KEY); setTimeout(() => location.reload(), 1500); }
        throw err;
      }
    },
  };

  const add = src => new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src; el.onload = resolve; el.onerror = reject;
    document.head.append(el);
  });
  async function open() {
    $('#keyForm').hidden = true; $('#app').hidden = false;
    await add('parts.js'); await add('app.js');
  }

  $('#keyForm').addEventListener('submit', async e => {
    e.preventDefault();
    const token = $('#key').value.trim(), err = $('#keyError'), button = $('#keyForm button');
    if (!/^[\w-]{20,300}$/.test(token)) { err.textContent = '鍵の文字が正しくありません。もう一度コピーしてください'; return; }
    err.textContent = '確かめています'; button.disabled = true;
    try {
      await load({ token });
      localStorage.setItem(KEY, JSON.stringify(token));
      $('#key').value = '';
      await open();
    } catch (x) { err.textContent = x.shown ? x.message : W.errNetwork; }
    button.disabled = false;
  });
  const link = $('#keyLink');
  link.href = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent('iPhone tasks')}&target_name=${encodeURIComponent(owner)}&expires_in=365&contents=read&issues=write`;
  if (read(KEY, '')) open(); else $('#keyForm').hidden = false;
})(globalThis);
