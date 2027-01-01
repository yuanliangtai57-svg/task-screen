'use strict';

// 画面の部品のうち、表示に触らない決まりだけを置く（自動テストでも同じものを使う）
(function (root) {

  // 見出しの開け閉め。自分で開け閉めしたものはブラウザに覚えておく
  function createFold(storage, key = 'taskapp-fold') {
    let saved = {};
    try {
      const data = JSON.parse(storage().getItem(key));
      if (data && typeof data === 'object') {
        for (const [k, v] of Object.entries(data)) if (typeof v === 'boolean') saved[k] = v;
      }
    } catch {
      saved = {}; // 保存が使えない・壊れている時は、最初の状態で始める
    }
    let temp = {}; // 取り消しや保存の後に、その行を見せるために一時的に開いたもの。覚えない
    return {
      // keys: 今、中身がある見出し。最初は「ほかのタスク」（rest）と「それ以降」を閉じておく。
      // 「それ以降」は、ほかに何もない時は、空に見えないよう開く
      isOpen: (k, keys) => temp[k] ?? saved[k] ?? (k !== 'rest' && (k !== 'later' || keys.every((x) => x === 'later'))),
      set(k, open) {
        delete temp[k];
        saved[k] = open;
        try {
          storage().setItem(key, JSON.stringify(saved));
        } catch {
          // 覚えられないだけで、開け閉めはできる
        }
      },
      show(k) { temp[k] = true; },
      reset() { temp = {}; },
    };
  }

  // タグの段。0: 区分, 1: 大, 2: 中, 3: 小。1つのタスクに、タグ（段の並び）は何個でも付く
  const tagKey = (level, name) => JSON.stringify([level, name]);
  // 一覧に出す札。大・中・小の順に並べ、同じ札は1つにする。区分だけのタグは区分を出す
  function tagChips(tags) {
    const out = new Map();
    for (const level of [0, 1, 2, 3]) {
      for (const tag of tags) {
        if (tag[level] && (level || tag.length === 1) && !out.has(tagKey(level, tag[level]))) out.set(tagKey(level, tag[level]), { level, name: tag[level], path: tag.slice(0, level + 1), last: tag.length === level + 1 });
      }
    }
    return [...out.values()];
  }
  // 札で絞る。keys の全部に合うか（別々のタグで合ってもよい）
  const hasTags = (tags, keys) => keys.every((key) => { const [level, name] = JSON.parse(key); return tags.some((tag) => tag[level] === name); });
  // 選べる札と件数。今の結果の中にある札だけを、大・中・小ごとに多い順で返す。選んでいる札は0件でも残す
  function tagChoices(list, keys) {
    const counts = new Map(keys.map((key) => [key, 0]));
    for (const tags of list) {
      const own = new Set(tags.flatMap((tag) => tag.map((name, level) => tagKey(level, name))));
      for (const key of own) counts.set(key, (counts.get(key) || 0) + 1);
    }
    const all = [...counts].map(([key, n]) => { const [level, name] = JSON.parse(key); return { key, level, name, n }; });
    return [1, 2, 3].map((level) => all.filter((c) => c.level === level).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ja')));
  }

  const NEAR = 44; // 同じ位置とみなす広さ（押せる範囲と同じ）
  const HOLD = 1000; // 行が入れ替わってから、同じ位置を受け付けない長さ

  // 続けて押した時に、同じ位置へ上がってきた別の行まで変えないようにする。
  // press: 変え始めた位置を覚える, settle: 行が入れ替わった, release: 変えられなかった・取り消した
  function createTapGuard(now = () => performance.now()) {
    const spots = new Map();
    return {
      press(id, [x, y]) { spots.set(id, { x, y, until: Infinity }); },
      settle(id) { const s = spots.get(id); if (s) s.until = now() + HOLD; },
      release(id) { spots.delete(id); },
      blocks([x, y]) {
        let hit = false;
        for (const [id, s] of spots) {
          if (s.until < now()) spots.delete(id);
          else if (Math.hypot(s.x - x, s.y - y) <= NEAR) {
            hit = true;
            if (s.until !== Infinity) s.until = now() + HOLD; // 連打が続く間は受け付けない
          }
        }
        return hit;
      },
    };
  }

  const EVERY = 60000; // 見えている間は1分ごと
  const RETRY = 5000; // 止まっている時に、動き出したか確かめる間隔
  const SOON = 2000; // 操作の途中で見送った時

  // 自動の読み直し。get: 読む, apply: 画面に入れる, blocked: 今は入れられない, visible: 見えているか,
  // trouble: 読めなかった時はエラー、読めた時は null を渡す, every: 次に読むまでの長さ
  function createRefresher({ get, apply, blocked, visible, trouble, every = () => EVERY, later = setTimeout, cancel = clearTimeout }) {
    let loading = false, writing = 0, changes = 0, timer;
    const schedule = (ms) => { cancel(timer); timer = later(() => (visible() ? run() : schedule(EVERY)), ms); };

    async function run() {
      if (loading) return;
      if (writing || blocked()) return schedule(SOON);
      loading = true;
      const before = changes;
      let next = EVERY;
      try {
        const data = await get();
        trouble(null);
        // 読んでいる間に操作があった時は、古い内容で上書きしない
        if (writing || before !== changes || blocked()) next = SOON;
        else { apply(data); next = every(); }
      } catch (err) {
        trouble(err);
        next = RETRY;
      } finally {
        loading = false;
        schedule(next);
      }
    }

    // 画面からの保存は、必ずこれを通す
    async function write(fn) {
      writing += 1; changes += 1;
      try {
        return await fn();
      } finally {
        writing -= 1; changes += 1;
      }
    }
    return { run, write };
  }

  root.PARTS = { tagKey, tagChips, hasTags, tagChoices, createFold, createTapGuard, createRefresher, HOLD, EVERY, RETRY, SOON };
  if (typeof module === 'object') module.exports = root.PARTS;
})(globalThis);
