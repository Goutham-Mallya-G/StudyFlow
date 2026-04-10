// popup.js — StudyFlow v4

const COLORS = ['#7c6dfa','#4ecdc4','#ff6b6b','#ffd166','#06d6a0','#f77f00','#a78bfa','#38b2ac','#fc8181','#68d391'];
const DEFAULT_TOPICS = ['DSA','LLD','System Design','OS','DBMS','Networks'];

let state = { topics:[...DEFAULT_TOPICS], selectedTopic:null, filter:'today', chart:'bar' };
let sessions = [];
let timerInterval = null;
let chartInstance = null;
let luffyVisible = true; 

const pad = n => String(n).padStart(2,'0');
const topicColor = t => { const i=state.topics.indexOf(t); return COLORS[i>=0?i%COLORS.length:0]; };
function formatDur(s){ return `${pad(Math.floor(s/3600))}:${pad(Math.floor((s%3600)/60))}:${pad(s%60)}`; }
function fmtShort(s){
  const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60,p=[];
  if(h)p.push(`${h}h`); if(m)p.push(`${m}m`); if(sec||!p.length)p.push(`${sec}s`);
  return p.join(' ');
}
function isToday(ts){ const d=new Date(ts),n=new Date(); return d.getFullYear()===n.getFullYear()&&d.getMonth()===n.getMonth()&&d.getDate()===n.getDate(); }
function isThisWeek(ts){
  const d=new Date(ts); d.setHours(0,0,0,0);
  const now=new Date(); now.setHours(0,0,0,0);
  const day=now.getDay()||7; // Mon=1…Sun=7
  const weekStart=new Date(now); weekStart.setDate(now.getDate()-(day-1));
  const weekEnd=new Date(weekStart); weekEnd.setDate(weekStart.getDate()+6);
  return d>=weekStart && d<=weekEnd;
}
function filteredSessions(){ if(state.filter==='today')return sessions.filter(s=>isToday(s.end)); if(state.filter==='week')return sessions.filter(s=>isThisWeek(s.end)); return sessions; }
function dateKey(ts){ const d=new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function dayLabel(ts){
  if(isToday(ts)) return 'Today';
  const y0=new Date(ts); y0.setHours(0,0,0,0);
  const yest=new Date(); yest.setDate(yest.getDate()-1); yest.setHours(0,0,0,0);
  if(y0.getTime()===yest.getTime()) return 'Yesterday';
  return new Date(ts).toLocaleDateString('en-IN',{month:'short',day:'numeric'});
}

// ── Storage ────────────────────────────────────────────────────
function saveState(){ chrome.storage.local.set({sfTopics:state.topics,sfSelected:state.selectedTopic}); }
function loadAll(cb){
  chrome.storage.local.get(['sfTopics','sfSelected','sessions','sfLuffyVisible'], data=>{
    if(data.sfTopics?.length) state.topics=data.sfTopics;
    if(data.sfSelected) state.selectedTopic=data.sfSelected;
    sessions=data.sessions||[];
    luffyVisible = data.sfLuffyVisible !== false;
    cb();
  });
}

// ── Luffy toggle ───────────────────────────────────────────────
function renderLuffyBtn(){
  const btn=document.getElementById('btn-luffy-toggle');
  const lbl=document.getElementById('luffy-toggle-label');
  if(luffyVisible){
    lbl.textContent='ON';
    btn.style.background='rgba(6,214,160,0.18)';
    btn.style.borderColor='rgba(6,214,160,0.5)';
    btn.style.color='#06d6a0';
    btn.style.opacity='1';
  } else {
    lbl.textContent='OFF';
    btn.style.background='rgba(255,255,255,0.06)';
    btn.style.borderColor='rgba(255,255,255,0.12)';
    btn.style.color='#6b7094';
    btn.style.opacity='0.7';
  }
}
function toggleLuffy(){
  luffyVisible = !luffyVisible;
  chrome.storage.local.set({sfLuffyVisible: luffyVisible});
  // broadcast to all tabs
  chrome.tabs.query({}, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type:'LUFFY_VISIBILITY', visible:luffyVisible }).catch(()=>{});
    });
  });
  renderLuffyBtn();
}

