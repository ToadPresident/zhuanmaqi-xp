/* ============================================================
   转码器 · Windows XP 怀旧桌面（v3）— UI 逻辑
   - 极简转码器（打字 / 结果 / 码表），其他功能收进标题栏系统菜单
   - 多窗口：转码器 / QQ 2008 + QQ 秀 / 命令提示符 cmd.exe
   - 手机软键盘：桌面不变分辨率，只按需上移让出输入框（visualViewport 跟随 + 自动全选）
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ------------------------------------------------------------
     Elements
     ------------------------------------------------------------ */

  const desktop = $('#desktop');
  const workspace = $('#workspace');

  const appWindow = $('#appWindow');
  const titlebar = $('#titlebar');
  const sysMenuBtn = $('#sysMenuBtn');
  const sysMenu = $('#sysMenu');
  const minBtn = $('#minBtn');
  const maxBtn = $('#maxBtn');
  const closeBtn = $('#closeBtn');
  const maxGlyphUse = $('#maxGlyphUse');

  const input = $('#inputText');
  const output = $('#outputText');
  const typingDoneBtn = $('#typingDoneBtn');
  const typingCopyBtn = $('#typingCopyBtn');
  const statusText = $('#statusText');

  const qqWindow = $('#qqWindow');
  const qqTitlebar = $('#qqTitlebar');
  const qqMinBtn = $('#qqMinBtn');
  const qqMaxBtn = $('#qqMaxBtn');
  const qqCloseBtn = $('#qqCloseBtn');
  const qqMaxGlyphUse = $('#qqMaxGlyphUse');
  const qqShowCard = $('#qqShowCard');
  const qqShowCard2 = $('#qqShowCard2');
  const qqLog = $('#qqLog');
  const qqInput = $('#qqInput');
  const qqSendBtn = $('#qqSendBtn');
  const qqNudgeBtn = $('#qqNudgeBtn');
  const qqKeyboardDoneBtn = $('#qqKeyboardDoneBtn');

  const cmdWindow = $('#cmdWindow');
  const cmdTitlebar = $('#cmdTitlebar');
  const cmdMinBtn = $('#cmdMinBtn');
  const cmdMaxBtn = $('#cmdMaxBtn');
  const cmdCloseBtn = $('#cmdCloseBtn');
  const cmdMaxGlyphUse = $('#cmdMaxGlyphUse');
  const cmdTitle = $('#cmdTitle');
  const cmdScreen = $('#cmdScreen');
  const cmdOutput = $('#cmdOutput');
  const cmdPrompt = $('#cmdPrompt');
  const cmdInput = $('#cmdInput');
  const cmdKeyboardDoneBtn = $('#cmdKeyboardDoneBtn');

  const taskBtn = $('#taskBtn');
  const taskQQBtn = $('#taskQQBtn');
  const taskCmdBtn = $('#taskCmdBtn');
  const startBtn = $('#startBtn');
  const startMenu = $('#startMenu');
  const ieBtn = $('#ieBtn');
  const showDesktopBtn = $('#showDesktopBtn');
  const shortcutApp = $('#shortcutApp');
  const shortcutQQ = $('#shortcutQQ');
  const shortcutCmd = $('#shortcutCmd');
  const shortcutComputer = $('#shortcutComputer');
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
    windowState: 'open', // 转码器：open | closed（最小化 = 切到别的 view）
    qqOpen: true,
    cmdOpen: true,
    cmdMinimized: true,  // cmd.exe 初始最小化在任务栏里
    view: 'transcoder',  // transcoder | qq | cmd | desktop
    maximized: false,
    qqMaximized: false,
    cmdMaximized: false,
    composing: false,
    qqComposing: false,
    cmdComposing: false,
    typing: null,        // null | 'transcoder' | 'qq' | 'cmd'
    startOpen: false,
    sysMenuOpen: false,
    statusTimer: 0,
    balloonTimer: 0,
    copyLabelTimer: 0,
    powerState: 'awake',
    powerTimers: [],
    qqMessages: [],
    cmdHistory: []
  };

  let currentDialog = null;
  let dialogSeq = 0;

  // Remembers "this garble came from that normal text" during this session.
  // It lets 送回打字框 / QQ 消息 round-trip even for the rare ambiguous strings
  // that the stateless auto detector conservatively treats as normal text.
  const forwardHistory = new Map();

  const BASE_STATUS = '码表：3755 字';

  // 参考图里的两句 QQ 消息（初始示例与 QQ 2008 聊天记录共用）
  const REF_MSGS = [
    '那个光头的名字 我这边显示的是“我在”',
    '还有雾溪吧那个帖 最早那个 10楼 你去看看'
  ];
  const REF_HEADERS = ['╰╮阿凯 14:36:23', '╰╮阿凯 14:36:25'];

  const QQ_PRESET = REF_MSGS.map((normal, i) => ({
    header: REF_HEADERS[i],
    normal,
    own: false
  }));

  const EXAMPLES = [
    { transcript: true, start: 'garble' },
    { normal: '你好，世界！', start: 'garble' },
    { normal: '我的电脑中毒了，快来帮我看看！', start: 'normal' },
    { normal: '我是谁？', start: 'garble' },
    { normal: 'Windows XP 经典配色，手机也能玩！', start: 'normal' },
    { normal: '我的心情：😀', start: 'garble' },
    { normal: '今天也要开心哦～', start: 'normal' }
  ];

  const INITIAL_EXAMPLE = 0;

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

  function focusQuietly(el) {
    if (!el) return;
    try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (e) { /* ignore */ } }
  }

  /* ------------------------------------------------------------
     Conversion engine (transcript aware + smart fix + forward history)
     ------------------------------------------------------------ */

  // 一行聊天记录头部，例如「╰╮阿凯 14:36:23」：不参与转码，原样保留。
  function isHeaderLine(line) {
    const t = String(line == null ? '' : line).trim();
    if (t.length < 1 || t.length > 24) return false;
    if (!/\d{1,2}:\d{2}:\d{2}$/.test(t)) return false;
    if (/[\uFFFD\uE000-\uF8FF]/.test(t)) return false;
    return true;
  }

  function hasTranscriptHeaders(text) {
    if (!text || text.indexOf('\n') === -1) return false;
    return text.split('\n').some(isHeaderLine);
  }

  function convertSingle(text, mode) {
    let res;
    try {
      res = GBKXP.autoConvert(text, mode);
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
    if (
      mode !== 'garble' &&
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
          note: `按 3,755 常用字表补全 ${smart.gaps} 处丢失字节`,
          smartGaps: smart.gaps
        };
      }
    }

    // Auto mode: if this exact string is a garble we produced earlier in this
    // session, prefer repairing it — even when the stateless detector is
    // (correctly) conservative about the ambiguous case.
    if (mode === 'auto' && res.direction === 'garble' && forwardHistory.has(text)) {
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
    return res;
  }

  const DIR_PRIORITY = { empty: 0, none: 1, garble: 2, fix: 3, lossy: 4, smart: 5 };

  // 带聊天记录头部的多行文本：头部行与空行原样保留，其余逐行转码。
  function convertByLines(text, mode) {
    const lines = text.split('\n');
    const outLines = [];
    let best = null;
    lines.forEach((line) => {
      if (line.trim() === '' || isHeaderLine(line)) {
        outLines.push(line);
        return;
      }
      const r = convertSingle(line, mode);
      outLines.push(r.output);
      if (!best || (DIR_PRIORITY[r.direction] || 0) > (DIR_PRIORITY[best.direction] || 0)) {
        best = r;
      }
    });
    const combined = outLines.join('\n');
    if (!best) {
      return { output: combined, direction: 'empty', label: '空文本', note: '' };
    }
    return {
      output: combined,
      direction: best.direction,
      label: best.label || '',
      note: best.note || '',
      smartGaps: best.smartGaps
    };
  }

  function convertForDisplay(text, mode) {
    const value = text == null ? '' : String(text);
    if (hasTranscriptHeaders(value)) return convertByLines(value, mode);
    return convertSingle(value, mode);
  }

  function resetCopyFeedback() {
    clearTimeout(state.copyLabelTimer);
    state.copyLabelTimer = 0;
    typingCopyBtn.classList.remove('is-success');
    typingCopyBtn.textContent = '复制结果';
  }

  function showCopyFeedback() {
    clearTimeout(state.copyLabelTimer);
    typingCopyBtn.classList.add('is-success');
    typingCopyBtn.textContent = '已复制 ✓';
    state.copyLabelTimer = setTimeout(resetCopyFeedback, 1600);
  }

  function setStatus(text, title) {
    clearTimeout(state.statusTimer);
    state.statusTimer = 0;
    statusText.textContent = text;
    statusText.title = title || text;
  }

  function flashStatus(text, ms) {
    clearTimeout(state.statusTimer);
    const delay = typeof ms === 'number' ? ms : 1900;
    statusText.textContent = text;
    statusText.title = text;
    state.statusTimer = setTimeout(() => {
      state.statusTimer = 0;
      updateStatus(state.result);
    }, delay);
  }

  function updateStatus(res) {
    if (!res) {
      setStatus(BASE_STATUS);
      return;
    }
    let text = BASE_STATUS;
    if (res.direction === 'smart') {
      const gaps = res.smartGaps == null ? '' : res.smartGaps;
      text = `字表推测修复：补全 ${gaps} 处丢失字节`;
    } else if (res.direction === 'lossy') {
      const first = String(res.note || '').split('，')[0];
      text = first ? `有损修复：${first}` : '有损修复';
    }
    const title = [res.label, res.note].filter(Boolean).join(' · ') || BASE_STATUS;
    setStatus(text, title);
  }

  function convert() {
    resetCopyFeedback();
    const res = convertForDisplay(input.value, state.mode);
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
    updateMenuChecks();
    if (!options.silent) {
      convert();
      if (!options.quiet) {
        flashStatus(
          mode === 'auto' ? '模式：自动识别' : mode === 'garble' ? '模式：变成乱码' : '模式：修复乱码',
          1400
        );
      }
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
    if (isFinePointer()) focusQuietly(input);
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
      showBalloon('还没有结果可复制，先在「打字」框里写点什么吧。', 3000);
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
      if (state.typing === 'transcoder') {
        showCopyFeedback();
      } else {
        flashStatus('已复制到剪贴板', 1500);
        showBalloon('已复制结果，去粘贴给朋友吧！', 3000);
      }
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
    state.balloonTimer = setTimeout(hideBalloon, typeof ms === 'number' ? ms : 3600);
  }

  /* ------------------------------------------------------------
     Window / view state
     ------------------------------------------------------------ */

  function isViewAvailable(view) {
    if (view === 'transcoder') return state.windowState === 'open';
    if (view === 'qq') return state.qqOpen;
    if (view === 'cmd') return state.cmdOpen && !state.cmdMinimized;
    if (view === 'desktop') return true;
    return false;
  }

  function pickFallback(exclude) {
    const order = ['transcoder', 'qq', 'cmd', 'desktop'];
    for (let i = 0; i < order.length; i++) {
      const v = order[i];
      if (v === exclude) continue;
      if (isViewAvailable(v)) return v;
    }
    return 'desktop';
  }

  function setHiddenAria(el, hidden) {
    if (hidden) el.setAttribute('aria-hidden', 'true');
    else el.removeAttribute('aria-hidden');
  }

  // Reflect multi-window state on the desktop (CSS decides single vs multi layout by width).
  function syncDesktop() {
    if (!isViewAvailable(state.view)) {
      state.view = pickFallback(state.view);
    }

    desktop.classList.toggle('view-transcoder', state.view === 'transcoder');
    desktop.classList.toggle('view-qq', state.view === 'qq');
    desktop.classList.toggle('view-cmd', state.view === 'cmd');
    desktop.classList.toggle('view-desktop', state.view === 'desktop');
    desktop.classList.toggle('transcoder-closed', state.windowState !== 'open');
    desktop.classList.toggle('qq-closed', !state.qqOpen);
    desktop.classList.toggle('cmd-closed', !state.cmdOpen);
    desktop.classList.toggle('cmd-minimized', state.cmdMinimized);

    taskBtn.hidden = state.windowState !== 'open';
    taskQQBtn.hidden = !state.qqOpen;
    taskCmdBtn.hidden = !state.cmdOpen;

    taskBtn.classList.toggle('is-active', state.view === 'transcoder');
    taskQQBtn.classList.toggle('is-active', state.view === 'qq');
    taskCmdBtn.classList.toggle('is-active', state.view === 'cmd');

    setHiddenAria(appWindow, state.windowState !== 'open');
    setHiddenAria(qqWindow, !state.qqOpen);
    setHiddenAria(cmdWindow, !state.cmdOpen || state.cmdMinimized);
  }

  function focusActiveWindow() {
    if (state.view === 'transcoder') {
      focusQuietly(appWindow);
    } else if (state.view === 'qq') {
      focusQuietly(qqWindow);
    } else if (state.view === 'cmd') {
      focusQuietly(cmdWindow);
    } else if (shortcutApp && shortcutApp.offsetParent !== null) {
      focusQuietly(shortcutApp);
    } else if (taskBtn && !taskBtn.hidden) {
      focusQuietly(taskBtn);
    } else if (taskQQBtn && !taskQQBtn.hidden) {
      focusQuietly(taskQQBtn);
    } else if (taskCmdBtn && !taskCmdBtn.hidden) {
      focusQuietly(taskCmdBtn);
    }
  }

  // 切换焦点视图；离开 QQ / cmd 时恢复它们各自的最大化状态（真实 XP 行为）。
  function setView(view) {
    if (view !== 'desktop' && !isViewAvailable(view)) return false;
    if (view !== 'qq' && state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    if (view !== 'cmd' && state.cmdMaximized) {
      state.cmdMaximized = false;
      applyCmdMaxState();
    }
    state.view = view;
    syncDesktop();
    return true;
  }

  function applyAppMaxState() {
    appWindow.classList.toggle('maximized', state.maximized);
    maxBtn.classList.toggle('is-max', state.maximized);
    maxGlyphUse.setAttribute('href', state.maximized ? '#icon-restore' : '#icon-max');
    const label = state.maximized ? '还原' : '最大化';
    maxBtn.title = label;
    maxBtn.setAttribute('aria-label', label);
    updateMenuChecks();
  }

  function applyQQMaxState() {
    qqWindow.classList.toggle('maximized', state.qqMaximized);
    qqMaxBtn.classList.toggle('is-max', state.qqMaximized);
    qqMaxGlyphUse.setAttribute('href', state.qqMaximized ? '#icon-restore' : '#icon-max');
    const label = state.qqMaximized ? '还原' : '最大化';
    qqMaxBtn.title = label;
    qqMaxBtn.setAttribute('aria-label', label + ' QQ 2008');
  }

  function applyCmdMaxState() {
    cmdWindow.classList.toggle('maximized', state.cmdMaximized);
    cmdMaxBtn.classList.toggle('is-max', state.cmdMaximized);
    cmdMaxGlyphUse.setAttribute('href', state.cmdMaximized ? '#icon-restore' : '#icon-max');
    const label = state.cmdMaximized ? '还原' : '最大化';
    cmdMaxBtn.title = label;
    cmdMaxBtn.setAttribute('aria-label', label + ' 命令提示符');
  }

  function toggleQQMax() {
    if (state.view !== 'qq') setView('qq');
    state.qqMaximized = !state.qqMaximized;
    if (state.qqMaximized) clearGeometry(qqWindow);
    applyQQMaxState();
  }

  function toggleCmdMax() {
    if (state.view !== 'cmd') setView('cmd');
    state.cmdMaximized = !state.cmdMaximized;
    if (state.cmdMaximized) clearGeometry(cmdWindow);
    applyCmdMaxState();
  }

  function openApp(opts) {
    const options = opts || {};
    if (state.typing) finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    state.windowState = 'open';
    setView('transcoder');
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
    if (state.typing) finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    // 转码器收到任务栏：如果 QQ 2008 / cmd 还开着，就切到它们；否则显示桌面
    setView(pickFallback('transcoder'));
    focusActiveWindow();
    showBalloon(
      state.view === 'desktop'
        ? '转码器已最小化。点任务栏上的「转码器」或桌面图标就能回来。'
        : '转码器已最小化。点任务栏上的「转码器」就能回来。',
      3600
    );
  }

  function doCloseApp() {
    if (state.typing) finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    state.windowState = 'closed';
    if (state.maximized) {
      state.maximized = false;
      applyAppMaxState();
    }
    const next = state.view === 'transcoder' ? pickFallback('transcoder') : state.view;
    setView(next);
    focusActiveWindow();
    showBalloon(
      state.view === 'desktop'
        ? '转码器已关闭。点桌面上的「转码器」图标，或从「开始」菜单重新打开。'
        : '转码器已关闭。从「开始」菜单里的「转码器」可以重新打开。',
      4200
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
    if (state.view !== 'transcoder') setView('transcoder');
    state.maximized = !state.maximized;
    if (state.maximized) clearGeometry(appWindow);
    applyAppMaxState();
  }

  function openQQ(opts) {
    const options = opts || {};
    if (state.typing) finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    state.qqOpen = true;
    setView('qq');
    qqLog.scrollTop = qqLog.scrollHeight;
    if (options.nudge) nudgeQQ();
    focusQuietly(qqWindow);
  }

  function minimizeQQ() {
    if (!state.qqOpen || state.view !== 'qq') return;
    if (state.typing === 'qq') finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    setView(pickFallback('qq'));
    focusActiveWindow();
    showBalloon('QQ 2008 已最小化。点任务栏上的「QQ 2008」就能回来。', 3400);
  }

  function closeQQ() {
    if (!state.qqOpen) return;
    if (state.typing === 'qq') finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    const wasActive = state.view === 'qq';
    state.qqOpen = false;
    if (state.qqMaximized) {
      state.qqMaximized = false;
      applyQQMaxState();
    }
    setView(wasActive ? pickFallback('qq') : state.view);
    focusActiveWindow();
    showBalloon(
      state.view === 'desktop'
        ? 'QQ 2008 已关闭。点桌面上的「腾讯QQ 2008」图标，或从「开始」菜单重新打开。'
        : 'QQ 2008 已关闭。从「开始」菜单里的「QQ 2008」可以重新打开。',
      3800
    );
  }

  function openCmd() {
    if (state.typing) finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    state.cmdOpen = true;
    state.cmdMinimized = false;
    setView('cmd');
    cmdScreen.scrollTop = cmdScreen.scrollHeight;
    // Wait one frame so CSS has switched the window visible before focusing
    // (mobile focusin then enters compact typing-cmd mode).
    requestAnimationFrame(() => {
      if (state.cmdOpen && !state.cmdMinimized && state.view === 'cmd') {
        focusQuietly(cmdInput);
      }
    });
  }

  function minimizeCmd() {
    if (!state.cmdOpen || state.cmdMinimized || state.view !== 'cmd') return;
    if (state.typing === 'cmd') finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    state.cmdMinimized = true;
    setView(pickFallback('cmd'));
    focusActiveWindow();
    showBalloon('命令提示符已最小化。点任务栏上的「命令提示符」就能回来。', 3200);
  }

  function closeCmd() {
    if (!state.cmdOpen) return;
    if (state.typing === 'cmd') finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    const wasActive = state.view === 'cmd';
    state.cmdOpen = false;
    state.cmdMinimized = false;
    if (state.cmdMaximized) {
      state.cmdMaximized = false;
      applyCmdMaxState();
    }
    setView(wasActive ? pickFallback('cmd') : state.view);
    focusActiveWindow();
    showBalloon('命令提示符已关闭。点「开始」菜单里的「命令提示符」可以重新打开。', 3400);
  }

  function showDesktop() {
    if (state.typing) finishTyping();
    closeStartMenu();
    closeSysMenu();
    hideBalloon();
    state.view = 'desktop';
    syncDesktop();
    focusActiveWindow();
    showBalloon('已显示桌面。点任务栏上的程序名，就能切换回来。', 2800);
  }

  /* ------------------------------------------------------------
     Window dragging (desktop only, > 1059px)
     ------------------------------------------------------------ */

  function clearGeometry(win) {
    if (!win) return;
    win.style.position = '';
    win.style.left = '';
    win.style.top = '';
    win.style.width = '';
    win.style.height = '';
    win.style.transform = '';
    win.classList.remove('dragging');
  }

  function clearAllGeometry() {
    clearGeometry(appWindow);
    clearGeometry(qqWindow);
    clearGeometry(cmdWindow);
  }

  function makeDraggable(win, handle) {
    let drag = null;

    function onMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      const w = drag.w;
      let left = drag.baseLeft + (e.clientX - drag.startX);
      let top = drag.baseTop + (e.clientY - drag.startY);
      left = Math.max(-w + 110, Math.min(drag.ww - 110, left));
      top = Math.max(0, Math.min(drag.wh - 32, top));
      win.style.left = Math.round(left) + 'px';
      win.style.top = Math.round(top) + 'px';
    }

    function onEnd(e) {
      if (!drag) return;
      if (e && e.pointerId != null && e.pointerId !== drag.id) return;
      drag = null;
      win.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    }

    handle.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (window.innerWidth <= 1059) return;
      if (drag) return;
      if (e.target && e.target.closest && e.target.closest('.window-controls, .titlebar-menu-btn')) return;
      if (win.classList.contains('maximized')) return;

      const wsRect = workspace.getBoundingClientRect();
      const rect = win.getBoundingClientRect();
      const baseLeft = rect.left - wsRect.left;
      const baseTop = rect.top - wsRect.top;

      win.style.position = 'absolute';
      win.style.left = baseLeft + 'px';
      win.style.top = baseTop + 'px';
      win.style.width = rect.width + 'px';
      win.style.height = rect.height + 'px';
      win.style.transform = 'none';

      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        baseLeft,
        baseTop,
        w: rect.width,
        ww: wsRect.width,
        wh: wsRect.height
      };
      win.classList.add('dragging');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
      e.preventDefault();
    });
  }

  /* ------------------------------------------------------------
     Transcoder system menu (titlebar icon)
     ------------------------------------------------------------ */

  function positionSysMenu() {
    if (!state.sysMenuOpen) return;
    const btnRect = sysMenuBtn.getBoundingClientRect();
    const deskRect = desktop.getBoundingClientRect();
    const taskRect = taskbar.getBoundingClientRect();
    const pad = 4;
    const viewH = deskRect.height || window.innerHeight;
    const taskTop = taskRect.height > 0 ? (taskRect.top - deskRect.top) : viewH;
    const availH = Math.max(120, Math.floor(taskTop - pad * 2));
    sysMenu.style.maxHeight = availH + 'px';
    sysMenu.style.overflowY = 'auto';
    const menuW = sysMenu.offsetWidth || 224;
    const menuH = sysMenu.offsetHeight || 300;
    let left = btnRect.left - deskRect.left;
    let top = btnRect.bottom - deskRect.top;
    left = Math.max(pad, Math.min(deskRect.width - menuW - pad, left));
    top = Math.max(pad, Math.min(taskTop - menuH - pad, top));
    sysMenu.style.left = Math.round(left) + 'px';
    sysMenu.style.top = Math.round(top) + 'px';
  }

  function updateMenuChecks() {
    if (!sysMenu) return;
    $$('[data-menu="mode"]', sysMenu).forEach((item) => {
      const active = item.dataset.mode === state.mode;
      const mark = item.querySelector('.menu-check-mark');
      if (mark) mark.textContent = active ? '✓' : '';
      item.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    const maxItem = sysMenu.querySelector('[data-menu="maximize"]');
    if (maxItem) maxItem.textContent = state.maximized ? '还原' : '最大化';
  }

  function moveSysMenuFocus(dir) {
    const items = $$('.xp-menu-item', sysMenu);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    let next;
    if (dir === 'first') next = items[0];
    else if (dir === 'last') next = items[items.length - 1];
    else if (idx === -1) next = dir > 0 ? items[0] : items[items.length - 1];
    else next = items[(idx + dir + items.length) % items.length];
    if (next) focusQuietly(next);
  }

  function openSysMenu(opts) {
    const options = opts || {};
    if (state.sysMenuOpen) return;
    closeStartMenu();
    hideBalloon();
    state.sysMenuOpen = true;
    sysMenu.hidden = false;
    sysMenuBtn.setAttribute('aria-expanded', 'true');
    updateMenuChecks();
    positionSysMenu();
    if (options.focus === 'first') moveSysMenuFocus('first');
    else if (options.focus === 'last') moveSysMenuFocus('last');
    else if (options.focus === 'menu') focusQuietly(sysMenu);
  }

  function closeSysMenu(opts) {
    const options = opts || {};
    if (!state.sysMenuOpen) return;
    state.sysMenuOpen = false;
    sysMenu.hidden = true;
    sysMenuBtn.setAttribute('aria-expanded', 'false');
    if (options.returnFocus) focusQuietly(sysMenuBtn);
  }

  function toggleSysMenu() {
    if (state.sysMenuOpen) closeSysMenu({ returnFocus: true });
    else openSysMenu();
  }

  /* ------------------------------------------------------------
     Start menu
     ------------------------------------------------------------ */

  function openStartMenu() {
    if (state.startOpen) return;
    closeSysMenu();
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

  function ensureAppOpen() {
    if (state.windowState !== 'open') openApp();
    else if (state.view !== 'transcoder') setView('transcoder');
  }

  function handleStartAction(action) {
    switch (action) {
      case 'open-app':
        openApp({ focusInput: isFinePointer() });
        break;
      case 'open-qq':
        openQQ();
        break;
      case 'open-cmd':
        openCmd();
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
            <li>点转码器标题栏左上角的小图标，会弹出 XP 系统菜单：复制结果、清空、换个例子、模式、使用说明、最小化 / 最大化 / 关闭都在里面。</li>
            <li>「复制结果」后发给朋友，看谁先修出来；电脑上按 Ctrl+Enter 也能复制。</li>
            <li>桌面上还有 <b>QQ 2008</b> 和<b>命令提示符</b>：QQ 里点任意一条乱码消息，会把「名字 + 乱码」整段送进转码器修好；「抖动」会让窗口晃一下。</li>
            <li>命令提示符里输入 <code>help</code> 看全部命令，试试 <code>dir</code>、<code>cd Desktop</code>、<code>type readme.txt</code>、<code>transcode 你好</code>、<code>ping</code>、<code>color 0a</code>、<code>taskkill /im qq.exe</code>。</li>
            <li>宽屏下可以拖动标题栏移动窗口、点任务栏切换、双击标题栏最大化；手机弹出软键盘时桌面尺寸和窗口都不会变，只会把正在输入的地方顶到键盘上方，并显示「完成 / 复制结果 / 收起」。</li>
          </ul>
          <h4>小秘密</h4>
          <ul>
            <li>码表内置 GB2312 一级常用字 3755 个，另含 GBK 扩展，共 23,940 个码位；全部在本地离线运行，文字不会上传。</li>
            <li>复制出去的结果里，个别看不见的字符用来记住丢失的半个字节，所以再粘回本工具还能原样还原；发给别人看完全一样。</li>
            <li>别的软件生成的乱码如果已经丢了字节（显示成方框或问号），会按 3,755 常用字表智能推测补全，状态栏显示「字表推测修复」。猜错时请以原文上下文为准。</li>
            <li>极少数词（比如 café）变成乱码后看起来仍像正常文字，自动模式可能不修；在系统菜单的「模式」里选「修复乱码」或点「送回打字框」就行。</li>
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
            <p>版本 3.0 · Windows XP 怀旧版</p>
          </div>
        </div>
        <p style="margin:0 0 6px">一个跑在浏览器里的 UTF-8 ↔ GBK 乱码转码器 + Windows XP 桌面模拟器：极简转码器、QQ 2008 与 QQ 秀、命令提示符，还有能拖动、切换、最大化的多窗口。</p>
        <table class="about-table">
          <tr><td>核心玩法</td><td>正常中文 ⇄ 乱码，自动识别方向</td></tr>
          <tr><td>码表</td><td>GB2312 一级常用字 3755 个 + GBK 扩展，共 23,940 个码位</td></tr>
          <tr><td>智能修复</td><td>外部有损乱码按 3,755 字表 + 字频 / 词表束搜索推测补全</td></tr>
          <tr><td>彩蛋</td><td>QQ 2008 / QQ 秀、命令提示符（输入 help）、系统菜单、显示桌面、关机</td></tr>
          <tr><td>运行方式</td><td>纯前端、零依赖、可离线；手机和电脑都能用</td></tr>
          <tr><td>隐私</td><td>文字只在你的设备上转换，不会上传</td></tr>
        </table>
        <p class="about-small">PUA 私用区字符偶尔显示成方框是正常现象——那是乱码本身的一部分。</p>`,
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
            <p style="margin:0"><b>我的电脑</b>里装了几个老程序：</p>
            <div class="dlg-quote">转码器.exe · QQ.exe · cmd.exe</div>
            <p class="dlg-muted" style="margin:6px 0 0">本地磁盘 (C:) 里没有秘密，只有 3755 个常用字、一大本 GBK 码表，还有一个能敲命令的命令提示符。</p>
          </div>
        </div>`,
      buttons: [
        { label: '取消' },
        { label: '打开转码器', primary: true, action: () => openApp({ focusInput: isFinePointer() }) }
      ]
    });
  }

  function runProgram(raw) {
    const value = String(raw || '').trim();
    const lower = value.toLowerCase();
    if (!value) {
      showBalloon('先输入点什么吧，比如「cmd」或「转码器.exe」。', 2600);
      return;
    }
    if (lower === 'cmd' || lower === 'cmd.exe' || lower === 'command' || lower === 'command.com') {
      openCmd();
    } else if (lower === 'qq' || lower === 'qq.exe' || lower === 'qq2008' || lower.includes('qq2008')) {
      openQQ();
    } else if (
      lower.includes('转码') || lower === 'transcoder' || lower === 'transcoder.exe' ||
      lower === 'transcoder.py' || lower.includes('python') || lower.includes('explorer') ||
      lower.includes('gbk')
    ) {
      openApp({ focusInput: isFinePointer() });
      showBalloon('已运行 转码器.exe。', 2200);
    } else if (lower.includes('iexplore') || lower.includes('internet explorer')) {
      showBalloon('Internet Explorer：拨号连接已断开。不过转码器离线也能用！', 3600);
    } else if (lower === 'notepad' || lower === 'notepad.exe' || lower.includes('记事本')) {
      openHelp();
    } else {
      showBalloon('Windows 找不到“' + value + '”。试试输入「cmd」、「qq」或「转码器」吧。', 3800);
    }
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
            <input id="runInput" class="run-input" type="text" value="cmd" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off">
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
            closeDialog();
            runProgram(raw);
            return false;
          }
        }
      ],
      initialFocus: '#runInput'
    });
    requestAnimationFrame(() => {
      const field = $('#runInput');
      if (field) {
        try { field.focus(); field.select(); } catch (err) { /* ignore */ }
      }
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
    closeSysMenu();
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
    closeSysMenu();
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
    closeSysMenu();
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
    closeSysMenu();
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
    closeSysMenu();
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

  function appendQQMessage(header, normal, own) {
    const garble = GBKXP.toMojibake(normal);
    const index = state.qqMessages.length;
    state.qqMessages.push({ header, normal, garble, own: !!own });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'qq-msg' + (own ? ' qq-msg-own' : '');
    btn.dataset.qqIndex = String(index);
    btn.title = '点击送进转码器修复';

    const head = document.createElement('span');
    head.className = 'qq-msg-head';
    head.textContent = header;

    const text = document.createElement('span');
    text.className = 'qq-msg-text';
    text.textContent = garble;

    btn.append(head, text);
    qqLog.appendChild(btn);
    return btn;
  }

  function initQQ() {
    QQ_PRESET.forEach((m) => appendQQMessage(m.header, m.normal, m.own));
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
    appendQQMessage('我 ' + qqTimeNow(), text, true);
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
    input.value = msg.header + '\n' + msg.garble;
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
     Command Prompt (cmd.exe)
     ------------------------------------------------------------ */

  const CMD_HOME = 'C:\\Documents and Settings\\Administrator';
  const CMD_DESKTOP = CMD_HOME + '\\Desktop';

  const CMD_VFS = {
    'C:\\': {
      dirs: ['Documents and Settings', 'Program Files', 'WINDOWS'],
      files: {}
    },
    'C:\\Documents and Settings': {
      dirs: ['Administrator'],
      files: {}
    },
    [CMD_HOME]: {
      dirs: ['Desktop', 'My Documents'],
      files: {
        'transcoder.py': [
          '# -*- coding: utf-8 -*-',
          'import tkinter as tk',
          '# UTF-8 <-> GBK (CP936) 双向自动转码器 (码表: 3755 字)',
          'root = tk.Tk()',
          'root.title("转码器")',
          'tk.Label(root, text="打字:").pack(anchor="w")',
          'tk.Text(root, height=10).pack(fill="both", expand=True)',
          'tk.Label(root, text="结果:").pack(anchor="w")',
          'tk.Text(root, height=10).pack(fill="both", expand=True)',
          'tk.Label(root, text="码表：3755 字").pack(anchor="w")',
          'root.mainloop()'
        ].join('\n'),
        'gb2312_3755.dat': '[Binary GB2312 Level-1 Hanzi Table: 3755 characters loaded]',
        'readme.txt': '千禧乱码转码器 (Windows XP 复刻版)\n直接输入正常中文或乱码即可自动双向转换。\n在 CMD 中输入 transcode <文本> 也可直接转码。'
      }
    },
    [CMD_DESKTOP]: {
      dirs: [],
      files: {
        '转码器.lnk': '-> transcoder.py',
        'QQ2008.lnk': '-> C:\\Program Files\\Tencent\\QQ\\QQ.exe',
        '命令提示符.lnk': '-> C:\\WINDOWS\\system32\\cmd.exe'
      }
    },
    'C:\\Documents and Settings\\Administrator\\My Documents': {
      dirs: [],
      files: {
        '你好，世界.txt': '你好，世界！'
      }
    },
    'C:\\Program Files': {
      dirs: ['Tencent'],
      files: {}
    },
    'C:\\Program Files\\Tencent': {
      dirs: ['QQ'],
      files: {}
    },
    'C:\\Program Files\\Tencent\\QQ': {
      dirs: [],
      files: {
        'QQ.exe': '[Binary]'
      }
    },
    'C:\\WINDOWS': {
      dirs: ['system32'],
      files: {
        'explorer.exe': '[Binary]'
      }
    },
    'C:\\WINDOWS\\system32': {
      dirs: [],
      files: {
        'cmd.exe': '[Binary]',
        'ping.exe': '[Binary]',
        'ipconfig.exe': '[Binary]'
      }
    }
  };

  const CMD_VFS_KEYS = {};
  Object.keys(CMD_VFS).forEach((k) => { CMD_VFS_KEYS[k.toLowerCase()] = k; });

  const CMD_COLORS = {
    0: '#000000', 1: '#000080', 2: '#008000', 3: '#008080',
    4: '#800000', 5: '#800080', 6: '#808080', 7: '#c0c0c0',
    8: '#808080', 9: '#0000ff', a: '#00ff00', b: '#00ffff',
    c: '#ff0000', d: '#ff00ff', e: '#ffff00', f: '#ffffff'
  };

  let cmdCwd = CMD_HOME;
  let cmdHistIndex = 0;

  function vfsNode(path) {
    if (!path) return null;
    if (CMD_VFS[path]) return CMD_VFS[path];
    const key = CMD_VFS_KEYS[String(path).toLowerCase()];
    return key ? CMD_VFS[key] : null;
  }

  function vfsCanonicalPath(path) {
    if (CMD_VFS[path]) return path;
    const key = CMD_VFS_KEYS[String(path).toLowerCase()];
    return key || path;
  }

  function cmdResolvePath(arg) {
    let p = String(arg == null ? '' : arg).trim().replace(/^"(.*)"$/, '$1').trim().replace(/\//g, '\\');
    if (!p) return cmdCwd;
    if (/^[a-zA-Z]:\\?$/.test(p)) return p[0].toUpperCase() + ':\\';
    if (/^[a-zA-Z]:\\/.test(p)) {
      const rest = p.slice(3).replace(/\\+/g, '\\').replace(/\\+$/, '');
      return p[0].toUpperCase() + ':\\' + rest;
    }
    const parts = (p.startsWith('\\') ? ('C:' + p) : (cmdCwd + '\\' + p)).split('\\');
    const stack = [];
    parts.forEach((part) => {
      if (part === '' || part === '.') return;
      if (part === '..') {
        if (stack.length > 1) stack.pop();
        return;
      }
      stack.push(part);
    });
    let res = stack.join('\\');
    if (/^[a-zA-Z]:$/.test(res)) res += '\\';
    if (/^[a-zA-Z]:/.test(res)) res = res[0].toUpperCase() + res.slice(1);
    return res;
  }

  function cmdLookupFile(arg) {
    const target = cmdResolvePath(arg);
    const idx = target.lastIndexOf('\\');
    let parent = idx <= 0 ? 'C:\\' : target.slice(0, idx);
    if (parent.length === 2 && parent[1] === ':') parent += '\\';
    const name = target.slice(idx + 1);
    const node = vfsNode(parent);
    if (!node || !name) return null;
    const hit = Object.keys(node.files).find((k) => k.toLowerCase() === name.toLowerCase());
    if (!hit) return null;
    return { name: hit, content: node.files[hit] };
  }

  function cmdPrint(text) {
    const line = document.createElement('div');
    line.textContent = text == null ? '' : String(text);
    cmdOutput.appendChild(line);
    cmdScreen.scrollTop = cmdScreen.scrollHeight;
    // 输出变多会把输入行往下推（或清屏后往上跳）：手机键盘模式下重新计算桌面要平移多少
    if (state.typing === 'cmd') scheduleViewportSync();
  }

  // 手机上提示符太长会把输入行挤出屏幕（还会让终端横向滚动），所以只在窄屏缩写为 C:\…\目录>
  function cmdPromptText() {
    let text = cmdCwd + '>';
    if (isCompactTypingLayout() && text.length > 24) {
      const parts = cmdCwd.split('\\');
      if (parts.length > 2) {
        const drive = parts[0];
        let last = parts[parts.length - 1] || parts[parts.length - 2] || '';
        if (last.length > 18) last = last.slice(0, 16) + '…';
        text = drive + '\\…\\' + last + '>';
      }
    }
    return text;
  }

  function cmdUpdatePrompt() {
    const text = cmdPromptText();
    if (cmdPrompt.textContent !== text) cmdPrompt.textContent = text;
  }

  function initCmd() {
    cmdPrint('Microsoft Windows XP [版本 5.1.2600]');
    cmdPrint('(C) 版权所有 1985-2001 Microsoft Corp.');
    cmdPrint('');
    cmdUpdatePrompt();
  }

  function runCmd(raw) {
    const line = String(raw == null ? '' : raw).trim();
    cmdPrint(cmdCwd + '>' + raw);
    if (!line) return;

    state.cmdHistory.push(line);
    cmdHistIndex = state.cmdHistory.length;

    const parts = line.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const argStr = line.slice(parts[0].length).trim();

    switch (cmd) {
      case 'help':
        cmdPrint('有关某个命令的详细信息，请键入 HELP 命令名');
        cmdPrint('CD             显示当前目录的名称或将其更改。');
        cmdPrint('CLS            清除屏幕。');
        cmdPrint('COLOR          设置默认控制台前景和背景颜色。');
        cmdPrint('DATE / TIME    显示日期或时间。');
        cmdPrint('DIR            显示一个目录中的文件和子目录。');
        cmdPrint('ECHO           显示消息。');
        cmdPrint('EXIT           退出 CMD.EXE 程序。');
        cmdPrint('IPCONFIG       显示 Windows IP 配置。');
        cmdPrint('PING           测试网络连接。');
        cmdPrint('QQ             启动腾讯 QQ 2008。');
        cmdPrint('TASKLIST       显示当前正在运行的进程列表。');
        cmdPrint('TASKKILL       按映像名称终止进程 (例如 taskkill /im qq.exe)。');
        cmdPrint('TITLE          设置 CMD.EXE 会话的窗口标题。');
        cmdPrint('TRANSCODE      双向 UTF-8/GBK 乱码转码 (例如 transcode 你好)。');
        cmdPrint('TRANSCODER     启动转码器 (transcoder.py / python)。');
        cmdPrint('TYPE           显示文本文件的内容。');
        cmdPrint('VER            显示 Windows 版本。');
        cmdPrint('WHOAMI / HOSTNAME  显示当前用户 / 计算机名。');
        break;

      case 'cls':
        cmdOutput.innerHTML = '';
        break;

      case 'ver':
        cmdPrint('');
        cmdPrint('Microsoft Windows XP [版本 5.1.2600]');
        cmdPrint('');
        break;

      case 'whoami':
        cmdPrint('winxp-pc\\administrator');
        break;

      case 'hostname':
        cmdPrint('WINXP-PC');
        break;

      case 'date':
        cmdPrint('当前日期: ' + new Date().toLocaleDateString('zh-CN'));
        break;

      case 'time':
        cmdPrint('当前时间: ' + new Date().toLocaleTimeString('zh-CN'));
        break;

      case 'echo':
        cmdPrint(argStr);
        break;

      case 'title':
        cmdTitle.textContent = argStr || 'C:\\WINDOWS\\system32\\cmd.exe';
        break;

      case 'color': {
        const hex = argStr.toLowerCase().replace(/^0x/, '');
        if (!hex) {
          cmdScreen.style.backgroundColor = '';
          cmdScreen.style.color = '';
        } else if (/^[0-9a-f]{2}$/.test(hex) && hex[0] !== hex[1] && CMD_COLORS[hex[0]] && CMD_COLORS[hex[1]]) {
          cmdScreen.style.backgroundColor = CMD_COLORS[hex[0]];
          cmdScreen.style.color = CMD_COLORS[hex[1]];
        } else {
          cmdPrint('用法: COLOR [attr] (例如 color 0a, color 1f)');
        }
        break;
      }

      case 'dir': {
        const target = argStr ? cmdResolvePath(argStr) : cmdCwd;
        const node = vfsNode(target);
        if (!node) {
          cmdPrint('系统找不到指定的路径。');
          break;
        }
        const shown = vfsCanonicalPath(target);
        cmdPrint(' 驱动器 C 中的卷没有标签。');
        cmdPrint(' 卷的序列号是 2008-1436');
        cmdPrint('');
        cmdPrint(` ${shown} 的目录`);
        cmdPrint('');
        cmdPrint('2008-05-12  14:36    <DIR>          .');
        cmdPrint('2008-05-12  14:36    <DIR>          ..');
        node.dirs.forEach((d) => cmdPrint(`2008-05-12  14:36    <DIR>          ${d}`));
        Object.keys(node.files).forEach((name) => {
          const size = String(node.files[name].length).padStart(14, ' ');
          cmdPrint(`2008-05-12  14:36    ${size} ${name}`);
        });
        cmdPrint(`               ${Object.keys(node.files).length} 个文件`);
        cmdPrint(`               ${node.dirs.length + 2} 个目录`);
        cmdPrint('');
        break;
      }

      case 'cd':
      case 'chdir': {
        if (!argStr || argStr === '.') {
          cmdPrint(cmdCwd);
          break;
        }
        const target = cmdResolvePath(argStr);
        if (vfsNode(target)) {
          cmdCwd = vfsCanonicalPath(target);
          cmdUpdatePrompt();
        } else {
          cmdPrint('系统找不到指定的路径。');
        }
        break;
      }

      case 'type': {
        if (!argStr) {
          cmdPrint('命令语法不正确。');
          break;
        }
        const found = cmdLookupFile(argStr);
        if (found) cmdPrint(found.content);
        else cmdPrint('系统找不到指定的文件。');
        break;
      }

      case 'ipconfig':
        cmdPrint('');
        cmdPrint('Windows IP Configuration');
        cmdPrint('');
        cmdPrint('Ethernet adapter 本地连接:');
        cmdPrint('');
        cmdPrint('        Connection-specific DNS Suffix  . :');
        cmdPrint('        IP Address. . . . . . . . . . . . : 192.168.1.108');
        cmdPrint('        Subnet Mask . . . . . . . . . . . : 255.255.255.0');
        cmdPrint('        Default Gateway . . . . . . . . . : 192.168.1.1');
        cmdPrint('');
        break;

      case 'ping': {
        const host = argStr || '127.0.0.1';
        const ip = /^[\d.]+$/.test(host) ? host : '127.0.0.1';
        cmdPrint('');
        cmdPrint(`Pinging ${host} [${ip}] with 32 bytes of data:`);
        cmdPrint('');
        let count = 0;
        const timer = setInterval(() => {
          count++;
          const ms = Math.floor(Math.random() * 18) + 12;
          cmdPrint(`Reply from ${host}: bytes=32 time=${ms}ms TTL=54`);
          if (count >= 4) {
            clearInterval(timer);
            cmdPrint('');
            cmdPrint(`Ping statistics for ${host}:`);
            cmdPrint('    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),');
            cmdPrint('Approximate round trip times in milli-seconds:');
            cmdPrint('    Minimum = 12ms, Maximum = 29ms, Average = 20ms');
          }
        }, 350);
        break;
      }

      case 'tasklist':
        cmdPrint('');
        cmdPrint('映像名称                       PID 会话名              内存使用');
        cmdPrint('========================= ======== ================ ===========');
        cmdPrint('System Idle Process              0 Console                 28 K');
        cmdPrint('explorer.exe                  1024 Console             24,812 K');
        if (state.windowState === 'open') cmdPrint('pythonw.exe                   2048 Console             18,420 K');
        if (state.qqOpen) cmdPrint('QQ.exe                        2416 Console             42,108 K');
        if (state.cmdOpen) cmdPrint('cmd.exe                       3104 Console              2,640 K');
        cmdPrint('');
        break;

      case 'taskkill': {
        const target = argStr.toLowerCase();
        if (!target) {
          cmdPrint('用法: taskkill /im <qq.exe | pythonw.exe | cmd.exe>');
          break;
        }
        if (target.includes('qq')) {
          if (state.qqOpen) {
            closeQQ();
            cmdPrint('成功: 已终止进程 "QQ.exe"。');
          } else {
            cmdPrint('错误: 没有找到进程 "QQ.exe"。');
          }
        } else if (target.includes('python') || target.includes('transcoder')) {
          if (state.windowState === 'open') {
            doCloseApp();
            cmdPrint('成功: 已终止进程 "pythonw.exe"。');
          } else {
            cmdPrint('错误: 没有找到进程 "pythonw.exe"。');
          }
        } else if (target.includes('cmd')) {
          cmdPrint('成功: 已终止进程 "cmd.exe"。');
          closeCmd();
        } else {
          cmdPrint('用法: taskkill /im <qq.exe | pythonw.exe | cmd.exe>');
        }
        break;
      }

      case 'transcode': {
        if (!argStr) {
          cmdPrint('用法: transcode <中文或乱码文本>');
          break;
        }
        const res = convertForDisplay(argStr, 'auto');
        cmdPrint(res.output || '(空)');
        if (res.direction === 'smart') {
          cmdPrint(`[字表推测修复：按 3,755 常用字表补全 ${res.smartGaps == null ? '?' : res.smartGaps} 处丢失字节]`);
        } else if (res.direction === 'lossy') {
          cmdPrint('[有损修复] ' + (res.note || ''));
        } else if (res.direction === 'none') {
          cmdPrint('[无需转码]');
        }
        break;
      }

      case 'python':
      case 'pythonw':
      case 'transcoder':
      case 'transcoder.py':
        cmdPrint('已启动 转码器 (transcoder.py)');
        openApp({ focusInput: isFinePointer() });
        break;

      case 'qq':
      case 'qq.exe':
        cmdPrint('已启动 腾讯 QQ 2008');
        openQQ();
        break;

      case 'cmd':
      case 'cmd.exe':
        cmdPrint('已经在 cmd.exe 里了。');
        break;

      case 'exit':
        closeCmd();
        break;

      default:
        cmdPrint(`'${parts[0]}' 不是内部或外部命令，也不是可运行的程序或批处理文件。`);
        break;
    }
  }

  /* ------------------------------------------------------------
     Viewport (mobile keyboard / dynamic toolbars)
     软键盘弹出时桌面「不变分辨率」：
     - .desktop 的高度锁定为键盘弹出前的完整高度（--app-full），窗口、字号和布局一律不缩放、不重排；
     - 键盘只是盖在桌面上；JS 只按需把整张桌面向上平移 --kb-shift，让正在输入的区域露在键盘上方；
     - --app-top 镜像 visualViewport.offsetTop，抵消 iOS Safari 自己的平移；
     - 聚焦时仍显示「完成 / 复制结果 / 收起」辅助按钮。
     ------------------------------------------------------------ */

  let viewportRaf = 0;
  let viewportBurstUntil = 0;
  let viewportBurstRaf = 0;
  let fullHeight = 0;            // 键盘弹出前的完整布局高度（px）
  let fullHeightLockUntil = 0;   // 键盘收起动画期间暂不更新，避免桌面高度抖动
  let lastInnerWidth = 0;

  function isCompactTypingLayout() {
    // 和 CSS 里的手机 / 横屏手机断点保持一致
    return window.matchMedia('(max-width: 720px), (max-height: 560px) and (orientation: landscape)').matches;
  }

  function updateFullHeight(force) {
    const w = window.innerWidth;
    const rotated = w > 0 && w !== lastInnerWidth;
    if (!force && !rotated && (state.typing || performance.now() < fullHeightLockUntil)) return;
    const h = window.innerHeight;
    if (h && h > 0) fullHeight = h;
    if (w > 0) lastInnerWidth = w;
    if (fullHeight > 0) {
      document.documentElement.style.setProperty('--app-full', Math.round(fullHeight) + 'px');
    }
  }

  // 找到当前焦点需要露在键盘上方的那个「区域」，算出整张桌面需要向上平移多少 px
  function computeKeyboardShift(viewHeight) {
    if (!state.typing || !(viewHeight > 0)) return 0;
    let zone = null;
    if (state.typing === 'transcoder') zone = input.closest('.pane');
    else if (state.typing === 'qq') zone = qqInput.closest('.qq-compose');
    else if (state.typing === 'cmd') zone = document.getElementById('cmdInputLine');
    if (!zone) return 0;
    const deskRect = desktop.getBoundingClientRect();
    const zr = zone.getBoundingClientRect();
    const zTop = zr.top - deskRect.top;
    const zBottom = zr.bottom - deskRect.top;
    const pad = 8;
    const maxShift = Math.max(0, fullHeight - viewHeight);
    let shift;
    if (zBottom + pad <= viewHeight) {
      shift = 0; // 输入区域本来就完全在键盘上方：桌面保持原位
    } else if (zr.height + pad * 2 > viewHeight) {
      shift = zTop - pad; // 输入区域比键盘上方的空间还高：贴着顶部显示（文本框内部自己滚动）
    } else {
      shift = zBottom + pad - viewHeight; // 刚好把输入区域底边抬到键盘上沿
    }
    return Math.round(Math.max(0, Math.min(shift, maxShift)));
  }

  function syncViewport() {
    const vv = window.visualViewport;
    const height = vv && vv.height > 0 ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    if (!fullHeight) updateFullHeight(true);
    document.documentElement.style.setProperty('--app-h', Math.round(height) + 'px');
    document.documentElement.style.setProperty('--app-top', Math.round(top) + 'px');
    document.documentElement.style.setProperty('--app-full', Math.round(fullHeight) + 'px');

    // 兜底：如果软键盘弹出了（完整高度与 visual viewport 出现明显差额），即使 focus 事件
    // 丢时序，也自动进入键盘模式（只显示辅助按钮 + 按需平移，不改变桌面尺寸）。
    if (isCompactTypingLayout() && !state.typing && fullHeight - height > 90) {
      const active = document.activeElement;
      const kind = active === input ? 'transcoder' : active === qqInput ? 'qq' : active === cmdInput ? 'cmd' : null;
      if (kind) {
        enterTypingMode(kind);
        return;
      }
    }

    const shift = computeKeyboardShift(height);
    document.documentElement.style.setProperty('--kb-shift', shift + 'px');
    cmdUpdatePrompt();
    if (state.sysMenuOpen) positionSysMenu();
  }

  function scheduleViewportSync() {
    if (viewportRaf) return;
    viewportRaf = requestAnimationFrame(() => {
      viewportRaf = 0;
      syncViewport();
    });
  }

  // iOS Safari 的软键盘/地址栏在聚焦后还会继续动画几百毫秒；进入键盘模式后短时间连续跟随
  // visualViewport，让桌面平移停在正确位置。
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

  function enterTypingMode(kind) {
    if (!isCompactTypingLayout()) return;
    if (state.typing === kind) {
      syncViewport();
      startViewportBurst(500);
      return;
    }
    if (state.typing) {
      desktop.classList.remove('typing-transcoder', 'typing-qq', 'typing-cmd');
    }
    state.typing = kind;
    desktop.classList.add('keyboard-open');
    desktop.classList.toggle('typing-transcoder', kind === 'transcoder');
    desktop.classList.toggle('typing-qq', kind === 'qq');
    desktop.classList.toggle('typing-cmd', kind === 'cmd');
    closeSysMenu();
    hideBalloon();
    clearGeometry(kind === 'transcoder' ? appWindow : kind === 'qq' ? qqWindow : cmdWindow);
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
    fullHeightLockUntil = performance.now() + 400;
    desktop.classList.remove('keyboard-open', 'typing-transcoder', 'typing-qq', 'typing-cmd');
    syncViewport();
    startViewportBurst(800);
    setTimeout(() => {
      updateFullHeight(false);
      scheduleViewportSync();
    }, 450);
  }

  // 「完成 / 收起」或按回车：让输入框失焦，软键盘随之收起
  function finishTyping() {
    const active = document.activeElement;
    if (active === input) input.blur();
    else if (active === qqInput) qqInput.blur();
    else if (active === cmdInput) cmdInput.blur();
    exitTypingMode();
  }

  // 让按钮点击时不抢走输入框焦点、键盘不闪退。
  // 注意：iOS WebKit 上如果取消 touch 的 pointerdown，会连 click 一起吞掉（按钮点了没反应），
  // 所以触摸只取消 mousedown（WebKit 实测可保住焦点且 click 照常触发），鼠标/触控笔才取消 pointerdown。
  function keepInputFocusOnPress(btn) {
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') e.preventDefault();
    });
    btn.addEventListener('mousedown', (e) => e.preventDefault());
  }

  /* ------------------------------------------------------------
     Event wiring
     ------------------------------------------------------------ */

  // Typing / IME
  input.addEventListener('compositionstart', () => { state.composing = true; });
  input.addEventListener('compositionend', () => {
    state.composing = false;
    convert();
  });
  input.addEventListener('input', () => {
    if (state.composing) return;
    convert();
  });

  input.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      copyOutput();
      return;
    }
    // 手机打字模式下，回车 / 键盘「完成」= 收起键盘回到窗口（Shift+Enter 仍可换行）
    const compactTyping = state.typing === 'transcoder';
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
    if (e.target.closest('.window-controls, .titlebar-menu-btn')) return;
    if (isFinePointer()) maximizeApp();
  });

  // System menu
  sysMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSysMenu();
  });
  sysMenuBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!state.sysMenuOpen) openSysMenu({ focus: e.key === 'ArrowDown' ? 'first' : 'last' });
      else moveSysMenuFocus(e.key === 'ArrowDown' ? 'first' : 'last');
    }
  });
  sysMenu.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSysMenuFocus(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSysMenuFocus(-1); }
    else if (e.key === 'Home') { e.preventDefault(); moveSysMenuFocus('first'); }
    else if (e.key === 'End') { e.preventDefault(); moveSysMenuFocus('last'); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSysMenu({ returnFocus: true }); }
    else if (e.key === 'Tab') { closeSysMenu(); }
  });
  sysMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.xp-menu-item');
    if (!item) return;
    const action = item.dataset.menu;
    if (action === 'mode') {
      const mode = item.dataset.mode || 'auto';
      closeSysMenu({ returnFocus: true });
      setMode(mode);
      return;
    }
    closeSysMenu({ returnFocus: true });
    switch (action) {
      case 'copy': copyOutput(); break;
      case 'sendback': sendBack(); break;
      case 'clear': clearInput(); break;
      case 'example': nextExample(); break;
      case 'help': openHelp(); break;
      case 'about': openAbout(); break;
      case 'minimize': minimizeApp(); break;
      case 'maximize': maximizeApp(); break;
      case 'close': doCloseApp(); break;
      default: break;
    }
  });

  // Clicking the visible part of a background window raises it (real XP behaviour)
  appWindow.addEventListener('pointerdown', () => {
    if (state.view !== 'transcoder') setView('transcoder');
  });
  qqWindow.addEventListener('pointerdown', () => {
    if (state.view !== 'qq') setView('qq');
  });
  cmdWindow.addEventListener('pointerdown', () => {
    if (state.view !== 'cmd') setView('cmd');
  });

  // Window buttons: QQ 2008
  qqMinBtn.addEventListener('click', () => minimizeQQ());
  qqMaxBtn.addEventListener('click', () => toggleQQMax());
  qqCloseBtn.addEventListener('click', () => closeQQ());
  qqTitlebar.addEventListener('dblclick', (e) => {
    if (e.target.closest('.window-controls')) return;
    if (isFinePointer()) toggleQQMax();
  });

  // Window buttons: cmd.exe
  cmdMinBtn.addEventListener('click', () => minimizeCmd());
  cmdMaxBtn.addEventListener('click', () => toggleCmdMax());
  cmdCloseBtn.addEventListener('click', () => closeCmd());
  cmdTitlebar.addEventListener('dblclick', (e) => {
    if (e.target.closest('.window-controls')) return;
    if (isFinePointer()) toggleCmdMax();
  });

  // Dragging (wide desktop only; CSS/DOM stays put on phones)
  makeDraggable(appWindow, titlebar);
  makeDraggable(qqWindow, qqTitlebar);
  makeDraggable(cmdWindow, cmdTitlebar);

  // 手机软键盘：进入键盘模式（只显示辅助按钮并按需上移桌面，不改变桌面尺寸和布局）
  document.addEventListener('focusin', (e) => {
    if (e.target === input) enterTypingMode('transcoder');
    else if (e.target === qqInput) enterTypingMode('qq');
    else if (e.target === cmdInput) enterTypingMode('cmd');
  });
  document.addEventListener('focusout', (e) => {
    if (e.target !== input && e.target !== qqInput && e.target !== cmdInput) return;
    if (!state.typing) return;
    setTimeout(() => {
      const active = document.activeElement;
      if (active === input || active === qqInput || active === cmdInput) return;
      exitTypingMode();
    }, 80);
  });

  // 输入框里按回车 / 完成按钮：收起软键盘
  keepInputFocusOnPress(typingDoneBtn);
  typingDoneBtn.addEventListener('click', () => finishTyping());
  keepInputFocusOnPress(typingCopyBtn);
  typingCopyBtn.addEventListener('click', () => { copyOutput(); });
  keepInputFocusOnPress(qqKeyboardDoneBtn);
  qqKeyboardDoneBtn.addEventListener('click', () => finishTyping());
  keepInputFocusOnPress(cmdKeyboardDoneBtn);
  cmdKeyboardDoneBtn.addEventListener('click', () => finishTyping());

  // QQ 2008: chat, QQ Show, nudge
  keepInputFocusOnPress(qqSendBtn);
  qqSendBtn.addEventListener('click', () => sendQQMessage());
  qqNudgeBtn.addEventListener('click', () => nudgeQQ());
  qqShowCard.addEventListener('click', () => openQQShow());
  qqShowCard2.addEventListener('click', () => openQQShow());
  qqLog.addEventListener('click', (e) => {
    const btn = e.target.closest('.qq-msg');
    if (!btn || !qqLog.contains(btn)) return;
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

  // cmd.exe input
  cmdInput.addEventListener('compositionstart', () => { state.cmdComposing = true; });
  cmdInput.addEventListener('compositionend', () => { state.cmdComposing = false; });
  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (e.isComposing || state.cmdComposing || e.keyCode === 229) return;
      e.preventDefault();
      const raw = cmdInput.value;
      cmdInput.value = '';
      runCmd(raw);
      if (state.cmdOpen && !state.cmdMinimized && state.view === 'cmd' && document.activeElement !== cmdInput) {
        focusQuietly(cmdInput);
      }
      cmdScreen.scrollTop = cmdScreen.scrollHeight;
      if (state.typing === 'cmd') scheduleViewportSync();
    } else if (e.key === 'ArrowUp') {
      if (!state.cmdHistory.length) return;
      e.preventDefault();
      if (cmdHistIndex > 0) cmdHistIndex--;
      cmdInput.value = state.cmdHistory[cmdHistIndex] || '';
      try {
        const n = cmdInput.value.length;
        cmdInput.setSelectionRange(n, n);
      } catch (err) { /* ignore */ }
    } else if (e.key === 'ArrowDown') {
      if (!state.cmdHistory.length) return;
      e.preventDefault();
      if (cmdHistIndex < state.cmdHistory.length - 1) cmdHistIndex++;
      else cmdHistIndex = state.cmdHistory.length;
      cmdInput.value = state.cmdHistory[cmdHistIndex] || '';
    } else if (e.key === 'Escape') {
      if (state.typing === 'cmd') {
        e.preventDefault();
        e.stopPropagation();
        finishTyping();
      }
    }
  });
  cmdScreen.addEventListener('click', () => {
    const sel = window.getSelection ? window.getSelection() : null;
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) return;
    if (state.view !== 'cmd' || !state.cmdOpen || state.cmdMinimized) return;
    focusQuietly(cmdInput);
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
  taskCmdBtn.addEventListener('click', () => {
    if (!state.cmdOpen) return;
    if (state.view === 'cmd' && !state.cmdMinimized) minimizeCmd();
    else openCmd();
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
  shortcutCmd.addEventListener('click', () => openCmd());
  shortcutComputer.addEventListener('click', () => openComputer());

  // Start menu actions
  startMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    closeStartMenu();
    handleStartAction(action);
  });

  // Close start menu / system menu when clicking outside
  document.addEventListener('pointerdown', (e) => {
    if (state.sysMenuOpen && !sysMenu.contains(e.target) && !sysMenuBtn.contains(e.target)) {
      closeSysMenu();
    }
    if (state.startOpen && !startMenu.contains(e.target) && !startBtn.contains(e.target)) {
      closeStartMenu();
    }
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
    if (e.key !== 'Escape') return;
    if (currentDialog) {
      if (currentDialog.opts.dismissible !== false) closeDialog();
      return;
    }
    if (state.startOpen) {
      closeStartMenu({ returnFocus: true });
      return;
    }
    if (state.sysMenuOpen) {
      closeSysMenu({ returnFocus: true });
      return;
    }
    if (!powerScreen.hidden && (state.powerState === 'off' || state.powerState === 'standby' || state.powerState === 'shutting')) {
      handlePowerClick();
    }
  });

  // Viewport sync：同时监听 layout resize 和 visualViewport 的 resize/scroll（iOS 键盘会平移视觉视口）
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      updateFullHeight(false);
      scheduleViewportSync();
    });
    window.visualViewport.addEventListener('scroll', scheduleViewportSync);
  }
  window.addEventListener('resize', () => {
    updateFullHeight(false);
    scheduleViewportSync();
    if (window.innerWidth <= 1059) clearAllGeometry();
    if (state.sysMenuOpen) positionSysMenu();
  });
  window.addEventListener('scroll', scheduleViewportSync, { passive: true });
  window.addEventListener('orientationchange', () => {
    scheduleViewportSync();
    startViewportBurst(800);
    setTimeout(() => {
      updateFullHeight(false);
      scheduleViewportSync();
    }, 320);
  });

  /* ------------------------------------------------------------
     Boot
     ------------------------------------------------------------ */

  function prepareExamples() {
    EXAMPLES.forEach((ex) => {
      if (ex.transcript) {
        const normalLines = [];
        const garbleLines = [];
        REF_HEADERS.forEach((h, i) => {
          normalLines.push(h, REF_MSGS[i]);
          garbleLines.push(h, GBKXP.toMojibake(REF_MSGS[i]));
        });
        ex.normal = normalLines.join('\n');
        ex.garble = garbleLines.join('\n');
      } else {
        ex.garble = GBKXP.toMojibake(ex.normal);
      }
      ex.input = ex.start === 'garble' ? ex.garble : ex.normal;
    });
  }

  function init() {
    updateFullHeight(true);
    syncViewport();
    updateClock();
    setInterval(updateClock, 15000);

    prepareExamples();
    initQQ();
    initCmd();
    setMode('auto', { silent: true });
    applyExample(INITIAL_EXAMPLE, { initial: true });
    syncDesktop();
    applyAppMaxState();
    applyQQMaxState();
    applyCmdMaxState();
    updateStatus(state.result);
  }

  init();
})();
