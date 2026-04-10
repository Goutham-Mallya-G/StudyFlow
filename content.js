// content.js — StudyFlow v4

(function () {
  if (document.getElementById('sf-luffy-root')) return;

  const COLORS = ['#7c6dfa','#4ecdc4','#ff6b6b','#ffd166','#06d6a0','#f77f00','#a78bfa','#38b2ac','#fc8181','#68d391'];
  const DEFAULT_TOPICS = ['DSA','LLD','System Design','OS','DBMS','Networks'];
  const QUOTES = [
    "I'm gonna be King of the Pirates!",
    "Gomu Gomu no... PISTOL! 💥",
    "I never go back on my word!",
    "Shanks... I'll surpass you someday!",
    "Bring it on!! 🏴‍☠️",
    "I don't wanna conquer anything.",
    "This is MY crew!",
    "People's dreams... never die!",
    "So what!? I'm still gonna be King!!",
    "I'd rather die than betray my friends.",
    "GEAR SECOND!! 🔥",
    "Meat!! I want meat! 🍖",
    "Stop studying and eat something!!",
    "You're doing amazing! Keep going! 💪",
    "Even if I lose... I'm not giving up!",
    "Set sail! There's adventure ahead! 🌊"
  ];

  let quoteIdx     = Math.floor(Math.random() * QUOTES.length);
  let timerState   = { running: false, paused: false, topic: null, elapsed: 0 };
  let topics       = [...DEFAULT_TOPICS];
  let tickInterval = null;
  let bubbleTimer  = null;
  let dragMoved    = false;
  let dragOffX = 0, dragOffY = 0;
  let topicDropOpen = false;
  let posLeft = null, posTop = null; // null = use default corner
  let luffyVisible = true;

  // ── Build DOM ─────────────────────────────────────────────────
  const root = document.createElement('div');
  root.id = 'sf-luffy-root';
  root.innerHTML = `
    <div id="sf-luffy-body">
      <div id="sf-luffy-panel">
        <div id="sf-luffy-timer-row">
          <div id="sf-luffy-bubble" class="sf-hidden"></div>
          <div id="sf-luffy-timer" class="sf-hidden">00:00:00</div>
          <div id="sf-luffy-topic-display" class="sf-hidden"></div>
        </div>
      </div>
      <div id="sf-topic-dropdown" class="sf-hidden"></div>
      <div id="sf-luffy-figure">
        <svg id="sf-luffy-svg" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="40" cy="26" rx="22" ry="6" fill="#F5C842" stroke="#8B6914" stroke-width="1.5"/>
          <ellipse cx="40" cy="24" rx="13" ry="9" fill="#F5C842" stroke="#8B6914" stroke-width="1.5"/>
          <rect x="18" y="23.5" width="44" height="4" rx="2" fill="#CC3333"/>
          <circle cx="40" cy="38" r="13" fill="#F9C97C" stroke="#C8874A" stroke-width="1.2"/>
          <circle cx="35.5" cy="36" r="2.8" fill="#1a1a2e"/>
          <circle cx="44.5" cy="36" r="2.8" fill="#1a1a2e"/>
          <circle cx="36.5" cy="35" r="0.9" fill="white"/>
          <circle cx="45.5" cy="35" r="0.9" fill="white"/>
          <line x1="33" y1="39" x2="35.5" y2="41.5" stroke="#CC3333" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M33 42 Q40 50 47 42" fill="none" stroke="#7B3F00" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M34.5 42.5 Q40 49 45.5 42.5" fill="white"/>
          <circle cx="27" cy="38" r="3.2" fill="#F9C97C" stroke="#C8874A" stroke-width="1"/>
          <circle cx="53" cy="38" r="3.2" fill="#F9C97C" stroke="#C8874A" stroke-width="1"/>
          <rect x="29" y="50" width="22" height="17" rx="4" fill="#CC3333"/>
          <rect x="16" y="50" width="14" height="7" rx="3.5" fill="#F9C97C" stroke="#C8874A" stroke-width="1"/>
          <rect x="50" y="50" width="14" height="7" rx="3.5" fill="#F9C97C" stroke="#C8874A" stroke-width="1"/>
          <circle cx="20" cy="61" r="5.5" fill="#F9C97C" stroke="#C8874A" stroke-width="1"/>
          <circle cx="60" cy="61" r="5.5" fill="#F9C97C" stroke="#C8874A" stroke-width="1"/>
          <rect x="29" y="64" width="22" height="11" rx="3" fill="#4A90D9"/>
        </svg>
        <div id="sf-luffy-controls">
          <button class="sf-ctrl-btn sf-green"  id="sf-btn-start" title="Start">▶</button>
          <button class="sf-ctrl-btn sf-yellow" id="sf-btn-pause" title="Pause">⏸</button>
          <button class="sf-ctrl-btn sf-red"    id="sf-btn-stop"  title="Stop">⏹</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const $         = id => document.getElementById(id);
  const bubble    = $('sf-luffy-bubble');
  const timerEl   = $('sf-luffy-timer');
  const timerRow  = $('sf-luffy-timer-row');
  const topicDisp = $('sf-luffy-topic-display');
  const dropdown  = $('sf-topic-dropdown');
  const btnStart  = $('sf-btn-start');
  const btnPause  = $('sf-btn-pause');
  const btnStop   = $('sf-btn-stop');
  const luffySvg  = $('sf-luffy-svg');

  // ── Helpers ───────────────────────────────────────────────────
  const pad = n => String(n).padStart(2,'0');
  function fmtTime(s) {
    return `${pad(Math.floor(s/3600))}:${pad(Math.floor((s%3600)/60))}:${pad(s%60)}`;
  }
  function topicColor(t) {
    const i = topics.indexOf(t);
    return COLORS[i >= 0 ? i % COLORS.length : 0];
  }

  // ── Speech bubble — overlays timer display ───────────────────
  function say(msg, duration=3200) {
    bubble.textContent = msg;
    bubble.classList.remove('sf-hidden');
    // hide only the timer & topic pill, not the row (which contains the bubble)
    timerEl.style.visibility = 'hidden';
    topicDisp.style.visibility = 'hidden';
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.add('sf-hidden');
      timerEl.style.visibility = '';
      topicDisp.style.visibility = '';
    }, duration);
  }
  function nextQuote() {
    say(QUOTES[quoteIdx % QUOTES.length]);
    quoteIdx++;
  }

  // ── Tab title ─────────────────────────────────────────────────
  let origTitle = '';
  function setTabTitle(e) { /* tab title unchanged intentionally */ }
  function resetTabTitle() { /* nothing to reset */ }

  // ── Position ──────────────────────────────────────────────────
  function applyPosition() {
    if (posLeft !== null && posTop !== null) {
      // Use actual rendered size so Luffy is never cut off at bottom
      const w = root.offsetWidth  || 80;
      const h = root.offsetHeight || 120;
      const maxL = window.innerWidth  - w - 8;
      const maxT = window.innerHeight - h - 8;
      posLeft = Math.max(8, Math.min(maxL, posLeft));
      posTop  = Math.max(8, Math.min(maxT, posTop));
      root.style.right  = 'auto';
      root.style.bottom = 'auto';
      root.style.left   = posLeft + 'px';
      root.style.top    = posTop  + 'px';
    } else {
      // Default: bottom-right corner — widget grows upward, never off-screen
      root.style.left   = 'auto';
      root.style.top    = 'auto';
      root.style.right  = '16px';
      root.style.bottom = '16px';
    }
  }
  function savePosition() {
    chrome.storage.local.set({ sfLuffyLeft: posLeft, sfLuffyTop: posTop });
    // Broadcast to all other tabs instantly — no refresh needed
    chrome.runtime.sendMessage({ type: 'LUFFY_POSITION', left: posLeft, top: posTop }).catch(()=>{});
  }

  // ── Resilient sendMessage (retries once if SW was inactive) ──
  function sendMsg(msg, cb) {
    try {
      chrome.runtime.sendMessage(msg, res => {
        if (chrome.runtime.lastError) {
          setTimeout(() => {
            try {
              chrome.runtime.sendMessage(msg, res2 => {
                if (chrome.runtime.lastError) return;
                if (cb) cb(res2);
              });
            } catch(e) {}
          }, 200);
        } else {
          if (cb) cb(res);
        }
      });
    } catch(e) {}
  }

  // ── Visibility (show/hide toggle from popup) ──────────────────
  function applyVisibility() {
    if (luffyVisible) {
      root.classList.remove('sf-hidden-luffy');
    } else {
      root.classList.add('sf-hidden-luffy');
    }
  }

  // ── Render timer state ────────────────────────────────────────
  function applyState() {
    const { running, paused, topic, elapsed } = timerState;

    // State class — drives opacity via CSS
    // Keep sf-running for bounce animation; visibility handled by CSS hover opacity
    root.className = (running ? 'sf-running' : '') + (luffyVisible ? '' : ' sf-hidden-luffy');

    // Timer display
    if (running || paused) {
      timerEl.textContent = fmtTime(elapsed);
      timerEl.classList.remove('sf-hidden');
      if (running) setTabTitle(elapsed);
    } else {
      timerEl.classList.add('sf-hidden');
      resetTabTitle();
    }

    // Topic badge
    if (topic && (running || paused)) {
      const col = topicColor(topic);
      topicDisp.textContent = topic;
      topicDisp.style.color = col;
      topicDisp.style.borderColor = col + '55';
      topicDisp.classList.remove('sf-hidden');
    } else {
      topicDisp.classList.add('sf-hidden');
    }

    // Buttons
    btnStart.style.display = (!running) ? 'flex' : 'none';
    btnPause.style.display = running    ? 'flex' : 'none';
    btnStop.style.display  = (running || paused) ? 'flex' : 'none';
    btnStart.title = paused ? 'Resume' : 'Start';
  }

  // ── Local tick ────────────────────────────────────────────────
  function startLocalTick() {
    clearInterval(tickInterval);
    tickInterval = setInterval(() => {
      if (!timerState.running) return;
      timerState.elapsed++;
      timerEl.textContent = fmtTime(timerState.elapsed);
      setTabTitle(timerState.elapsed);
    }, 1000);
  }
  function stopLocalTick() { clearInterval(tickInterval); }

  // ── Topic dropdown ────────────────────────────────────────────
  function buildDropdown() {
    dropdown.innerHTML = '';

topics.forEach((t,i)=>{
  const col = COLORS[i % COLORS.length];

  const item = document.createElement('div');
  item.className = 'sf-topic-item';
  item.dataset.topic = t;
  item.style.borderLeft = `3px solid ${col}`;
  item.textContent = t;

  item.addEventListener('click', e=>{
    e.stopPropagation();
    dropdown.classList.add('sf-hidden');
    topicDropOpen = false;

    sendMsg({ type:'START_TIMER', topic:t, elapsed:0 }, () => {
      timerState = { running:true, paused:false, topic:t, elapsed:0 };
      applyState();
      startLocalTick();
      say(`Gomu Gomu!! Let's crush ${t}! 💪`);
    });
  });

  dropdown.appendChild(item);
  });
  }  // ← closes buildDropdown

  function toggleDropdown() {
    topicDropOpen = !topicDropOpen;
    if (topicDropOpen) { buildDropdown(); dropdown.classList.remove('sf-hidden'); }
    else               { dropdown.classList.add('sf-hidden'); }
  }

  // ── Button handlers ───────────────────────────────────────────
  btnStart.addEventListener('click', e => {
    e.stopPropagation();
    if (timerState.paused) {
      sendMsg({ type:'START_TIMER', topic:timerState.topic, elapsed:timerState.elapsed }, () => {
        timerState.running = true; timerState.paused = false;
        applyState(); startLocalTick(); say("Back to it! 🔥");
      });
    } else { toggleDropdown(); }
  });
  btnPause.addEventListener('click', e => {
    e.stopPropagation();
    sendMsg({ type:'PAUSE_TIMER' }, () => {
      timerState.running = false; timerState.paused = true;
      stopLocalTick(); applyState(); say("Taking a breather~");
    });
  });
  btnStop.addEventListener('click', e => {
    e.stopPropagation();
    sendMsg({ type:'STOP_TIMER' }, () => {
      timerState = { running:false, paused:false, topic:null, elapsed:0 };
      stopLocalTick(); applyState(); say("Session saved! 🏴‍☠️");
      resetTabTitle();
    });
  });

  luffySvg.addEventListener('click', e => {
    e.stopPropagation();
    if (!dragMoved) nextQuote();
  });
  luffySvg.addEventListener('dblclick', e => {
    e.stopPropagation();
    posLeft = null; posTop = null;
    savePosition(); applyPosition();
  });

  document.addEventListener('click', e => {
    if (!root.contains(e.target)) { dropdown.classList.add('sf-hidden'); topicDropOpen = false; }
  });

  // ── Dragging — always draggable ───────────────────────────────
  root.addEventListener('mousedown', e => {
    if (e.target.closest('.sf-ctrl-btn') || e.target.closest('.sf-topic-item')) return;
    dragMoved = false;
    const rect = root.getBoundingClientRect();
    dragOffX = e.clientX - rect.left;
    dragOffY = e.clientY - rect.top;

    function onMove(ev) {
      dragMoved = true;
      let nl = ev.clientX - dragOffX;
      let nt = ev.clientY - dragOffY;
      // clamp inside viewport
      nl = Math.max(0, Math.min(window.innerWidth  - root.offsetWidth,  nl));
      nt = Math.max(0, Math.min(window.innerHeight - root.offsetHeight, nt));
      posLeft = nl; posTop = nt;
      root.style.right = 'auto'; root.style.bottom = 'auto';
      root.style.left = nl + 'px'; root.style.top = nt + 'px';
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (dragMoved) savePosition();
      setTimeout(() => { dragMoved = false; }, 50);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // ── Background messages ───────────────────────────────────────
  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === 'TIMER_STATE') {
      timerState = { running:msg.running, paused:msg.paused, topic:msg.topic, elapsed:msg.elapsed };
      applyState();
      if (msg.running) startLocalTick(); else stopLocalTick();
    }
    if (msg.type === 'LUFFY_VISIBILITY') {
      luffyVisible = msg.visible;
      chrome.storage.local.set({ sfLuffyVisible: luffyVisible });
      applyVisibility();
    }
    // Position broadcast — sync all tabs instantly without refresh
    if (msg.type === 'LUFFY_POSITION') {
      posLeft = msg.left; posTop = msg.top;
      applyPosition();
    }
  });

  // Re-clamp on resize so Luffy never goes off-screen
  window.addEventListener('resize', () => {
    if (posLeft !== null) applyPosition();
  });

  // ── Init ──────────────────────────────────────────────────────
  chrome.storage.local.get(['sfLuffyLeft','sfLuffyTop','sfLuffyVisible','sfTopics'], data => {
    if (data.sfLuffyLeft != null) { posLeft = data.sfLuffyLeft; posTop = data.sfLuffyTop; }
    luffyVisible = data.sfLuffyVisible !== false; // default true
    if (data.sfTopics?.length) topics = data.sfTopics;
    applyPosition();
    applyVisibility();

    sendMsg({ type:'GET_TIMER' }, d => {
      if (!d) return;
      timerState = {
        running: !!d.timerRunning, paused: !!d.timerPaused,
        topic: d.timerTopic || null, elapsed: d.currentElapsed || 0
      };
      applyState();
      if (timerState.running) startLocalTick();
    });
  });

})();