// ── Chips ──────────────────────────────────────────────────────
function renderChips(){
  const el = document.getElementById('chips');
  el.innerHTML = '';

  state.topics.forEach((t,i)=>{
    const sel = state.selectedTopic===t;
    const col = COLORS[i%COLORS.length];

    const chip = document.createElement('div');
    chip.className = `chip${sel?' selected':''}`;
    chip.dataset.topic = t;

    if(sel){
      chip.style.borderColor = col;
      chip.style.color = col;
      chip.style.background = col + '22';
    }

    const text = document.createElement('span');
    text.textContent = t;

    const del = document.createElement('span');
    del.className = 'del';
    del.dataset.del = t;
    del.textContent = '✕';

    chip.appendChild(text);
    chip.appendChild(del);

    chip.addEventListener('click', e=>{
      if(!e.target.classList.contains('del')) selectTopic(t);
    });

    del.addEventListener('click', e=>{
      e.stopPropagation();
      deleteTopic(t);
    });

    el.appendChild(chip);
  });
}
function selectTopic(t){ chrome.storage.local.get('timerRunning',d=>{ if(d.timerRunning)return; state.selectedTopic=t; saveState(); renderChips(); updateTimerLabel(); }); }
function deleteTopic(t){ chrome.storage.local.get('timerRunning',d=>{ if(d.timerRunning&&d.timerTopic===t)return; state.topics=state.topics.filter(x=>x!==t); if(state.selectedTopic===t)state.selectedTopic=null; saveState(); renderChips(); updateTimerLabel(); }); }
function updateTimerLabel(){
  const lbl=document.getElementById('timer-topic-label');
  if(state.selectedTopic){ const col=topicColor(state.selectedTopic); lbl.textContent = state.selectedTopic;
lbl.style.color = col;
lbl.style.fontWeight = '700'; }
  else lbl.textContent='No topic selected';
}
function addTopic(){
  const inp=document.getElementById('new-topic'),val=inp.value.trim();
  if(!val||state.topics.includes(val)){ inp.value=''; return; }
  state.topics.push(val); state.selectedTopic=val; inp.value='';
  saveState(); renderChips(); updateTimerLabel();
}

// ── Timer ──────────────────────────────────────────────────────
function startTimer(){
  if(!state.selectedTopic) return;
  chrome.storage.local.get(['timerPaused','timerElapsed'], data=>{
    chrome.runtime.sendMessage({type:'START_TIMER',topic:state.selectedTopic,elapsed:data.timerPaused?(data.timerElapsed||0):0},()=>{
      startTick(); renderTimerControls(true,false);
      document.getElementById('live-badge').style.display='flex';
    });
  });
}
function pauseTimer(){
  chrome.runtime.sendMessage({type:'PAUSE_TIMER'},()=>{
    clearInterval(timerInterval); renderTimerControls(false,true);
    document.getElementById('status-dot').className='status-dot paused';
    document.getElementById('status-text').textContent='paused';
    document.getElementById('timer-display').className='timer-big paused';
    document.getElementById('live-badge').style.display='none';
  });
}
function stopTimer(){
  chrome.runtime.sendMessage({type:'STOP_TIMER'},res=>{
    clearInterval(timerInterval); sessions=res.sessions||[];
    document.getElementById('timer-display').textContent='00:00:00';
    document.getElementById('timer-display').className='timer-big';
    document.getElementById('live-badge').style.display='none';
    renderTimerControls(false,false); renderTodaySessions();
  });
}
function startTick(){
  clearInterval(timerInterval);
  timerInterval=setInterval(()=>{
    chrome.runtime.sendMessage({type:'GET_TIMER'},data=>{
      if(!data||!data.timerRunning){ clearInterval(timerInterval); return; }
      document.getElementById('timer-display').textContent=formatDur(data.currentElapsed);
    });
  },1000);
}
function renderTimerControls(running,paused){
  const btns=document.getElementById('timer-btns');
  const dot=document.getElementById('status-dot'),txt=document.getElementById('status-text'),disp=document.getElementById('timer-display');
  if(running){
    chrome.storage.local.get('timerTopic',d=>{ txt.textContent=d.timerTopic||'…'; });
    dot.className='status-dot running'; disp.className='timer-big running';
    btns.innerHTML=`<button class="btn-pause">⏸ Pause</button><button class="btn-stop">⏹ Stop</button>`;
    btns.querySelector('.btn-pause').addEventListener('click',pauseTimer);
    btns.querySelector('.btn-stop').addEventListener('click',stopTimer);
  } else if(paused){
    txt.textContent='paused'; dot.className='status-dot paused'; disp.className='timer-big paused';
    btns.innerHTML=`<button class="btn-start">▶ Resume</button><button class="btn-stop">⏹ Save</button>`;
    btns.querySelector('.btn-start').addEventListener('click',startTimer);
    btns.querySelector('.btn-stop').addEventListener('click',stopTimer);
  } else {
    txt.textContent='idle'; dot.className='status-dot'; disp.className='timer-big';
    btns.innerHTML=`<button class="btn-start">▶ Start</button>`;
    btns.querySelector('.btn-start').addEventListener('click',startTimer);
  }
}
function syncTimerState(){
  chrome.runtime.sendMessage({type:'GET_TIMER'},data=>{
    if(!data) return;
    document.getElementById('timer-display').textContent=formatDur(data.currentElapsed);
    if(data.timerRunning){
      const col=topicColor(data.timerTopic);
      const lbl = document.getElementById('timer-topic-label');
lbl.textContent = data.timerTopic;
lbl.style.color = col;
lbl.style.fontWeight = '700';
      document.getElementById('live-badge').style.display='flex';
      renderTimerControls(true,false); startTick();
    } else if(data.timerPaused){ renderTimerControls(false,true); }
    else { renderTimerControls(false,false); updateTimerLabel(); }
  });
}

