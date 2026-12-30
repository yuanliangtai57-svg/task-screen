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

  root.PARTS = { createFold, createTapGuard, createRefresher, HOLD, EVERY, RETRY, SOON };
  if (typeof module === 'object') module.exports = root.PARTS;
})(globalThis);
