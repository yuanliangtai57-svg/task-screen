window.WORDS = {
  // 画面の上
  appTitle: 'タスク',
  todayLine: '{m}月{d}日（{w}）',
  open: '未完了',
  done: '完了',
  newCount: '新着 {n}件',
  newItem: '新着',

  // 今日やる ※
  todayList: '今日やる',
  todayEmpty: 'ほかのタスクから選べます', // 今日やるが0件の時
  rest: 'ほかのタスク',
  toToday: '今日へ',
  toTodayLabel: '今日やるに入れる：{title}', // 読み上げ用
  pickToday: '今日やるに入れる',
  unpickToday: '今日やるから外す',
  todayFixed: '期限が今日か過ぎているため、外せません',
  toastToday: '今日やるに入れました',

  // 追加 ※
  add: '追加',
  addLabel: '追加したいこと',
  addPlaceholder: '思いついたまま書いてください',
  addHint: 'Windowsキー＋H を押すと、声でも入れられます', // パソコン
  addHintTouch: 'キーボードのマイクを押すと、声でも入れられます', // スマホ
  addSend: '送る',
  addSent: '送りました。案ができたらここに出ます',
  errAdd: '文章を入れてください',
  errAddLong: '文章は{max}文字までです（今は{n}文字）',
  reqSearching: '調べています',
  reqWaiting: 'パソコンが動いたら調べます', // スマホで、パソコンがまだ受け取っていない時
  reqStalled: '止まっているようです',
  reqUnknown: '調べ始めたか分かりません。待っても案が出ない時は、もう一度調べてください',
  reqNoLaunch: '調べ始められませんでした。Orca が起動しているか確認してください',
  reqFailed: '調べられませんでした',
  reqAsking: '教えてください',
  reqReady: 'こういうことですか？',
  reqSame: 'もうあるようです：{title}',
  reqSameAsk: 'これと内容が一緒のようです。まとめますか？：{title}', // まとめられる時
  reqMerge: 'まとめる',
  reqMergeLabel: 'まとめる：{title} に足す', // 読み上げ用
  reqMergeHint: '「まとめる」を押すと、今あるタスクの説明に、この内容を足します',
  reqSeparate: '別々に入れる',
  reqSeparateLabel: '別々に入れる：{title}', // 読み上げ用
  reqAccept: '入れる',
  reqAcceptLabel: '入れる：{title}', // 読み上げ用
  reqAdding: 'パソコンが動いたら入ります', // スマホだけ
  reqDrop: 'やめる',
  reqDropLabel: 'やめる：{title}', // 読み上げ用
  reqRevise: '違う所を伝える',
  reqReviseLabel: '違う所',
  reqAnswer: '答える',
  reqAnswerLabel: '答え',
  reqRetry: 'もう一度調べる',
  reqSend: '送って、もう一度調べる',
  toastAdded: 'タスクに入れました',
  toastMerged: '今あるタスクにまとめました',
  toastExisting: '同じタスクが、もう入っています',
  toastDropped: 'やめました',

  // 期限の見出し
  today: '今日',
  week: '7日以内',
  approxPast: '目安を過ぎた', // 目安の日を過ぎたもの
  later: 'それ以降',
  noDue: '期限なし',

  // 完了側の見出し ※
  doneToday: '今日',
  doneWeek: '7日以内',
  doneBefore: 'それより前',

  // 日付 ※
  dateToday: '今日',
  dateTomorrow: '明日',
  dateAgo: '{date}（{n}日前）',
  dateWeekday: '{date}（{w}）',
  dateDone: '{date} 完了',
  dateApprox: '{date}ごろ',
  dateApproxFull: '{date}ごろ（目安）',
  dateApproxPast: '{date}ごろ（目安を過ぎた）',
  dateOverdue: '{date}・期限切れ',
  dateIsToday: '{date}・今日',
  weekdays: '日月火水木金土',

  // タグ
  tags: 'タグ',
  allTags: 'すべて',
  tagsEmpty: 'タグはまだありません', // ※
  filter: '絞り込み',
  clearFilter: '解除',
  expand: '{title} の中を開く',
  collapse: '{title} の中を閉じる',
  showResult: '{n}件を表示', // ※

  // 完了の切り替え
  check: '完了',
  checkLabel: '完了：{title}', // 読み上げ用
  toastDone: '完了にしました',
  toastOpen: '未完了に戻しました',
  undo: '取り消し',

  // 詳細
  detail: '詳細',
  close: '閉じる',
  fieldTitle: 'タスク名',
  note: '説明',
  noNote: '説明はありません', // ※
  edit: '編集',
  toOpen: '未完了に戻す',
  approx: '目安', // 期限が、おおよその時期の時
  approxHint: '日付を直すと外れます', // ※
  fieldDue: '期限',
  clearDue: '期限なし',
  levels: ['区分', '大（会社）', '中（案件）', '小（作業）'],
  levelShort: ['区分', '大', '中', '小'], // 詳細の、段の名前
  addTag: 'タグを足す',
  removeTag: 'このタグを外す',
  tagNumber: 'タグ{n}',
  pickTags: 'タグを選んで絞る', // 大・中・小の札
  pickTagsHint: 'いくつか選ぶと、全部に合うものだけ出ます',
  treeTitle: '階層から選ぶ',
  filterBy: '「{name}」で絞り込む', // 読み上げ用
  unfilter: '「{name}」を外す', // 読み上げ用
  none: 'なし',
  newName: '新しい名前を入力…', // ※
  newNameLabel: '{title}の新しい名前',
  source: '出典',
  added: '追加日',
  dateFull: '{y}年{m}月{d}日',
  save: '保存',
  cancel: 'キャンセル',
  toastSaved: '保存しました', // ※
  errTitle: 'タスク名を入力してください', // ※
  errNote: '説明は{max}文字までです（今は{n}文字）', // ※
  errName: '名前を入力してください', // ※
  errDate: '日付を最後まで入力してください', // ※
  unsaved: '保存していない変更があります', // ※
  keepEditing: '編集を続ける', // ※
  discard: '変更を破棄', // ※

  // 相談 ※
  consult: '相談する',
  consultHint: '相談役と進め方を決めます',
  topicLabel: '相談したいこと（書かなくても大丈夫です）',
  topicPlaceholder: '例：何から始めるか迷っている',
  topicKept: '書いた内容は、まだ渡していません。相談役の会話に入れてください',
  consultResume: '相談の続きを開く',
  consultNew: '新しく相談する',
  consultStarting: '相談役を呼んでいます',
  consultResuming: '会話を開いています',
  consultOpened: '相談役の会話を開きました',
  consultFailed: '相談を始められませんでした。Orca が起動しているか確認してください',
  consultOpenFailed: '会話を開けませんでした。Orca が起動しているか確認してください',
  consultLost: '前の会話は、もう開けません',
  // まとめて相談 ※
  pickStart: '選んで相談',
  pickCount: '{n}件を選択中（{max}件まで）',
  pickHint: '相談するタスクを2〜{max}件選んでください',
  pickFull: '{max}件までです。ほかを外してから選んでください',
  pickHidden: '今の一覧に出ていない分',
  pickDropped: '完了などで相談できなくなった{n}件を、選択から外しました',
  pickRemove: '外す：{title}', // 読み上げ用
  pickCancel: 'やめる',
  pickSend: '{n}件を相談する',
  groupWith: 'まとめて相談した{n}件：{titles}',
  consultUnknown: '会話が始まったか分かりません。Orca に相談役の会話がなければ、新しく相談してください',

  // タスクではない ※
  dismiss: 'タスクではない',
  dismissHint: '記録は残ります',
  toastDismissed: '一覧から外しました',
  dismissedLink: 'タスクではないもの {n}件',
  dismissedTitle: 'タスクではないもの',
  back: '戻る',
  restore: '一覧に戻す',
  restoreLabel: '一覧に戻す：{title}', // 読み上げ用
  toastRestored: '一覧に戻しました',

  // 明るさの切り替え ※
  toLight: '明るい画面にする',
  toDark: 'ダークモードにする',

  // うまくいかなかった時 ※
  errCompany: '会社を選んでください',
  stopped: 'アプリが止まっています。動き出すと自動で戻ります',
  errNetwork: 'つながりません。アプリが起動しているか確認してください',

  // 編集中に、同じ項目がほかで変わった時 ※
  conflict: 'ほかの場所で変更されています',
  conflictNow: '最新の{name}：{value}',
  showLatest: '最新の内容を見る',
  saveMine: '自分の内容で保存',

  // Orca の右の欄 ※
  openBig: '大きく開く',
  starting: 'アプリを起動しています',
  startFailed: 'アプリを起動できませんでした',
  portTaken: '同じ番号を別のアプリが使っています',
  folderMissing: 'アプリのフォルダが見つかりません',
  openedBrowser: 'ブラウザで開きました',
  openFailed: '開けませんでした',
  appsTitle: 'アプリ一覧',
  appRunning: '動作中',
  appStopped: '停止中',
  appStarting: '起動しています',
  appOther: '別のアプリが使用中',
  appSilent: '応答なし',
  appsFailed: '一覧を読み込めませんでした',

  // 0件
  emptyDismissed: 'タスクではないものはありません',
  emptyOpen: '未完了のタスクはありません',
  emptyDone: '完了したタスクはまだありません',
  emptyFilter: '該当するタスクはありません',
};