// ── Sessions ───────────────────────────────────────────────────
function sessionElement(s){
  const col = topicColor(s.topic);
  const ts = new Date(s.end).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});

  const div = document.createElement('div');
  div.className = 'session-item';
  div.dataset.id = s.id;

  const dot = document.createElement('div');
  dot.className = 's-dot';
  dot.style.background = col;

  const topic = document.createElement('div');
  topic.className = 's-topic';
  topic.style.color = col;
  topic.textContent = s.topic;

  const dur = document.createElement('div');
  dur.className = 's-dur';
  dur.textContent = fmtShort(s.duration);

  const time = document.createElement('div');
  time.className = 's-time';
  time.textContent = ts;

  const del = document.createElement('div');
  del.className = 's-del';
  del.dataset.del = s.id;
  del.textContent = '✕';

  div.append(dot, topic, dur, time, del);

  return div;
}
function bindDeleteButtons(container, onDelete){
  container.querySelectorAll('.s-del').forEach(btn=>{
    btn.addEventListener('click',e=>{
      e.stopPropagation();
      sessions=sessions.filter(s=>s.id!==parseInt(btn.dataset.del));
      chrome.storage.local.set({sessions},onDelete);
    });
  });
}
function renderTodaySessions(){
  const el=document.getElementById('today-list');
  const today=sessions.filter(s=>isToday(s.end));
  if(!today.length){ el.innerHTML='<div class="empty">No sessions yet — start your first timer!</div>'; return; }
  el.innerHTML = '';
today.forEach(s => el.appendChild(sessionElement(s)));
  bindDeleteButtons(el,()=>{ renderTodaySessions(); renderAllSessionsTab(); });
}
function renderAllSessionsTab(){
  const el = document.getElementById('all-list');

  if(!sessions.length){
    el.innerHTML = '<div class="empty">No sessions yet.</div>';
    return;
  }

  const groups = {};
  sessions.forEach(s=>{
    const k = dateKey(s.end);
    if(!groups[k]) groups[k] = [];
    groups[k].push(s);
  });

  const keys = Object.keys(groups).sort((a,b)=>b.localeCompare(a));

  el.innerHTML = '';

  keys.forEach(k=>{
    const grp = groups[k];
    const total = grp.reduce((a,s)=>a+s.duration,0);

    const header = document.createElement('div');
    header.className = 'session-group-header';

    const left = document.createElement('span');
    left.textContent = dayLabel(grp[0].end);

    const right = document.createElement('span');
    right.className = 'sg-total';
    right.textContent = fmtShort(total);

    header.append(left, right);
    el.appendChild(header);

    grp.forEach(s=>{
      el.appendChild(sessionElement(s));
    });
  });

  bindDeleteButtons(el,()=>{ renderTodaySessions(); renderAllSessionsTab(); });
}

