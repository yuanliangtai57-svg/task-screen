'use strict';

// 明るさの切り替え。最初はダーク。選んだほうをこのブラウザに覚えておく
(function () {
  const KEY = 'taskapp-theme';

  const box = () => window.TASK_HOST?.storage ?? localStorage; // Orca のパネルでは、代わりの保存先を使う

  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="color-scheme"]').content = theme;
  }

  function saved() {
    try {
      return box().getItem(KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark'; // 保存が使えない設定でも、画面は出す
    }
  }

  window.THEME = {
    get: () => document.documentElement.dataset.theme,
    set(theme) {
      apply(theme);
      try {
        box().setItem(KEY, theme);
      } catch {
        // 覚えられないだけで、切り替えはできる
      }
    },
  };
  apply(saved());
})();
