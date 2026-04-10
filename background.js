// background.js — StudyFlow v4

// ── Broadcast current timer state to all tabs ─────────────────
function broadcastTimerState() {
  chrome.storage.local.get(
    ['timerRunning','timerPaused','timerStart','timerElapsed','timerTopic'],
    data => {
      let elapsed = data.timerElapsed || 0;
      if (data.timerRunning && data.timerStart) {
        elapsed += Math.floor((Date.now() - data.timerStart) / 1000);
      }
      const msg = {
        type:    'TIMER_STATE',
        running: !!data.timerRunning,
        paused:  !!data.timerPaused,
        topic:   data.timerTopic || null,
        elapsed
      };
      chrome.tabs.query({}, tabs => {
        tabs.forEach(tab => {
          chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
        });
      });
    }
  );
}

// ── Alarm-based 1-second tick (replaces popup setInterval) ────
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'sf-tick') {
    chrome.storage.local.get(['timerRunning'], data => {
      if (data.timerRunning) broadcastTimerState();
    });
  }
});

function startAlarm() {
  chrome.alarms.create('sf-tick', { periodInMinutes: 1/60 });
}
function stopAlarm() {
  chrome.alarms.clear('sf-tick');
}

// ── Message handler ───────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

  if (msg.type === 'START_TIMER') {
    chrome.storage.local.set({
      timerRunning: true,
      timerStart:   Date.now(),
      timerTopic:   msg.topic,
      timerElapsed: msg.elapsed || 0,
      timerPaused:  false
    }, () => {
      startAlarm();
      broadcastTimerState();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'PAUSE_TIMER') {
    chrome.storage.local.get(['timerStart','timerElapsed'], data => {
      const extra = data.timerStart ? Math.floor((Date.now() - data.timerStart) / 1000) : 0;
      chrome.storage.local.set({
        timerRunning: false,
        timerPaused:  true,
        timerElapsed: (data.timerElapsed || 0) + extra
      }, () => {
        stopAlarm();
        broadcastTimerState();
        sendResponse({ ok: true });
      });
    });
    return true;
  }

  if (msg.type === 'STOP_TIMER') {
    chrome.storage.local.get(
      ['timerStart','timerElapsed','timerTopic','timerRunning','sessions'],
      data => {
        let elapsed = data.timerElapsed || 0;
        if (data.timerRunning && data.timerStart) {
          elapsed += Math.floor((Date.now() - data.timerStart) / 1000);
        }
        const sessions = data.sessions || [];
        if (elapsed >= 5) {
          sessions.unshift({ id: Date.now(), topic: data.timerTopic, duration: elapsed, end: Date.now() });
        }
        chrome.storage.local.set({
          timerRunning: false, timerPaused: false,
          timerStart: null, timerElapsed: 0, timerTopic: null, sessions
        }, () => {
          stopAlarm();
          broadcastTimerState();
          sendResponse({ ok: true, elapsed, sessions });
        });
      }
    );
    return true;
  }

  if (msg.type === 'GET_TIMER') {
    chrome.storage.local.get(
      ['timerRunning','timerPaused','timerStart','timerElapsed','timerTopic'],
      data => {
        let elapsed = data.timerElapsed || 0;
        if (data.timerRunning && data.timerStart) {
          elapsed += Math.floor((Date.now() - data.timerStart) / 1000);
        }
        sendResponse({ ...data, currentElapsed: elapsed });
      }
    );
    return true;
  }

  if (msg.type === 'LUFFY_POSITION') {
    // Relay position to all tabs so they sync immediately — no refresh needed
    chrome.tabs.query({}, tabs => {
      tabs.forEach(tab => {
        if (tab.id !== sender.tab?.id) {
          chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
        }
      });
    });
    return false;
  }

  if (msg.type === 'GET_LUFFY_VISIBILITY') {
    chrome.storage.local.get(['sfLuffyVisible'], data => {
      sendResponse({ visible: data.sfLuffyVisible !== false });
    });
    return true;
  }

  if (msg.type === 'GET_TOPICS') {
    chrome.storage.local.get(['sfTopics'], data => {
      sendResponse({ topics: data.sfTopics || ['DSA','LLD','System Design','OS','DBMS','Networks'] });
    });
    return true;
  }
});

// ── On install / startup: re-arm alarm if timer was running ───
// ── Inject content script into all already-open tabs ─────────
// This means Luffy appears on existing tabs immediately without refresh.
function injectIntoAllTabs() {
  chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }, tabs => {
    tabs.forEach(tab => {
      // MV2-compatible injection; guard at top of content.js prevents double-injection
      chrome.tabs.executeScript(tab.id, { file: 'content.js' }, () => { chrome.runtime.lastError; });
      chrome.tabs.insertCSS(tab.id, { file: 'content.css' }, () => { chrome.runtime.lastError; });
    });
  });
}

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(['timerRunning'], data => {
    if (data.timerRunning) startAlarm();
  });
  injectIntoAllTabs();
});
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['timerRunning'], data => {
    if (data.timerRunning) startAlarm();
  });
  injectIntoAllTabs();
});

// ── Re-inject when a tab navigates to a new page ─────────────
// Handles SPA navigations and new page loads on already-open tabs.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url &&
      (tab.url.startsWith('http://') || tab.url.startsWith('https://'))) {
    chrome.tabs.executeScript(tabId, { file: 'content.js' }, () => { chrome.runtime.lastError; });
    chrome.tabs.insertCSS(tabId, { file: 'content.css' }, () => { chrome.runtime.lastError; });
  }
});