// ── Report ─────────────────────────────────────────────────────
function renderReport(){
  const data=filteredSessions();
  const totalSecs=data.reduce((a,s)=>a+s.duration,0);
  const topicMap={};
  data.forEach(s=>{ if(!topicMap[s.topic])topicMap[s.topic]={time:0,count:0}; topicMap[s.topic].time+=s.duration; topicMap[s.topic].count++; });
  const sorted=Object.entries(topicMap).sort((a,b)=>b[1].time-a[1].time);
  const topTopic=sorted[0]?sorted[0][0]:'—';
  const avgSess=data.length?Math.floor(totalSecs/data.length):0;
  const totalStr=totalSecs<3600?Math.floor(totalSecs/60)+'m':(totalSecs/3600).toFixed(1)+'h';
  function mkMetric(label, value, sub, valueStyle) {
    const d=document.createElement('div'); d.className='metric';
    const l=document.createElement('div'); l.className='m-label'; l.textContent=label;
    const v=document.createElement('div'); v.className='m-value'; v.textContent=value;
    if(valueStyle) v.style.cssText=valueStyle;
    const s=document.createElement('div'); s.className='m-sub'; s.textContent=sub;
    d.append(l,v,s); return d;
  }
  const mr=document.getElementById('metrics-row'); mr.innerHTML='';
  mr.append(
    mkMetric('Total', totalStr, data.length+' session'+(data.length!==1?'s':'')),
    mkMetric('Top topic', topTopic, sorted[0]?fmtShort(sorted[0][1].time):'—', 'font-size:11px;line-height:1.4;padding-top:4px'),
    mkMetric('Avg', fmtShort(avgSess)||'0s', 'per session', 'font-size:14px;padding-top:2px')
  );
  renderChart(sorted,totalSecs,data);
  renderBreakdown(sorted);
}

// ── Pure-SVG/HTML charts — no CDN dependency ───────────────────
function renderChart(sorted,totalSecs,data){
  const area=document.getElementById('chart-area');
  area.innerHTML='';
  if(state.chart==='bar')       renderBarChart(area,sorted,totalSecs);
  else if(state.chart==='donut')     renderDonutChart(area,sorted,totalSecs);
  else if(state.chart==='histogram') renderHistogram(area,data);
  else if(state.chart==='calendar')  renderCalendar(area);
}

function renderBarChart(area,sorted,totalSecs){
  if(!sorted.length){ area.innerHTML='<div class="empty">No data for this period.</div>'; return; }
  const maxT=sorted[0][1].time;
  const wrap=document.createElement('div'); wrap.className='bar-chart-wrap';
  sorted.forEach(([topic,d])=>{
    const col=topicColor(topic),pct=maxT?Math.round(d.time/maxT*100):0,share=totalSecs?Math.round(d.time/totalSecs*100):0;
    const row=document.createElement('div'); row.className='bar-row';
    const lbl=document.createElement('div'); lbl.className='bar-lbl'; lbl.title=topic; lbl.textContent=topic;
    const track=document.createElement('div'); track.className='bar-track';
    const fill=document.createElement('div'); fill.className='bar-fill';
    fill.style.cssText=`width:${pct}%;background:${col}22;border-left:3px solid ${col}`;
    const val=document.createElement('span'); val.className='bar-val'; val.style.color=col; val.textContent=fmtShort(d.time);
    fill.appendChild(val); track.appendChild(fill);
    const pctEl=document.createElement('div'); pctEl.className='bar-pct'; pctEl.textContent=share+'%';
    row.append(lbl,track,pctEl); wrap.appendChild(row);
  });
  area.appendChild(wrap);
}

