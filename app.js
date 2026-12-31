/* ============================================================
   转码器 · Windows XP 风格 — UI 逻辑
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const desktop = $('#desktop');
  const appWindow = $('#appWindow');
  const titlebar = $('#titlebar');
  const input = $('#inputText');
  const output = $('#outputText');
  const statusMsg = $('#statusMsg');
  const copyBtn = $('#copyBtn');
  const sendBackBtn = $('#sendBackBtn');
  const clearBtn = $('#clearBtn');
  const exampleBtn = $('#exampleBtn');
  const modeSelect = $('#modeSelect');
  const minBtn = $('#minBtn');
  const maxBtn = $('#maxBtn');
  const closeBtn = $('#closeBtn');
  const maxGlyphUse = $('#maxGlyphUse');
  const taskBtn = $('#taskBtn');
  const taskQQBtn = $('#taskQQBtn');
  const shortcutApp = $('#shortcutApp');
  const shortcutQQ = $('#shortcutQQ');
  const shortcutComputer = $('#shortcutComputer');
  const startBtn = $('#startBtn');
  const startMenu = $('#startMenu');
  const ieBtn = $('#ieBtn');
  const showDesktopBtn = $('#showDesktopBtn');
  const qqWindow = $('#qqWindow');
  const qqTitlebar = $('#qqTitlebar');
  const qqMinBtn = $('#qqMinBtn');
  const qqMaxBtn = $('#qqMaxBtn');
  const qqCloseBtn = $('#qqCloseBtn');
  const qqMaxGlyphUse = $('#qqMaxGlyphUse');
  const qqLog = $('#qqLog');
  const qqInput = $('#qqInput');
  const qqSendBtn = $('#qqSendBtn');
  const qqNudgeBtn = $('#qqNudgeBtn');
  const qqShowCard = $('#qqShowCard');
  const typingDoneBtn = $('#typingDoneBtn');
  const qqKeyboardDoneBtn = $('#qqKeyboardDoneBtn');
  const trayNet = $('#trayNet');
  const trayVol = $('#trayVol');
  const clockBtn = $('#clock');
  const balloon = $('#balloon');
  const balloonText = $('#balloonText');
  const balloonClose = $('#balloonClose');
  const overlay = $('#overlay');
  const dialog = $('#dialog');
  const dialogTitle = $('#dialogTitle');
  const dialogIcon = $('#dialogIcon');
  const dialogIconUse = $('#dialogIconUse');
  const dialogBody = $('#dialogBody');
  const dialogActions = $('#dialogActions');
  const dialogClose = $('#dialogClose');
  const powerScreen = $('#powerScreen');

  /* ------------------------------------------------------------
     State
     ------------------------------------------------------------ */

  const state = {
    mode: 'auto',
    exampleIndex: 0,
    result: null,
    windowState: 'open', // 转码器：open | closed（最小化 = 切到 view 的其它窗口/桌面）
    qqOpen: true,        // QQ 2008：open | closed
    view: 'transcoder',  // 当前焦点视图：transcoder | qq | desktop
    maximized: false,
    qqMaximized: false,
    composing: false,
    qqComposing: false,
    typing: null,        // null | 'transcoder' | 'qq'（手机软键盘弹出时的紧凑打字模式）
    startOpen: false,
    statusTimer: 0,
    balloonTimer: 0,
    copyLabelTimer: 0,
    powerState: 'awake',
    powerTimers: [],
    qqMessages: []
  };

  let currentDialog = null;
  let dialogSeq = 0;

  // Remembers "this garble came from that normal text" during this session.
  // It lets 送回打字框 round-trip even for the rare ambiguous strings (e.g. café → caf茅)
  // that the stateless auto detector conservatively treats as normal text.
  const forwardHistory = new Map();

  const EXAMPLES = [
    { normal: '那个光头的名字，我这边显示的是“我在”', start: 'garble' },
    { normal: '你好，世界！', start: 'garble' },
    { normal: '我的电脑中毒了，快来帮我看看！', start: 'normal' },
    { normal: '还有雾溪吧那个帖，最早那个10楼，你去看看', start: 'garble' },
    { normal: 'Windows XP 经典配色，手机也能玩！', start: 'normal' },
    { normal: '我的心情：😀', start: 'garble' },
    { normal: '今天也要开心哦～', start: 'normal' }
  ];

  // Which example is shown on first load. (0 = reference-style line)
  const INITIAL_EXAMPLE = 0;

  // QQ 2008 聊天记录：名字与时间戳沿用参考图
  const QQ_PRESET = [
    { name: '阿凯', time: '14:36:23', normal: '那个光头的名字，我这边显示的是“我在”', own: false },
    { name: '阿凯', time: '14:36:25', normal: '还有雾溪吧那个帖，最早那个10楼，你去看看', own: false }
  ];

  /* ------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------ */

  function isFinePointer() {
    return !window.matchMedia || window.matchMedia('(pointer: fine)').matches;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function stripVariationSelectors(text) {
    return String(text).replace(/[\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]/gu, '');
  }

  function countChars(text) {
    return Array.from(stripVariationSelectors(text || '')).length;
  }

  function focusQuietly(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (e) { /* ignore */ } }
  }

  function restartAnimation(el) {
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  }

  /* ------------------------------------------------------------
     Conversion + UI refresh
     ------------------------------------------------------------ */

  function resetCopyFeedback() {
    clearTimeout(state.copyLabelTimer);
    state.copyLabelTimer = 0;
    copyBtn.classList.remove('is-success');
    const label = copyBtn.querySelector('.btn-label');
    if (label) label.textContent = '复制结果';
  }

  function showCopyFeedback() {
    clearTimeout(state.copyLabelTimer);
    copyBtn.classList.add('is-success');
    const label = copyBtn.querySelector('.btn-label');
    if (label) label.textContent = '已复制 ✓';
    state.copyLabelTimer = setTimeout(resetCopyFeedback, 1600);
  }

  function setStatus(text) {
    clearTimeout(state.statusTimer);
    state.statusTimer = 0;
    statusMsg.textContent = text;
    statusMsg.title = text;
  }

  function flashStatus(text, ms) {
    clearTimeout(state.statusTimer);
    const delay = typeof ms === 'number' ? ms : 1900;
    statusMsg.textContent = text;
    statusMsg.title = text;
    state.statusTimer = setTimeout(() => {
      state.statusTimer = 0;
      updateStatus(state.result);
    }, delay);
  }

  function updateStatus(res) {
    if (!res) {
      setStatus('就绪');
      return;
    }
    const count = countChars(res.output);
    const suffix = res.direction === 'empty' ? '' : ` · ${count} 字`;
    let text = '';

    switch (res.direction) {
      case 'empty':
        text = res.note ? String(res.note) : (input.value ? '等待输入' : '就绪');
        break;
      case 'none':
        text = '无需转码';
        break;
      case 'fix':
        text = '乱码 → 正常' + suffix;
        break;
      case 'garble':
        text = '正常 → 乱码' + suffix;
        break;
      case 'smart':
        text = '字表推测修复' + suffix;
        break;
      case 'lossy': {
        text = (state.mode === 'fix' ? '部分还原：含无效字节' : '部分还原：含丢失字节') + suffix;
        break;
      }
      default:
        text = (res.label || '已转换') + suffix;
    }
    setStatus(text);
    statusMsg.title = [res.label, res.note].filter(Boolean).join(' · ') || text;
  }

  function convert() {
    resetCopyFeedback();
    const text = input.value;
    let res;
    try {
      res = GBKXP.autoConvert(text, state.mode);
    } catch (err) {
      console.error('[转码器] 转换失败：', err);
      res = {
        output: text,
        direction: 'error',
        label: '转换出错',
        note: '转换时出了点小差错，请再试一次。'
      };
    }
    if (!res || typeof res !== 'object') {
      res = { output: text || '', direction: 'none', label: '无需转码', note: '' };
    }
    if (typeof res.output !== 'string') res.output = '';

    // 有损乱码的「3,755 字表智能推测」：仅在非强制变乱码、且 gbk.js 没能精确修复时尝试。
    // SmartFix 只处理带普通 U+FFFD / 不可映射字符的字符串；没有缺口会立刻返回 null。
    if (
      state.mode !== 'garble' &&
      (res.direction === 'lossy' || res.direction === 'garble') &&
      typeof SmartFix !== 'undefined' && SmartFix && typeof SmartFix.repair === 'function'
    ) {
      let smart = null;
      try { smart = SmartFix.repair(text); } catch (err) { smart = null; }
      if (
        smart && smart.text && smart.text !== text && smart.text !== res.output &&
        smart.avg >= 1.75 && /[\u3400-\u9fff]/.test(smart.text)
      ) {
        res = {
          output: smart.text,
          direction: 'smart',
          label: '乱码 → 正常（字表推测）',
          note: `按 3,755 常用字表推测补全了 ${smart.gaps} 处丢失字节，属于智能猜测，请结合上下文核对`
        };
      }
    }

    // Auto mode: if this exact string is a garble we produced earlier in this
    // session, prefer repairing it — even when the stateless detector is
    // (correctly) conservative about the ambiguous case.
    if (state.mode === 'auto' && res.direction === 'garble' && forwardHistory.has(text)) {
      const original = forwardHistory.get(text);
      if (original !== text) {
        res = { output: original, direction: 'fix', label: '乱码 → 正常', note: '' };
      }
    }

    if (res.direction === 'garble' && res.output !== text && res.output) {
      forwardHistory.set(res.output, text);
      if (forwardHistory.size > 80) {
        forwardHistory.delete(forwardHistory.keys().next().value);
      }
    }
    state.result = res;

    if (output.value !== res.output) {
      output.value = res.output;
      output.scrollTop = 0;
    }
    updateStatus(res);
    return res;
  }

  function setMode(mode, opts) {
    const options = opts || {};
    state.mode = mode;
    if (modeSelect && modeSelect.value !== mode) modeSelect.value = mode;
    if (!options.silent) {
      convert();
    }
  }

  /* ------------------------------------------------------------
     Input actions
     ------------------------------------------------------------ */

  function applyExample(index, opts) {
    const options = opts || {};
    ensureAppOpen();
    state.exampleIndex = ((index % EXAMPLES.length) + EXAMPLES.length) % EXAMPLES.length;
    const ex = EXAMPLES[state.exampleIndex];
    setMode('auto', { silent: true });
    input.value = ex.input;
    input.scrollTop = 0;
    const res = convert();
    output.scrollTop = 0;
    if (!options.initial) {
      flashStatus(`示例 ${state.exampleIndex + 1}/${EXAMPLES.length}`, 1500);
    }
    return res;
  }

  function nextExample() {
    applyExample(state.exampleIndex + 1);
  }

  function fillNormal(text) {
    ensureAppOpen();
    setMode('auto', { silent: true });
    input.value = text;
    input.scrollTop = 0;
    convert();
    output.scrollTop = 0;
    flashStatus('已填入打字框', 1500);
  }

  function clearInput() {
    input.value = '';
    convert();
    output.scrollTop = 0;
    focusQuietly(input);
    flashStatus('已清空', 1300);
  }

  function sendBack() {
    const text = output.value;
    if (!text) {
      showBalloon('结果还是空的，先输入点什么吧。');
      flashStatus('没有可送回的结果', 1600);
      return;
    }
    setMode('auto', { silent: true });
    input.value = text;
    input.scrollTop = 0;
    const res = convert();
    output.scrollTop = 0;

    if (res.direction === 'none') {
      flashStatus('无需转码', 1600);
    } else if (res.direction === 'lossy') {
      flashStatus('已送回打字框 · 部分还原', 2100);
    } else {
      flashStatus('已送回打字框', 1500);
    }

    if (isFinePointer()) {
      focusQuietly(input);
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (err) { /* ignore */ }
    }
  }

  async function copyOutput() {
    const text = output.value;
    if (!text) {
      showBalloon('还没有结果可复制，先在「打字」框里写点什么吧。');
      flashStatus('没有可复制的结果', 1600);
      return;
    }

    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (err) {
      ok = false;
    }

    if (!ok) {
      const previous = document.activeElement;
      try {
        focusQuietly(output);
        output.select();
        output.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      if (ok && previous && previous !== output && typeof previous.focus === 'function') {
        focusQuietly(previous);
      }
    }

    if (ok) {
      showCopyFeedback();
      flashStatus('已复制', 1500);
      showBalloon('已复制结果，去粘贴给朋友吧！', 3000);
    } else {
      try {
        focusQuietly(output);
        output.select();
        output.setSelectionRange(0, text.length);
      } catch (err) { /* ignore */ }
      flashStatus('自动复制失败，请长按选中的结果复制', 2800);
      showBalloon('已帮你全选结果，请长按或按 Ctrl+C 复制。', 4200);
    }
  }

  /* ------------------------------------------------------------
     Balloon
     ------------------------------------------------------------ */

  function hideBalloon() {
    clearTimeout(state.balloonTimer);
    state.balloonTimer = 0;
    balloon.hidden = true;
  }

  function showBalloon(text, ms) {
    clearTimeout(state.balloonTimer);
    balloonText.textContent = text;
    balloon.hidden = false;
    restartAnimation(balloon);
    state.balloonTimer = setTimeout(hideBalloon, typeof ms === 'number' ? ms : 3600);
  }

  /* ------------------------------------------------------------
     Window controls
     ------------------------------------------------------------ */

  // Reflect multi-window state on the desktop (independent of CSS breakpoints:
  // >1059px = real XP multi-window desktop, <=1059px = single-window tablet/phone mode).
  function syncDesktop() {
    if (state.view === 'transcoder' && state.windowState !== 'open') {
      state.view = state.qqOpen ? 'qq' : 'desktop';
    } else if (state.view === 'qq' && !state.qqOpen) {
      state.view = state.windowState === 'open' ? 'transcoder' : 'desktop';
    }

    desktop.classList.toggle('view-transcoder', state.view === 'transcoder');
    desktop.classList.toggle('view-qq', state.view === 'qq');
    desktop.classList.toggle('view-desktop', state.view === 'desktop');
    desktop.classList.toggle('transcoder-closed', state.windowState !== 'open');
    desktop.classList.toggle('qq-closed', !state.qqOpen);

    taskBtn.hidden = state.windowState !== 'open';
    taskQQBtn.hidden = !state.qqOpen;
    taskBtn.classList.toggle('is-active', state.view === 'transcoder');
    taskQQBtn.classList.toggle('is-active', state.view === 'qq');

    if (state.windowState === 'open') appWindow.removeAttribute('aria-hidden');
    else appWindow.setAttribute('aria-hidden', 'true');
    if (state.qqOpen) qqWindow.removeAttribute('aria-hidden');
    else qqWindow.setAttribute('aria-hidden', 'true');
  }

  function focusActiveWindow() {
    if (state.view === 'transcoder') {
      focusQuietly(appWindow);
    } else if (state.view === 'qq') {
      focusQuietly(qqWindow);
    } else if (shortcutApp && shortcutApp.offsetParent !== null) {
      focusQuietly(shortcutApp);
    } else if (taskQQBtn && !taskQQBtn.hidden) {
      focusQuietly(taskQQBtn);
    } else if (taskBtn && !taskBtn.hidden) {
      focusQuietly(taskBtn);
    }
  }

  function setView(view) {
    if (view === 'transcoder' && state.windowState !== 'open') return false;
    if (view === 'qq' && !state.qqOpen) return false;
    if (view !== 'qq' && state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    state.view = view;
    syncDesktop();
    return true;
  }

  function applyQQMaxState() {
    qqWindow.classList.toggle('maximized', state.qqMaximized);
    qqMaxBtn.classList.toggle('is-max', state.qqMaximized);
    qqMaxGlyphUse.setAttribute('href', state.qqMaximized ? '#icon-restore' : '#icon-max');
    const label = state.qqMaximized ? '还原' : '最大化';
    qqMaxBtn.title = label;
    qqMaxBtn.setAttribute('aria-label', label + ' QQ 2008');
  }

  function toggleQQMax() {
    state.qqMaximized = !state.qqMaximized;
    applyQQMaxState();
  }

  function openApp(opts) {
    const options = opts || {};
    if (state.typing) finishTyping();
    closeStartMenu();
    hideBalloon();
    const wasOpen = state.windowState === 'open';
    state.windowState = 'open';
    if (state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    state.view = 'transcoder';
    syncDesktop();
    if (!wasOpen) restartAnimation(appWindow);

    if (options.focusInput) {
      focusQuietly(input);
      if (isFinePointer()) {
        try { input.setSelectionRange(input.value.length, input.value.length); } catch (err) { /* ignore */ }
      }
    } else {
      focusQuietly(appWindow);
    }
  }

  function minimizeApp() {
    if (state.windowState !== 'open') return;
    closeStartMenu();
    hideBalloon();
    // 转码器收到任务栏：如果 QQ 2008 还开着，就切到 QQ；否则显示桌面
    state.view = state.qqOpen ? 'qq' : 'desktop';
    if (state.view !== 'qq' && state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    syncDesktop();
    focusActiveWindow();
    showBalloon(
      state.view === 'qq'
        ? '转码器已最小化。点任务栏上的「转码器」就能回来。'
        : '转码器已最小化。点任务栏上的「转码器」或桌面图标就能回来。',
      3800
    );
  }

  function doCloseApp() {
    hideBalloon();
    state.windowState = 'closed';
    if (state.view === 'transcoder') state.view = state.qqOpen ? 'qq' : 'desktop';
    syncDesktop();
    focusActiveWindow();
    showBalloon(
      state.view === 'qq'
        ? '转码器已关闭。点「开始」菜单里的「转码器」可以重新打开。'
        : '转码器已关闭。点桌面上的「转码器」图标，或从「开始」菜单重新打开。',
      4600
    );
  }

  function askCloseApp() {
    openDialog({
      title: '关闭转码器',
      icon: 'help',
      html: `
        <div class="dlg-row">
          <svg class="dlg-big-icon" aria-hidden="true"><use href="#icon-help"></use></svg>
          <div class="dlg-grow">
            <p style="margin:0"><b>确定要关闭「转码器」吗？</b></p>
            <p class="dlg-muted" style="margin:5px 0 0">关闭后，乱码不会丢。从「开始」菜单里的「转码器」可以重新打开；显示桌面后也能点图标恢复。</p>
          </div>
        </div>`,
      buttons: [
        { label: '取消' },
        { label: '关闭', primary: true, action: doCloseApp }
      ],
      initialFocus: 0
    });
  }

  function maximizeApp() {
    state.maximized = !state.maximized;
    appWindow.classList.toggle('maximized', state.maximized);
    maxBtn.classList.toggle('is-max', state.maximized);
    maxGlyphUse.setAttribute('href', state.maximized ? '#icon-restore' : '#icon-max');
    const label = state.maximized ? '还原' : '最大化';
    maxBtn.title = label;
    maxBtn.setAttribute('aria-label', label);
  }

  function openQQ(opts) {
    const options = opts || {};
    if (state.typing) finishTyping();
    closeStartMenu();
    hideBalloon();
    const wasOpen = state.qqOpen;
    state.qqOpen = true;
    state.view = 'qq';
    syncDesktop();
    if (!wasOpen) restartAnimation(qqWindow);
    if (options.nudge) nudgeQQ();
    qqLog.scrollTop = qqLog.scrollHeight;
    focusQuietly(qqWindow);
  }

  function minimizeQQ() {
    if (!state.qqOpen || state.view !== 'qq') return;
    closeStartMenu();
    hideBalloon();
    if (state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    state.view = state.windowState === 'open' ? 'transcoder' : 'desktop';
    syncDesktop();
    focusActiveWindow();
    showBalloon('QQ 2008 已最小化。点任务栏上的「QQ 2008」就能回来。', 3400);
  }

  function closeQQ() {
    if (!state.qqOpen) return;
    closeStartMenu();
    hideBalloon();
    const wasActive = state.view === 'qq';
    state.qqOpen = false;
    if (state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    if (wasActive) state.view = state.windowState === 'open' ? 'transcoder' : 'desktop';
    syncDesktop();
    focusActiveWindow();
    showBalloon(
      state.view === 'transcoder'
        ? 'QQ 2008 已关闭。点任务栏上的「转码器」继续，或从「开始」菜单重新打开 QQ。'
        : 'QQ 2008 已关闭。点桌面上的「QQ 2008」图标，或从「开始」菜单重新打开。',
      3800
    );
  }

  function showDesktop() {
    closeStartMenu();
    hideBalloon();
    if (state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    state.view = 'desktop';
    syncDesktop();
    focusActiveWindow();
    showBalloon('已显示桌面。点任务栏上的程序名，就能切换回来。', 2800);
  }

  /* ------------------------------------------------------------
     Start menu
     ------------------------------------------------------------ */

  function openStartMenu() {
    if (state.startOpen) return;
    hideBalloon();
    state.startOpen = true;
    startMenu.setAttribute('aria-hidden', 'false');
    startBtn.classList.add('is-open');
    startBtn.setAttribute('aria-expanded', 'true');
    const first = startMenu.querySelector('.sm-item');
    if (first) focusQuietly(first);
  }

  function closeStartMenu(opts) {
    const options = opts || {};
    if (!state.startOpen) return;
    state.startOpen = false;
    startMenu.setAttribute('aria-hidden', 'true');
    startBtn.classList.remove('is-open');
    startBtn.setAttribute('aria-expanded', 'false');
    if (options.returnFocus) focusQuietly(startBtn);
  }

  function toggleStartMenu() {
    if (state.startOpen) closeStartMenu({ returnFocus: true });
    else openStartMenu();
  }

  function handleStartAction(action) {
    switch (action) {
      case 'open-app':
        openApp({ focusInput: isFinePointer() });
        break;
      case 'open-qq':
        openQQ();
        break;
      case 'help':
      case 'support':
        openHelp();
        break;
      case 'example':
        nextExample();
        break;
      case 'about':
        openAbout();
        break;
      case 'documents':
        ensureAppOpen();
        openDocuments();
        break;
      case 'control':
        openControlPanel();
        break;
      case 'run':
        ensureAppOpen();
        openRunDialog();
        break;
      case 'logoff':
        startLogoffSequence();
        break;
      case 'shutdown':
        openShutdownDialog();
        break;
      default:
        break;
    }
  }

  function ensureAppOpen() {
    if (state.windowState !== 'open') openApp();
    else if (state.view !== 'transcoder') setView('transcoder');
  }

  /* ------------------------------------------------------------
     Dialog framework
     ------------------------------------------------------------ */

  function closeDialog() {
    if (!currentDialog) return;
    const d = currentDialog;
    currentDialog = null;
    overlay.hidden = true;
    if (typeof d.opts.onClose === 'function') {
      try { d.opts.onClose(); } catch (err) { console.error(err); }
    }
    const active = document.activeElement;
    const focusInside = !active || active === document.body || dialog.contains(active);
    if (d.opts.restoreFocus !== false && focusInside && d.previousFocus && typeof d.previousFocus.focus === 'function' && document.contains(d.previousFocus)) {
      focusQuietly(d.previousFocus);
    }
    dialogBody.innerHTML = '';
    dialogActions.innerHTML = '';
  }

  function openDialog(opts) {
    const token = ++dialogSeq;
    currentDialog = { token, opts, previousFocus: document.activeElement };

    dialogTitle.textContent = opts.title || '提示';
    if (opts.icon) {
      dialogIconUse.setAttribute('href', '#icon-' + opts.icon);
      dialogIcon.style.display = '';
    } else {
      dialogIcon.style.display = 'none';
    }
    dialogBody.innerHTML = opts.html || '';
    dialogBody.scrollTop = 0;
    dialogActions.innerHTML = '';

    const buttons = opts.buttons && opts.buttons.length
      ? opts.buttons
      : [{ label: '确定', primary: true }];

    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'xp-btn' + (b.primary ? ' primary' : '');
      btn.textContent = b.label;
      if (b.id) btn.id = b.id;
      btn.addEventListener('click', () => {
        let result;
        if (typeof b.action === 'function') {
          try {
            result = b.action();
          } catch (err) {
            console.error('[转码器] 对话框操作失败：', err);
          }
        }
        if (result === false) return;
        if (currentDialog && currentDialog.token === token && b.close !== false) {
          closeDialog();
        }
      });
      dialogActions.appendChild(btn);
    });

    dialog.className = 'xp-dialog' + (opts.className ? ' ' + opts.className : '');
    overlay.hidden = false;

    requestAnimationFrame(() => {
      if (!currentDialog || currentDialog.token !== token) return;
      let target = null;
      if (typeof opts.initialFocus === 'number') {
        target = dialogActions.children[opts.initialFocus] || null;
      } else if (typeof opts.initialFocus === 'string') {
        target = dialog.querySelector(opts.initialFocus);
      } else {
        target = dialogActions.querySelector('.xp-btn.primary') || dialogActions.querySelector('.xp-btn');
      }
      if (target) focusQuietly(target);
      else focusQuietly(dialog);
    });
  }

  function openHelp() {
    openDialog({
      title: '使用说明',
      icon: 'help',
      className: 'wide',
      html: `
        <div class="help-dialog">
          <p class="help-lead">把文字打进「打字」框，下面会实时变出结果。默认的「自动识别」会自己判断方向：</p>
          <div class="help-box">
            <p><b>自动识别：</b>正常中文 → 乱码；乱码 → 正常中文。</p>
            <p><b>变成乱码：</b>把内容当成正常文字，先按 UTF-8 编码，再按 GBK 读出来。</p>
            <p><b>修复乱码：</b>把内容当成乱码，先按 GBK 写回字节，再按 UTF-8 解码。</p>
          </div>
          <div class="help-example">
            <span>正常中文：</span><code>你好，世界！</code><br>
            <span>变成乱码：</span><code>浣犲ソ锛屼笘鐣岋紒</code>
          </div>
          <h4>怎么玩</h4>
          <ul>
            <li>「复制结果」后发给朋友，看谁先修出来。</li>
            <li>「送回打字框」会把结果放回输入框并自动反向再转一次，可以验证能不能原样还原。</li>
            <li>「换个例子」会轮换几段文字；左下角「开始」菜单和任务栏里的 <b>QQ 2008</b> 还有彩蛋：发条消息会变成乱码，点一下就能丢进转码器修好。</li>
            <li>英文、数字、换行和 emoji 都会保留，支持多行文本。</li>
          </ul>
          <h4>小秘密</h4>
          <ul>
            <li>码表内置 GB2312 一级常用字 3755 个，另含 GBK 扩展，共 23,940 个码位；全部在本地离线运行，文字不会上传。</li>
            <li>复制出去的结果里，个别看不见的字符用来记住丢失的半个字节，所以再粘回本工具还能原样还原；发给别人看完全一样。</li>
            <li>别的软件生成的乱码如果已经丢了字节（显示成方框或问号），会按 3,755 常用字表智能推测补全，状态栏显示「字表推测修复」。猜错时请以原文上下文为准。</li>
            <li>极少数词（比如 café）变成乱码后看起来仍像正常文字，自动模式可能不修；在「模式」里选「修复乱码」或点「送回打字框」就行。</li>
          </ul>
        </div>`,
      buttons: [{ label: '知道了', primary: true }]
    });
  }

  function openAbout() {
    openDialog({
      title: '关于转码器',
      icon: 'info',
      html: `
        <div class="about-head">
          <svg class="about-icon" aria-hidden="true"><use href="#icon-app"></use></svg>
          <div>
            <h3>转码器</h3>
            <p>版本 1.0 · Windows XP 怀旧版</p>
          </div>
        </div>
        <p style="margin:0 0 6px">一个跑在浏览器里的 UTF-8 ↔ GBK 乱码转码器 + Windows XP 桌面模拟器：转码器、QQ 2008 和 QQ 秀都在这张旧桌面上。</p>
        <table class="about-table">
          <tr><td>核心玩法</td><td>正常中文 ⇄ 乱码，自动识别方向</td></tr>
          <tr><td>码表</td><td>GB2312 一级常用字 3755 个 + GBK 扩展，共 23,940 个码位</td></tr>
          <tr><td>智能修复</td><td>外部有损乱码按 3,755 字表 + 字频 / 词表束搜索推测补全</td></tr>
          <tr><td>运行方式</td><td>纯前端、零依赖、可离线；手机和电脑都能用</td></tr>
          <tr><td>隐私</td><td>文字只在你的设备上转换，不会上传</td></tr>
        </table>
        <p class="about-small">彩蛋：QQ 2008 聊天窗与 QQ 秀、窗口按钮和切换、开始菜单、显示桌面和「关机」都能点。PUA 私用区字符偶尔显示成方框是正常现象——那是乱码本身的一部分。</p>`,
      buttons: [{ label: '确定', primary: true }]
    });
  }

  function openDocuments() {
    openDialog({
      title: '我的文档',
      icon: 'folder',
      html: `
        <div class="dlg-row">
          <svg class="dlg-big-icon" aria-hidden="true"><use href="#icon-folder"></use></svg>
          <div class="dlg-grow">
            <p style="margin:0">这里只存了一句话：</p>
            <div class="dlg-quote">你好，世界！</div>
            <p class="dlg-muted" style="margin:6px 0 0">把它填进打字框，看看它变成乱码是什么样子。</p>
          </div>
        </div>`,
      buttons: [
        { label: '取消' },
        { label: '填入打字框', primary: true, action: () => fillNormal('你好，世界！') }
      ]
    });
  }

  function openControlPanel() {
    openDialog({
      title: '显示 属性',
      icon: 'computer',
      html: `
        <div class="cp-tabs" aria-hidden="true">
          <span class="cp-tab is-active">主题</span><span class="cp-tab">桌面</span><span class="cp-tab">屏幕保护程序</span><span class="cp-tab">外观</span><span class="cp-tab">设置</span>
        </div>
        <div class="cp-preview">
          <div class="cp-monitor"><div class="cp-screen">Bliss</div></div>
          <div class="dlg-grow">
            <p style="margin:0 0 4px"><b>Windows XP</b></p>
            <p class="dlg-muted" style="margin:0">主题：Luna（蓝色）<br>壁纸：Bliss · 自动适应屏幕<br>分辨率：跟着你的手机 / 电脑走</p>
          </div>
        </div>
        <p class="dlg-muted" style="margin:0">这里不需要改，XP 的味道刚刚好。</p>`,
      buttons: [{ label: '确定', primary: true }]
    });
  }

  function openComputer() {
    openDialog({
      title: '我的电脑',
      icon: 'computer',
      html: `
        <div class="dlg-row">
          <svg class="dlg-big-icon" aria-hidden="true"><use href="#icon-computer"></use></svg>
          <div class="dlg-grow">
            <p style="margin:0"><b>我的电脑</b>里只装了一个东西：</p>
            <div class="dlg-quote">转码器.exe <span class="dlg-muted" style="font-weight:400;font-size:12px">（正在运行）</span></div>
            <p class="dlg-muted" style="margin:6px 0 0">本地磁盘 (C:) 里没有秘密，只有 3755 个常用字和一大本 GBK 码表。</p>
          </div>
        </div>`,
      buttons: [
        { label: '取消' },
        { label: '打开转码器', primary: true, action: () => openApp({ focusInput: isFinePointer() }) }
      ]
    });
  }

  function openRunDialog() {
    openDialog({
      title: '运行',
      icon: 'app',
      html: `
        <div class="dlg-row">
          <svg class="dlg-big-icon" aria-hidden="true"><use href="#icon-app"></use></svg>
          <div class="dlg-grow">
            <p style="margin:0 0 7px">Windows 将根据你所输入的名称，为你打开相应的程序、文件夹、文档或 Internet 资源。</p>
            <label for="runInput" class="run-label">打开：</label>
            <input id="runInput" class="run-input" type="text" value="转码器.exe" spellcheck="false" autocomplete="off" autocapitalize="off">
          </div>
        </div>`,
      buttons: [
        { label: '取消' },
        {
          label: '确定',
          primary: true,
          action: () => {
            const field = $('#runInput');
            const raw = field ? field.value.trim() : '';
            const value = raw.toLowerCase();
            ensureAppOpen();
            if (!raw) {
              showBalloon('先输入点什么吧，比如「转码器.exe」。', 2600);
              return;
            }
            if (value.includes('iexplore') || value.includes('internet explorer')) {
              showBalloon('Internet Explorer：拨号连接已断开。不过转码器离线也能用！', 3600);
            } else if (value.includes('转码') || value.includes('gbk') || value.includes('transcoder') || value.includes('explorer')) {
              nextExample();
              showBalloon('已运行 转码器.exe —— 顺便换了个例子。', 3000);
            } else {
              showBalloon('Windows 找不到“' + raw + '”。试试输入「转码器.exe」吧。', 3800);
            }
          }
        }
      ],
      initialFocus: '#runInput'
    });
  }

  function openIeDialog() {
    openDialog({
      title: 'Internet Explorer',
      icon: 'info',
      html: `
        <div class="dlg-row">
          <svg class="dlg-big-icon" aria-hidden="true"><use href="#icon-ie"></use></svg>
          <div class="dlg-grow">
            <p style="margin:0"><b>无法显示该网页</b></p>
            <p class="dlg-muted" style="margin:5px 0 0">因为这个网页根本不需要联网。转码器已经离线装好啦，直接打字就能玩。</p>
          </div>
        </div>`,
      buttons: [
        { label: '取消' },
        { label: '换个例子', primary: true, action: () => nextExample() }
      ]
    });
  }

  /* ------------------------------------------------------------
     Power: log off / shutdown / restart / standby
     ------------------------------------------------------------ */

  function powerLater(fn, ms) {
    const id = setTimeout(() => {
      state.powerTimers = state.powerTimers.filter((x) => x !== id);
      fn();
    }, ms);
    state.powerTimers.push(id);
    return id;
  }

  function clearPowerTimers() {
    state.powerTimers.forEach(clearTimeout);
    state.powerTimers = [];
  }

  function welcomeHtml(status) {
    return `
      <div class="power-content welcome-wrap">
        <div class="welcome-brand"><svg class="sm-flag" aria-hidden="true"><use href="#icon-winflag"></use></svg><span>Microsoft Windows XP</span></div>
        <h2 class="welcome-title">欢迎</h2>
        <div class="welcome-rule"></div>
        <div class="welcome-user">
          <div class="sm-avatar"><svg aria-hidden="true"><use href="#icon-avatar"></use></svg></div>
          <strong>阿凯</strong>
        </div>
        <div class="welcome-status">${escapeHtml(status || '正在登录…')}</div>
      </div>`;
  }

  function renderPower(html, opts) {
    const options = opts || {};
    powerScreen.className = 'power-screen' + (options.className ? ' ' + options.className : '');
    powerScreen.innerHTML = html;
    powerScreen.hidden = false;
    if (options.clickable) {
      powerScreen.setAttribute('role', 'button');
      powerScreen.setAttribute('tabindex', '0');
      powerScreen.setAttribute('aria-label', options.ariaLabel || '点一下继续');
      powerScreen.classList.add('is-clickable');
    } else {
      powerScreen.setAttribute('role', 'status');
      powerScreen.setAttribute('tabindex', '-1');
      powerScreen.removeAttribute('aria-label');
    }
  }

  function hidePower() {
    clearPowerTimers();
    powerScreen.hidden = true;
    powerScreen.innerHTML = '';
    powerScreen.className = 'power-screen';
    state.powerState = 'awake';
    focusActiveWindow();
  }

  function showOffScreen() {
    clearPowerTimers();
    state.powerState = 'off';
    renderPower(`
      <div class="power-content">
        <svg class="power-logo" aria-hidden="true"><use href="#icon-winflag"></use></svg>
        <h2 class="power-title">现在可以安全地关闭计算机了。</h2>
        <p class="power-sub">点一下屏幕，重新开机。</p>
        <p class="power-hint">轻触屏幕 / 点击鼠标 / 按回车 重新开机</p>
      </div>`, { className: 'is-off', clickable: true, ariaLabel: '重新开机' });
    focusQuietly(powerScreen);
  }

  function startOffSequence() {
    clearPowerTimers();
    closeStartMenu();
    closeDialog();
    hideBalloon();
    state.powerState = 'shutting';
    renderPower(`
      <div class="power-content">
        <svg class="power-logo" aria-hidden="true"><use href="#icon-winflag"></use></svg>
        <h2 class="power-title">Windows 正在关机…</h2>
        <p class="power-sub">正在保存设置，顺便把乱码收好。</p>
      </div>`, { clickable: false });
    powerLater(() => {
      if (state.powerState === 'shutting') showOffScreen();
    }, 1300);
  }

  function startRebootSequence(message) {
    clearPowerTimers();
    closeStartMenu();
    closeDialog();
    hideBalloon();
    state.powerState = 'boot-welcome';
    renderPower(welcomeHtml('正在启动 Windows…'), { className: 'is-welcome', clickable: false });
    powerLater(() => {
      if (state.powerState !== 'boot-welcome') return;
      hidePower();
      if (message) showBalloon(message, 2400);
    }, 1100);
  }

  function startRestartSequence() {
    clearPowerTimers();
    closeStartMenu();
    closeDialog();
    hideBalloon();
    state.powerState = 'restarting';
    renderPower(`
      <div class="power-content">
        <svg class="power-logo" aria-hidden="true"><use href="#icon-winflag"></use></svg>
        <h2 class="power-title">Windows 正在重新启动…</h2>
        <p class="power-sub">正在保存设置，马上回来。</p>
      </div>`, { clickable: false });
    powerLater(() => {
      if (state.powerState !== 'restarting') return;
      state.powerState = 'restart-welcome';
      renderPower(welcomeHtml('正在登录…'), { className: 'is-welcome', clickable: false });
      powerLater(() => {
        if (state.powerState !== 'restart-welcome') return;
        hidePower();
        showBalloon('重启完成，欢迎回来！', 2400);
      }, 1000);
    }, 1100);
  }

  function startStandbySequence() {
    clearPowerTimers();
    closeStartMenu();
    closeDialog();
    hideBalloon();
    state.powerState = 'standby';
    renderPower(`
      <div class="power-content">
        <svg class="power-logo" aria-hidden="true"><use href="#icon-winflag"></use></svg>
        <h2 class="power-title">待机中…</h2>
        <p class="power-sub">电脑正在打盹。</p>
        <p class="power-hint">点一下屏幕，把它叫醒</p>
      </div>`, { className: 'is-standby', clickable: true, ariaLabel: '唤醒电脑' });
    focusQuietly(powerScreen);
  }

  function startLogoffSequence() {
    clearPowerTimers();
    closeStartMenu();
    closeDialog();
    hideBalloon();
    state.powerState = 'logoff-welcome';
    renderPower(welcomeHtml('正在登录…'), { className: 'is-welcome', clickable: false });
    powerLater(() => {
      if (state.powerState !== 'logoff-welcome') return;
      hidePower();
      showBalloon('阿凯，欢迎回来！', 2200);
    }, 1300);
  }

  function handlePowerClick() {
    if (state.powerState === 'off') {
      clearPowerTimers();
      startRebootSequence('开机完成，乱码都还在等你。');
    } else if (state.powerState === 'standby') {
      hidePower();
      showBalloon('欢迎回来！', 1800);
    } else if (state.powerState === 'shutting') {
      clearPowerTimers();
      showOffScreen();
    }
  }

  function openShutdownDialog() {
    openDialog({
      title: '关闭 Windows',
      icon: null,
      className: 'shutdown',
      html: `
        <div class="shutdown-banner">
          <svg class="sm-flag" aria-hidden="true"><use href="#icon-winflag"></use></svg>
          <div>
            <strong>关闭 Windows</strong>
            <span>选择您想要执行的操作：</span>
          </div>
        </div>
        <div class="shutdown-options" role="radiogroup" aria-label="关机选项">
          <label class="shutdown-option"><input type="radio" name="shutdownAction" value="off" checked><span>关闭</span></label>
          <label class="shutdown-option"><input type="radio" name="shutdownAction" value="restart"><span>重新启动</span></label>
          <label class="shutdown-option"><input type="radio" name="shutdownAction" value="standby"><span>待机</span></label>
        </div>`,
      buttons: [
        { label: '取消' },
        {
          label: '确定',
          primary: true,
          action: () => {
            const checked = dialogBody.querySelector('input[name="shutdownAction"]:checked');
            const kind = checked ? checked.value : 'off';
            closeDialog();
            if (kind === 'off') startOffSequence();
            else if (kind === 'restart') startRestartSequence();
            else startStandbySequence();
            return false;
          }
        }
      ],
      initialFocus: 'input[name="shutdownAction"]:checked'
    });
  }

  /* ------------------------------------------------------------
     Clock
     ------------------------------------------------------------ */

  let lastDateTitle = '';

  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    clockBtn.textContent = `${hh}:${mm}`;
    lastDateTitle = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()]}`;
    clockBtn.title = lastDateTitle;
    clockBtn.setAttribute('aria-label', `当前时间 ${hh}:${mm}，${lastDateTitle}`);
  }

  function showClockBalloon() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    showBalloon(`现在是 ${lastDateTitle} ${hh}:${mm}。时间过得真快！`, 3600);
  }

  /* ------------------------------------------------------------
     QQ 2008: chat log, send, QQ Show, nudge
     ------------------------------------------------------------ */

  let nudgeTimer = 0;

  function qqTimeNow() {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  }

  function appendQQMessage(name, time, normal, own) {
    const garble = GBKXP.toMojibake(normal);
    const index = state.qqMessages.length;
    state.qqMessages.push({ name, time, normal, garble, own: !!own });

    const wrap = document.createElement('div');
    wrap.className = 'qq-msg' + (own ? ' qq-msg-own' : '');
    const head = document.createElement('div');
    head.className = 'qq-msg-head';
    const nameEl = document.createElement('span');
    nameEl.className = 'qq-msg-name';
    nameEl.textContent = name;
    const timeEl = document.createElement('span');
    timeEl.className = 'qq-msg-time';
    timeEl.textContent = time;
    head.append(nameEl, timeEl);
    if (garble !== normal) {
      const tag = document.createElement('span');
      tag.className = 'qq-msg-tag';
      tag.textContent = '乱码';
      head.appendChild(tag);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'qq-msg-text';
    btn.dataset.qqIndex = String(index);
    btn.title = '点击送进转码器修复';
    btn.textContent = garble;
    wrap.append(head, btn);
    qqLog.appendChild(wrap);
  }

  function initQQ() {
    QQ_PRESET.forEach((m) => appendQQMessage(m.name, m.time, m.normal, m.own));
    qqLog.scrollTop = 0;
  }

  function sendQQMessage() {
    const raw = qqInput.value;
    const text = raw.replace(/\r/g, '').trim();
    if (!text) {
      showBalloon('先写点什么再发送吧。', 2000);
      focusQuietly(qqInput);
      return;
    }
    appendQQMessage('我', qqTimeNow(), text, true);
    qqInput.value = '';
    qqLog.scrollTop = qqLog.scrollHeight;
    focusQuietly(qqInput);
  }

  function openQQMessageInTranscoder(index) {
    const msg = state.qqMessages[index];
    if (!msg) return;
    if (state.typing) finishTyping();
    // Remember the exact normal original so even ambiguous garbles round-trip.
    forwardHistory.set(msg.garble, msg.normal);
    openApp();
    setMode('auto', { silent: true });
    input.value = msg.garble;
    input.scrollTop = 0;
    const res = convert();
    output.scrollTop = 0;
    let note = '已从 QQ 2008 送来消息';
    if (res.direction === 'fix') note = '已从 QQ 2008 送来消息 · 已修复';
    else if (res.direction === 'smart') note = '已从 QQ 2008 送来消息 · 字表推测修复';
    else if (res.direction === 'none') note = '已从 QQ 2008 送来消息 · 无需转码';
    flashStatus(note, 2000);
    if (isFinePointer()) {
      focusQuietly(input);
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (err) { /* ignore */ }
    }
  }

  function nudgeQQ() {
    if (state.view !== 'qq') setView('qq');
    qqWindow.classList.remove('nudging');
    void qqWindow.offsetWidth;
    qqWindow.classList.add('nudging');
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(() => qqWindow.classList.remove('nudging'), 460);
  }

  function openQQShow() {
    openDialog({
      title: 'QQ秀',
      icon: 'qq',
      html: `
        <div class="dlg-row">
          <div class="qqshow-big"><svg aria-hidden="true"><use href="#icon-avatar"></use></svg></div>
          <div class="dlg-grow">
            <p style="margin:0"><b>阿凯的 QQ 秀 · 经典版</b></p>
            <p class="dlg-muted" style="margin:4px 0 0">发型：2008 经典刺猬头<br>套装：XP 蓝白校服<br>心情：在线，等你回消息</p>
            <p class="dlg-muted" style="margin:6px 0 0">点击查看QQ秀——2008 年的快乐，就是这么简单。</p>
          </div>
        </div>`,
      buttons: [{ label: '确定', primary: true }]
    });
  }

  /* ------------------------------------------------------------
     Viewport (mobile keyboard / dynamic toolbars)
     ------------------------------------------------------------ */

  let viewportRaf = 0;
  let viewportBurstUntil = 0;
  let viewportBurstRaf = 0;

  function syncViewport() {
    const vv = window.visualViewport;
    const height = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    if (height && height > 0) {
      // 固定层按「视觉视口」定位：iOS 弹出键盘时 Safari 只缩小/平移 visualViewport，
      // 不会缩 layout viewport，所以 top 和 height 都要同步，否则标题栏会被顶出屏幕。
      document.documentElement.style.setProperty('--app-h', Math.round(height) + 'px');
      document.documentElement.style.setProperty('--app-top', Math.round(top) + 'px');
    }
    // 兜底：iOS 上如果软键盘弹出了（layout viewport 与 visual viewport 出现明显差额），
    // 即使 focus 事件丢时序，也自动切入紧凑布局。
    const inset = vv ? Math.max(0, window.innerHeight - height - top) : 0;
    const shortViewport = isCompactTypingLayout() && inset > 90;
    if (desktop.classList.contains('viewport-short') !== shortViewport) {
      desktop.classList.toggle('viewport-short', shortViewport);
    }
  }

  function scheduleViewportSync() {
    if (viewportRaf) return;
    viewportRaf = requestAnimationFrame(() => {
      viewportRaf = 0;
      syncViewport();
    });
  }

  // iOS Safari 的软键盘/地址栏在聚焦后还会继续动画几百毫秒；切换打字模式后短时间连续跟随
  // visualViewport，避免窗口停在中间高度。
  function startViewportBurst(ms) {
    viewportBurstUntil = performance.now() + (typeof ms === 'number' ? ms : 800);
    if (viewportBurstRaf) return;
    const tick = () => {
      viewportBurstRaf = 0;
      syncViewport();
      if (performance.now() < viewportBurstUntil) {
        viewportBurstRaf = requestAnimationFrame(tick);
      }
    };
    viewportBurstRaf = requestAnimationFrame(tick);
  }

  // 和 CSS 里的紧凑打字模式断点保持一致
  function isCompactTypingLayout() {
    return window.matchMedia('(max-width: 720px), (max-height: 560px) and (orientation: landscape)').matches;
  }

  function enterTypingMode(kind) {
    if (!isCompactTypingLayout()) return;
    if (state.typing === kind) {
      startViewportBurst(500);
      return;
    }
    state.typing = kind;
    desktop.classList.add('keyboard-open');
    desktop.classList.toggle('typing-transcoder', kind === 'transcoder');
    desktop.classList.toggle('typing-qq', kind === 'qq');
    hideBalloon();
    syncViewport();
    startViewportBurst(950);

    // 手机打字模式：第一次点进「打字」框时全选旧内容（预置示例 / 上一条消息 / 上次文字），
    // 直接打字就会整段替换，不会和示例乱码混在一起；想修改局部时再点一下输入框即可定位光标。
    if (kind === 'transcoder' && input.value) {
      const selectAll = () => {
        if (state.typing === 'transcoder' && document.activeElement === input && input.value) {
          try { input.select(); } catch (err) { /* ignore */ }
        }
      };
      selectAll();
      requestAnimationFrame(selectAll);
    }
  }

  function exitTypingMode() {
    if (!state.typing) {
      syncViewport();
      return;
    }
    state.typing = null;
    desktop.classList.remove('keyboard-open', 'typing-transcoder', 'typing-qq');
    syncViewport();
    startViewportBurst(800);
  }

  // 「完成 / 收起」或按回车：让输入框失焦，软键盘随之收起
  function finishTyping() {
    const active = document.activeElement;
    if (active === input) input.blur();
    else if (active === qqInput) qqInput.blur();
    exitTypingMode();
  }

  /* ------------------------------------------------------------
     Event wiring
     ------------------------------------------------------------ */

  // Typing / IME
  input.addEventListener('compositionstart', () => { state.composing = true; });
  input.addEventListener('compositionend', () => {
    state.composing = false;
    if (state.windowState === 'open') convert();
  });
  input.addEventListener('input', () => {
    if (state.composing) return;
    if (state.windowState === 'open') convert();
  });

  // Mode select
  if (modeSelect) {
    modeSelect.addEventListener('change', () => {
      setMode(modeSelect.value || 'auto');
    });
  }

  exampleBtn.addEventListener('click', () => nextExample());
  copyBtn.addEventListener('click', () => { copyOutput(); });
  sendBackBtn.addEventListener('click', () => sendBack());
  clearBtn.addEventListener('click', () => clearInput());

  // Keyboard shortcuts inside textareas
  input.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      copyOutput();
      return;
    }
    // 手机打字模式下，回车 / 键盘「完成」= 收起键盘回到桌面（Shift+Enter 仍可换行）
    const compactTyping = state.typing === 'transcoder' ||
      (desktop.classList.contains('viewport-short') && desktop.classList.contains('view-transcoder'));
    if (e.key === 'Enter' && !e.shiftKey && compactTyping) {
      if (e.isComposing || state.composing || e.keyCode === 229) return;
      e.preventDefault();
      finishTyping();
    }
  });

  // Window buttons: 转码器
  minBtn.addEventListener('click', () => minimizeApp());
  maxBtn.addEventListener('click', () => maximizeApp());
  closeBtn.addEventListener('click', () => askCloseApp());
  titlebar.addEventListener('dblclick', (e) => {
    if (e.target.closest('.window-controls')) return;
    if (isFinePointer()) maximizeApp();
  });

  // Clicking the visible part of a background window raises it (real XP behaviour)
  appWindow.addEventListener('pointerdown', () => {
    if (state.view !== 'transcoder') setView('transcoder');
  });
  qqWindow.addEventListener('pointerdown', () => {
    if (state.view !== 'qq') setView('qq');
  });

  // Window buttons: QQ 2008
  qqMinBtn.addEventListener('click', () => minimizeQQ());
  qqMaxBtn.addEventListener('click', () => {
    if (state.view !== 'qq') setView('qq');
    toggleQQMax();
  });
  qqCloseBtn.addEventListener('click', () => closeQQ());
  qqTitlebar.addEventListener('dblclick', (e) => {
    if (e.target.closest('.window-controls')) return;
    if (isFinePointer()) toggleQQMax();
  });

  // 手机软键盘：紧凑打字模式（隐藏标题栏/任务栏等，把高度让给输入框和结果）
  document.addEventListener('focusin', (e) => {
    if (e.target === input) enterTypingMode('transcoder');
    else if (e.target === qqInput) enterTypingMode('qq');
  });
  document.addEventListener('focusout', (e) => {
    if (e.target !== input && e.target !== qqInput) return;
    if (!state.typing) return;
    setTimeout(() => {
      const active = document.activeElement;
      if (state.typing === 'transcoder' && active === input) return;
      if (state.typing === 'qq' && active === qqInput) return;
      exitTypingMode();
    }, 80);
  });

  // 让按钮点击时不抢走输入框焦点、键盘不闪退。
  // 注意：iOS WebKit 上如果取消 touch 的 pointerdown，会连 click 一起吞掉（按钮点了没反应），
  // 所以触摸只取消 mousedown（WebKit 实测可保住焦点且 click 照常触发），鼠标/触控笔才取消 pointerdown。
  function keepInputFocusOnPress(btn) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') e.preventDefault();
    });
    btn.addEventListener('mousedown', (e) => e.preventDefault());
  }

  [typingDoneBtn, qqKeyboardDoneBtn].forEach((btn) => {
    keepInputFocusOnPress(btn);
    btn.addEventListener('click', () => finishTyping());
  });

  // QQ 2008: chat, QQ Show, nudge
  keepInputFocusOnPress(qqSendBtn);
  qqSendBtn.addEventListener('click', () => sendQQMessage());
  qqNudgeBtn.addEventListener('click', () => nudgeQQ());
  qqShowCard.addEventListener('click', () => openQQShow());
  qqLog.addEventListener('click', (e) => {
    const btn = e.target.closest('.qq-msg-text');
    if (!btn) return;
    openQQMessageInTranscoder(Number(btn.dataset.qqIndex));
  });
  qqInput.addEventListener('compositionstart', () => { state.qqComposing = true; });
  qqInput.addEventListener('compositionend', () => { state.qqComposing = false; });
  qqInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.isComposing || state.qqComposing || e.keyCode === 229) return;
      e.preventDefault();
      sendQQMessage();
    }
  });

  // Taskbar
  taskBtn.addEventListener('click', () => {
    if (state.windowState !== 'open') return;
    if (state.view === 'transcoder') minimizeApp();
    else openApp();
  });
  taskQQBtn.addEventListener('click', () => {
    if (!state.qqOpen) return;
    if (state.view === 'qq') minimizeQQ();
    else openQQ();
  });
  startBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleStartMenu();
  });
  ieBtn.addEventListener('click', () => openIeDialog());
  showDesktopBtn.addEventListener('click', () => showDesktop());
  trayNet.addEventListener('click', () => showBalloon('本地连接：已连接（其实完全不用联网）。', 2800));
  trayVol.addEventListener('click', () => showBalloon('音量：100% · 提示音已经静音，放心玩。', 2600));
  clockBtn.addEventListener('click', () => showClockBalloon());

  // Desktop shortcuts
  shortcutApp.addEventListener('click', () => openApp({ focusInput: isFinePointer() }));
  shortcutQQ.addEventListener('click', () => openQQ());
  shortcutComputer.addEventListener('click', () => openComputer());

  // Start menu actions
  startMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    closeStartMenu();
    handleStartAction(action);
  });

  // Close start menu when clicking outside
  document.addEventListener('pointerdown', (e) => {
    if (!state.startOpen) return;
    if (startMenu.contains(e.target) || startBtn.contains(e.target)) return;
    closeStartMenu();
  }, true);

  // Power screen click / keyboard
  powerScreen.addEventListener('click', () => handlePowerClick());
  powerScreen.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handlePowerClick();
    }
  });

  // Dialog close + overlay + focus trap
  dialogClose.addEventListener('click', () => closeDialog());
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay && currentDialog && currentDialog.opts.dismissible !== false) closeDialog();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.id === 'runInput') {
      e.preventDefault();
      const primary = dialogActions.querySelector('.xp-btn.primary');
      if (primary) primary.click();
      return;
    }
    if (e.key !== 'Tab') return;
    const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', dialog)
      .filter((el) => !el.disabled && !el.hidden && el.offsetParent !== null);
    if (!focusables.length) {
      e.preventDefault();
      focusQuietly(dialog);
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
      e.preventDefault();
      focusQuietly(last);
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      focusQuietly(first);
    }
  });

  // Balloon close
  balloonClose.addEventListener('click', () => hideBalloon());

  // Global keys
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (currentDialog) {
        if (currentDialog.opts.dismissible !== false) closeDialog();
        return;
      }
      if (state.startOpen) {
        closeStartMenu({ returnFocus: true });
        return;
      }
      if (!powerScreen.hidden && (state.powerState === 'off' || state.powerState === 'standby' || state.powerState === 'shutting')) {
        handlePowerClick();
      }
    }
  });

  // Viewport sync：同时监听 layout resize 和 visualViewport 的 resize/scroll（iOS 键盘会平移视觉视口）
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleViewportSync);
    window.visualViewport.addEventListener('scroll', scheduleViewportSync);
  }
  window.addEventListener('resize', scheduleViewportSync);
  window.addEventListener('scroll', scheduleViewportSync, { passive: true });
  window.addEventListener('orientationchange', () => {
    scheduleViewportSync();
    startViewportBurst(600);
  });

  /* ------------------------------------------------------------
     Boot
     ------------------------------------------------------------ */

  function prepareExamples() {
    EXAMPLES.forEach((ex) => {
      ex.garble = GBKXP.toMojibake(ex.normal);
      ex.input = ex.start === 'garble' ? ex.garble : ex.normal;
    });
  }

  function init() {
    syncViewport();
    updateClock();
    setInterval(updateClock, 15000);

    prepareExamples();
    initQQ();
    setMode('auto', { silent: true });
    applyExample(INITIAL_EXAMPLE, { initial: true });
    syncDesktop();
    updateStatus(state.result);
  }

  init();
})();