// ── SVG Donut chart (no Chart.js) ─────────────────────────────
function renderDonutChart(area, sorted, totalSecs){
  if(!sorted.length){ area.innerHTML='<div class="empty">No data.</div>'; return; }
  const W=260, H=180, cx=W/2, cy=H/2-10, R=70, r=42;
  const total=sorted.reduce((a,[,d])=>a+d.time,0);
  let startAngle=-Math.PI/2;
  let slices='';

  sorted.forEach(([topic,d])=>{
    const frac=d.time/total;
    const angle=frac*2*Math.PI;
    const col=topicColor(topic);

    if(frac>=0.9999){
      // Full circle — SVG arc can't handle start===end, draw as two semicircles
      slices+=`
        <path d="M${cx},${cy-R} A${R},${R} 0 1,1 ${cx-0.001},${cy-R}
                 L${cx-0.001},${cy-r} A${r},${r} 0 1,0 ${cx},${cy-r} Z"
          fill="${col}" opacity="0.85" stroke="#0e0f14" stroke-width="1.5">
          <title>${topic}: ${fmtShort(d.time)} (100%)</title></path>`;
    } else {
      const endAngle=startAngle+angle;
      const large=angle>Math.PI?1:0;
      const x1=cx+R*Math.cos(startAngle), y1=cy+R*Math.sin(startAngle);
      const x2=cx+R*Math.cos(endAngle),   y2=cy+R*Math.sin(endAngle);
      const ix1=cx+r*Math.cos(startAngle),iy1=cy+r*Math.sin(startAngle);
      const ix2=cx+r*Math.cos(endAngle),  iy2=cy+r*Math.sin(endAngle);
      slices+=`<path d="M${ix1},${iy1} L${x1},${y1} A${R},${R} 0 ${large},1 ${x2},${y2} L${ix2},${iy2} A${r},${r} 0 ${large},0 ${ix1},${iy1}Z"
        fill="${col}" opacity="0.85" stroke="#0e0f14" stroke-width="1.5">
        <title>${topic}: ${fmtShort(d.time)} (${Math.round(frac*100)}%)</title></path>`;
      startAngle=endAngle;
    }
  });

  // legend built via DOM below

  const wrap=document.createElement('div');
  wrap.style.cssText='display:flex;flex-direction:column;align-items:center;gap:8px';
  // SVG — all values are computed numbers/colors, no user text
  const svgEl=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svgEl.setAttribute('width',W); svgEl.setAttribute('height',H);
  svgEl.setAttribute('viewBox',`0 0 ${W} ${H}`);
  const parser=new DOMParser(); const svgDoc=parser.parseFromString(`<svg>${slices}</svg>`,'image/svg+xml');
  Array.from(svgDoc.documentElement.childNodes).forEach(node=>svgEl.appendChild(svgEl.ownerDocument.importNode(node,true)));
  // Legend — use DOM
  const legend=document.createElement('div');
  legend.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;width:100%;padding:0 8px';
  sorted.forEach(([topic,d])=>{
    const col=topicColor(topic), share=Math.round(d.time/total*100);
    const item=document.createElement('div'); item.style.cssText='display:flex;align-items:center;gap:5px;font-size:10px';
    const dot=document.createElement('div'); dot.style.cssText=`width:9px;height:9px;border-radius:2px;background:${col};flex-shrink:0`;
    const name=document.createElement('span'); name.style.cssText=`color:${col};font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:80px`; name.textContent=topic;
    const pct=document.createElement('span'); pct.style.cssText='color:#6b7094;margin-left:auto'; pct.textContent=share+'%';
    item.append(dot,name,pct); legend.appendChild(item);
  });
  wrap.append(svgEl,legend); area.appendChild(wrap);
}

// ── SVG Histogram (no Chart.js) ────────────────────────────────
function renderHistogram(area, data){
  if(!data.length){ area.innerHTML='<div class="empty">No data for this period.</div>'; return; }
  const hourMap=Array(24).fill(0);
  data.forEach(s=>{ hourMap[new Date(s.end).getHours()]+=Math.round(s.duration/60); });
  const maxVal=Math.max(1,...hourMap);
  const W=334, H=160, padL=28, padB=18, padT=8, padR=4;
  const chartW=W-padL-padR, chartH=H-padB-padT;
  const barW=chartW/24;

  let bars='', xLabels='', yLabels='';

  // y-axis labels (0, half, max)
  [0, Math.round(maxVal/2), maxVal].forEach(v=>{
    const y=padT+chartH-(v/maxVal)*chartH;
    yLabels+=`<text x="${padL-4}" y="${y+3}" text-anchor="end" fill="#6b7094" font-size="8">${v}</text>
      <line x1="${padL}" y1="${y}" x2="${W-padR}" y2="${y}" stroke="rgba(255,255,255,0.04)"/>`;
  });

  hourMap.forEach((v,i)=>{
    const bh=v>0?(v/maxVal)*chartH:0;
    const x=padL+i*barW+1;
    const y=padT+chartH-bh;
    const col=v>0?'rgba(124,109,250,0.8)':'rgba(255,255,255,0.04)';
    bars+=`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(barW-2).toFixed(1)}" height="${Math.max(bh,1).toFixed(1)}" fill="${col}" rx="2">
      <title>${i===0?'12am':i<12?i+'am':i===12?'12pm':(i-12)+'pm'}: ${v} min</title></rect>`;
    if(i%6===0){
      const lbl=i===0?'12a':i<12?`${i}a`:i===12?'12p':`${i-12}p`;
      xLabels+=`<text x="${(padL+i*barW+barW/2).toFixed(1)}" y="${H-2}" text-anchor="middle" fill="#6b7094" font-size="8">${lbl}</text>`;
    }
  });

  const svgEl=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svgEl.setAttribute('width','100%');
  svgEl.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svgEl.style.overflow='visible';
  const svgContent=yLabels+bars+xLabels+`<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT+chartH}" stroke="rgba(255,255,255,0.08)"/><line x1="${padL}" y1="${padT+chartH}" x2="${W-padR}" y2="${padT+chartH}" stroke="rgba(255,255,255,0.08)"/>`;
  const parser=new DOMParser(); const svgDoc=parser.parseFromString(`<svg>${svgContent}</svg>`,'image/svg+xml');
  Array.from(svgDoc.documentElement.childNodes).forEach(node=>svgEl.appendChild(svgEl.ownerDocument.importNode(node,true)));
  area.appendChild(svgEl);
}

// ── Calendar heatmap ───────────────────────────────────────────
function renderCalendar(area){
  const dayMap={};
  sessions.forEach(s=>{
    const k=dateKey(s.end);
    if(!dayMap[k]) dayMap[k]={mins:0,sessions:0,topics:{}};
    dayMap[k].mins+=Math.round(s.duration/60);
    dayMap[k].sessions++;
    dayMap[k].topics[s.topic]=(dayMap[k].topics[s.topic]||0)+Math.round(s.duration/60);
  });
  const maxMins=Math.max(1,...Object.values(dayMap).map(d=>d.mins));
  const todayD=new Date(); todayD.setHours(0,0,0,0);
  const todayKey=dateKey(todayD.getTime());
  const start=new Date(todayD); start.setDate(todayD.getDate()-104);
  start.setDate(start.getDate()-start.getDay());

  area.innerHTML=''; // clear
  const calWrap=document.createElement('div'); calWrap.style.position='relative';

  const calTitle=document.createElement('div');
  calTitle.style.cssText='font-size:10px;font-weight:700;letter-spacing:1.2px;color:var(--muted);margin-bottom:10px';
  calTitle.textContent='ACTIVITY — ALL TIME';
  calWrap.appendChild(calTitle);

  const scrollWrap=document.createElement('div'); scrollWrap.className='cal-wrap';
  const flex=document.createElement('div'); flex.style.cssText='display:flex;gap:2px';

  // day-of-week labels column
  const labCol=document.createElement('div'); labCol.style.cssText='display:flex;flex-direction:column;gap:2px;margin-right:3px';
  ['S','M','T','W','T','F','S'].forEach((l,i)=>{
    const c=document.createElement('div');
    c.style.cssText='width:11px;height:11px;font-size:8px;color:var(--muted);display:flex;align-items:center;justify-content:center';
    c.textContent=i%2===1?l:'';
    labCol.appendChild(c);
  });
  flex.appendChild(labCol);

  // calendar columns
  let cur2=new Date(start);
  while(dateKey(cur2.getTime())<=todayKey){
    const col=document.createElement('div'); col.className='cal-col';
    for(let r=0;r<7;r++){
      const k=dateKey(cur2.getTime());
      const d=dayMap[k];
      const intensity=d?Math.min(5,Math.ceil((d.mins/maxMins)*5)):0;
      const cell=document.createElement('div');
      cell.className='cal-day'+(intensity>0?` h${intensity}`:'');
      cell.dataset.date=k;
      cell.dataset.mins=d?d.mins:0;
      cell.dataset.sess=d?d.sessions:0;
      cell.dataset.topics=d?encodeURIComponent(Object.entries(d.topics).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([t,m])=>`${t}: ${m}m`).join('\n')):'';
      col.appendChild(cell);
      cur2.setDate(cur2.getDate()+1);
      if(dateKey(cur2.getTime())>todayKey&&r<6) break;
    }
    flex.appendChild(col);
    if(dateKey(cur2.getTime())>todayKey) break;
  }
  scrollWrap.appendChild(flex); calWrap.appendChild(scrollWrap);

  // legend
  const lgd=document.createElement('div'); lgd.style.cssText='display:flex;align-items:center;gap:4px;margin-top:8px;justify-content:flex-end';
  const less=document.createElement('span'); less.style.cssText='font-size:9px;color:var(--muted)'; less.textContent='Less';
  lgd.appendChild(less);
  [0,1,2,3,4,5].forEach(i=>{ const b=document.createElement('div'); b.style.cssText=`width:9px;height:9px;border-radius:2px;background:${i===0?'var(--surface3)':`rgba(124,109,250,${0.18+i*0.16})`}`; lgd.appendChild(b); });
  const more=document.createElement('span'); more.style.cssText='font-size:9px;color:var(--muted)'; more.textContent='More';
  lgd.appendChild(more); calWrap.appendChild(lgd);

  // tooltip
  const tip=document.createElement('div'); tip.id='sf-cal-tip'; tip.className='cal-tip';
  calWrap.appendChild(tip); area.appendChild(calWrap);

  area.querySelectorAll('.cal-day').forEach(el=>{
    el.addEventListener('mouseenter',()=>{
      const mins=parseInt(el.dataset.mins)||0; if(!mins){ tip.style.display='none'; return; }
      const sess=parseInt(el.dataset.sess)||0;
      const topics=decodeURIComponent(el.dataset.topics||'');
      tip.innerHTML=''; // safe — we build via DOM below
      const dateDiv=document.createElement('div'); dateDiv.style.fontWeight='700'; dateDiv.style.marginBottom='2px'; dateDiv.textContent=el.dataset.date;
      const statDiv=document.createElement('div'); statDiv.style.color='var(--accent4)'; statDiv.textContent=`${mins} min · ${sess} session${sess!==1?'s':''}`;
      tip.append(dateDiv,statDiv);
      if(topics){ const td=document.createElement('div'); td.style.cssText='color:var(--muted);margin-top:4px;font-size:10px;white-space:pre-wrap'; td.textContent=topics; tip.appendChild(td); }
      const er=el.getBoundingClientRect();
      tip.style.display='block';
      const tw=tip.offsetWidth||160;
      let left=er.left+er.width/2-tw/2;
      let top=er.top-tip.offsetHeight-8;
      left=Math.max(8,Math.min(window.innerWidth-tw-8,left));
      if(top<8) top=er.bottom+8;
      tip.style.left=left+'px'; tip.style.top=top+'px';
    });
    el.addEventListener('mouseleave',()=>{ tip.style.display='none'; });
  });
}

function renderBreakdown(sorted){
  const tbody=document.getElementById('breakdown-body');
  tbody.innerHTML='';
  if(!sorted.length){
    const tr=document.createElement('tr'); const td=document.createElement('td');
    td.colSpan=4; td.className='empty'; td.textContent='No sessions.'; tr.appendChild(td); tbody.appendChild(tr); return;
  }
  sorted.forEach(([topic,d])=>{
    const col=topicColor(topic), avg=Math.floor(d.time/d.count);
    const tr=document.createElement('tr');
    // Topic cell
    const td1=document.createElement('td');
    const wrap=document.createElement('span'); wrap.style.cssText='display:inline-flex;align-items:center;gap:5px;max-width:90px;overflow:hidden';
    const dot=document.createElement('span'); dot.style.cssText=`width:7px;height:7px;border-radius:50%;background:${col};flex-shrink:0;display:inline-block`;
    const name=document.createElement('span'); name.style.cssText=`font-weight:700;color:${col};overflow:hidden;text-overflow:ellipsis;white-space:nowrap`; name.textContent=topic;
    wrap.append(dot,name); td1.appendChild(wrap);
    // Count cell
    const td2=document.createElement('td'); td2.style.color='var(--muted)'; td2.textContent=d.count;
    // Total cell
    const td3=document.createElement('td'); td3.style.cssText=`font-family:var(--mono);color:${col}`; td3.textContent=fmtShort(d.time);
    // Avg cell
    const td4=document.createElement('td'); td4.style.cssText='font-family:var(--mono);color:var(--muted)'; td4.textContent=fmtShort(avg);
    tr.append(td1,td2,td3,td4); tbody.appendChild(tr);
  });
}

// ── Import ─────────────────────────────────────────────────────
function importData(jsonStr){
  let parsed; try{ parsed=JSON.parse(jsonStr); }catch(e){ setImportMsg('Invalid JSON!','var(--accent3)'); return; }
  chrome.storage.local.get(['sessions','sfTopics'],existing=>{
    const existingIds=new Set((existing.sessions||[]).map(s=>s.id));
    const incoming=(parsed.sessions||[]).filter(s=>!existingIds.has(s.id));
    const merged=[...(existing.sessions||[]),...incoming].sort((a,b)=>b.end-a.end);
    const allTopics=[...new Set([...(existing.sfTopics||state.topics),...(parsed.sfTopics||[])])];
    chrome.storage.local.set({sessions:merged,sfTopics:allTopics},()=>{
      sessions=merged; state.topics=allTopics;
      renderChips(); renderTodaySessions();
      setImportMsg(`✓ Merged ${incoming.length} new sessions. Total: ${merged.length}`,'var(--green)');
    });
  });
}
function setImportMsg(txt,col){ const m=document.getElementById('import-msg'); m.textContent=txt; m.style.color=col; }

// ── Nav ────────────────────────────────────────────────────────
function showTab(name){
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('tab-'+name).classList.add('active');
  document.querySelector(`[data-tab="${name}"]`).classList.add('active');
  if(name==='sessions') renderAllSessionsTab();
  if(name==='report')   renderReport();
}

// ── Init ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded',()=>{
  loadAll(()=>{
    renderChips(); renderTodaySessions(); syncTimerState(); renderLuffyBtn();
  });
  document.querySelectorAll('.nav-btn').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));
  document.getElementById('btn-add-topic').addEventListener('click',addTopic);
  document.getElementById('new-topic').addEventListener('keydown',e=>{ if(e.key==='Enter')addTopic(); });
  document.querySelectorAll('.filter-btn').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('.filter-btn').forEach(x=>x.classList.remove('active'));
    b.classList.add('active'); state.filter=b.dataset.filter; renderReport();
  }));
  document.querySelectorAll('.chart-btn').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('.chart-btn').forEach(x=>x.classList.remove('active'));
    b.classList.add('active'); state.chart=b.dataset.chart; renderReport();
  }));
  document.getElementById('btn-luffy-toggle').addEventListener('click', toggleLuffy);
  document.getElementById('btn-settings').addEventListener('click',()=>{ document.getElementById('modal-backdrop').style.display='flex'; });
  document.getElementById('btn-close-modal').addEventListener('click',()=>{ document.getElementById('modal-backdrop').style.display='none'; });
  document.getElementById('modal-backdrop').addEventListener('click',e=>{ if(e.target===document.getElementById('modal-backdrop')) document.getElementById('modal-backdrop').style.display='none'; });
  document.getElementById('btn-import-open').addEventListener('click',()=>{ const ia=document.getElementById('import-area'); ia.style.display=ia.style.display==='none'?'block':'none'; });
  document.getElementById('btn-import-confirm').addEventListener('click',()=>{ importData(document.getElementById('import-json').value); });
});
