// =========================================================
// VETi 추가 기능 2 (care-extras.js)
// 1) 케어 알림: 예방접종·약 먹는 시간·재방문일을 등록하면 시간에 맞춰 알려 줌
//    + 폰 캘린더에 넣기(.ics) → 앱이 꺼져 있어도 폰이 알람을 울려 줌
// 2) 위험도가 높을 때(3·4단계): 가장 가까운 24시 병원 큰 버튼 + "AI는 진단이 아니에요" 안내
// 3) 처음 쓰는 사람용 시작 가이드 3단계 (반려동물 등록 → 알림 등록 → 응급처치 가이드)
// 4) 인터넷 없이도 보는 응급처치 가이드 (서비스 워커가 이 파일을 저장해 둠)
// 5) 라이트·다크 모드: 휴대폰 설정을 자동으로 따라가고, 마이페이지에서 직접 고를 수도 있음
//
// index.html 에서 care-plus.js 다음에 불러와요. 다른 파일의 함수는 고치지 않고
// go(), renderTriageResult(), renderPetList() 를 감싸서 필요한 내용을 덧붙여요.
// 인터넷이 끊겨 Supabase 가 없어도 이 파일의 기능은 동작하도록 만들었어요.
// =========================================================
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = (msg) => { if (typeof toast === 'function') toast(msg); };
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const DAY = 86400000;
  const store = {
    get(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 공간 없음 */ } },
  };
  const curPet = () => { try { return (typeof currentPet !== 'undefined' && currentPet) ? currentPet : null; } catch (e) { return null; } };
  const allPets = () => { try { return (typeof myPets !== 'undefined' && Array.isArray(myPets)) ? myPets : []; } catch (e) { return []; } };
  const activeScreen = () => (document.querySelector('.screen.active') || {}).dataset?.s;

  // 화면(.screen) 하나를 새로 만들어 앱 안에 붙이는 도우미
  function makeScreen(id, title, bodyHtml) {
    if (document.querySelector(`[data-s="${id}"]`)) return;
    const s = document.createElement('div');
    s.className = 'screen';
    s.dataset.s = id;
    s.innerHTML = `
      <div class="topbar">
        <div class="topbar-back" onclick="VX.back()">‹ 뒤로</div>
        <div class="topbar-title">${title}</div>
        <div style="min-width:40px;"></div>
      </div>
      <div class="scroll" id="vx-${id}-body">${bodyHtml || ''}</div>`;
    const app = $('app') || document.body;
    const toastEl = $('toast');
    if (toastEl && toastEl.parentNode === app) app.insertBefore(s, toastEl); else app.appendChild(s);
  }

  function openSheet(html, id = 'vx-sheet') {
    closeSheet(id);
    const bg = document.createElement('div');
    bg.className = 'vx-sheet-bg';
    bg.id = id;
    bg.onclick = (e) => { if (e.target === bg) closeSheet(id); };
    bg.innerHTML = `<div class="vx-sheet">${html}</div>`;
    document.body.appendChild(bg);
    return bg;
  }
  function closeSheet(id = 'vx-sheet') { const el = $(id); if (el) el.remove(); }


  // =========================================================
  // 5. 라이트·다크 모드
  // =========================================================
  const THEME_KEY = 'veti-theme'; // 'auto' | 'light' | 'dark'
  const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function themeMode() { const m = localStorage.getItem(THEME_KEY); return (m === 'light' || m === 'dark') ? m : 'auto'; }
  function applyTheme() {
    const mode = themeMode();
    const dark = mode === 'dark' || (mode === 'auto' && darkMq && darkMq.matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', dark ? '#111114' : '#F2F4F6'));
    const bar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (bar) bar.setAttribute('content', dark ? 'black' : 'default');
    document.querySelectorAll('.vx-theme-seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    const hint = $('vx-theme-hint');
    if (hint) hint.textContent = mode === 'auto' ? `지금은 휴대폰 설정에 맞춰 ${dark ? '다크' : '라이트'} 모드예요` : `항상 ${dark ? '다크' : '라이트'} 모드로 보여요`;
  }
  function setTheme(mode) {
    localStorage.setItem(THEME_KEY, mode);
    applyTheme();
  }
  if (darkMq) {
    const onChange = () => { if (themeMode() === 'auto') applyTheme(); };
    if (darkMq.addEventListener) darkMq.addEventListener('change', onChange); else if (darkMq.addListener) darkMq.addListener(onChange);
  }
  applyTheme();

  function mountThemePicker() {
    const my = document.querySelector('[data-s="mypage"] .scroll');
    if (!my || $('vx-theme-card')) return;
    const card = document.createElement('div');
    card.className = 'card vx-theme-card';
    card.id = 'vx-theme-card';
    card.style.cssText = 'padding:16px;margin-top:12px;';
    card.innerHTML = `
      <div class="vx-row"><span style="font-size:20px;">🌗</span><div style="flex:1;"><div style="font-size:15px;color:var(--txt-hi);font-weight:600;">화면 모드</div>
      <div class="vx-sub" id="vx-theme-hint" style="font-size:12px;"></div></div></div>
      <div class="vx-seg vx-theme-seg">
        <button data-mode="auto" onclick="VX.setTheme('auto')">자동</button>
        <button data-mode="light" onclick="VX.setTheme('light')">라이트</button>
        <button data-mode="dark" onclick="VX.setTheme('dark')">다크</button>
      </div>`;
    // 메뉴 카드 바로 아래(로그아웃 위)에 넣기
    const menuCard = my.querySelector('.menu-row')?.closest('.card');
    if (menuCard) menuCard.insertAdjacentElement('afterend', card); else my.appendChild(card);
    applyTheme();
  }


  // =========================================================
  // 1. 케어 알림 (예방접종 · 약 · 재방문)
  // =========================================================
  const REM_KEY = 'veti-reminders-v1';
  const REM_LAST = 'veti-reminders-lastcheck';
  const REM_TYPES = {
    vaccine: { emoji: '💉', name: '예방접종', ph: '예) 종합백신 5차, 광견병' },
    med:     { emoji: '💊', name: '약 먹는 시간', ph: '예) 심장약, 피부약' },
    revisit: { emoji: '🏥', name: '병원 재방문', ph: '예) 수술 후 실밥 제거' },
  };
  let reminders = store.get(REM_KEY, []);
  const saveRems = () => { store.set(REM_KEY, reminders); refreshReminderViews(); };

  // 'YYYY-MM-DD' + 'HH:MM' → Date (기기 시간대 기준)
  function at(dateStr, timeStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    const [hh, mm] = String(timeStr || '10:00').split(':').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
  }

  // from~to 사이에 울려야 하는 알림 목록 [{at, rem, pre}]
  function occurrences(r, from, to) {
    const out = [];
    if (r.type === 'med') {
      const start = new Date(from); start.setHours(0, 0, 0, 0);
      const begin = r.startDate ? at(r.startDate, '00:00') : null;
      const end = r.endDate ? at(r.endDate, '23:59') : null;
      for (let d = new Date(start); d <= to; d = new Date(d.getTime() + DAY)) {
        (r.times || []).forEach(t => {
          const o = at(ymd(d), t);
          if (o > from && o <= to && (!begin || o >= begin) && (!end || o <= end)) out.push({ at: o, rem: r, pre: false });
        });
      }
    } else {
      let base = at(r.date, r.time);
      const push = (o, pre) => { if (o > from && o <= to) out.push({ at: o, rem: r, pre }); };
      const years = r.yearly ? 3 : 0;
      for (let k = 0; k <= years; k++) {
        const o = new Date(base); o.setFullYear(base.getFullYear() + k);
        push(o, false);
        if (r.dayBefore) push(new Date(o.getTime() - DAY), true);
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }

  // 다음에 돌아올 일정(미리 알림 제외)
  function nextOf(r, now = new Date()) {
    const list = occurrences(r, new Date(now.getTime() - 60000), new Date(now.getTime() + 400 * DAY)).filter(o => !o.pre);
    return list[0] ? list[0].at : null;
  }

  function whenText(d, now = new Date()) {
    const a = new Date(d); a.setHours(0, 0, 0, 0);
    const b = new Date(now); b.setHours(0, 0, 0, 0);
    const diff = Math.round((a - b) / DAY);
    const time = hm(d);
    const dow = '일월화수목금토'[d.getDay()];
    if (diff === 0) return { chip: '오늘', cls: 'today', text: `오늘 ${time}` };
    if (diff === 1) return { chip: '내일', cls: 'soon', text: `내일 ${time}` };
    if (diff < 7) return { chip: `D-${diff}`, cls: 'soon', text: `${d.getMonth() + 1}월 ${d.getDate()}일(${dow}) ${time}` };
    return { chip: `D-${diff}`, cls: '', text: `${d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '년 ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일(${dow}) ${time}` };
  }

  function upcoming(limit = 50) {
    const now = new Date();
    return reminders.map(r => ({ r, next: nextOf(r, now) }))
      .filter(x => x.next)
      .sort((a, b) => a.next - b.next)
      .slice(0, limit);
  }

  // ── 알림 울리기 ──
  async function notify(title, body, tag) {
    let shown = false;
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
        const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png', data: { url: './index.html#reminders' } };
        if (reg && reg.showNotification) { await reg.showNotification(title, opts); shown = true; }
        else { new Notification(title, opts); shown = true; }
      }
    } catch (e) { console.warn('[care-extras] 알림 표시 실패', e); }
    // 앱을 보고 있는 중이면 화면 안에도 크게 보여 줌
    if (!document.hidden || !shown) showInAppAlert(title, body);
  }

  let alertQueue = [];
  function showInAppAlert(title, body) {
    alertQueue.push({ title, body });
    if ($('vx-alert')) return;
    const next = () => {
      const a = alertQueue.shift();
      if (!a) return;
      const bg = openSheet(`
        <div style="text-align:center;">
          <div style="font-size:44px;">🔔</div>
          <div class="vx-h" style="font-size:19px;margin-top:6px;">${esc(a.title)}</div>
          <div class="vx-sub" style="font-size:15px;margin-top:6px;">${esc(a.body)}</div>
          <button class="vx-btn pink" style="margin-top:18px;" id="vx-alert-ok">확인했어요</button>
          <button class="vx-btn gray" style="margin-top:8px;" onclick="VX.closeSheet('vx-alert');VX.openReminders()">알림 목록 보기</button>
        </div>`, 'vx-alert');
      bg.querySelector('#vx-alert-ok').onclick = () => { closeSheet('vx-alert'); next(); };
    };
    next();
  }

  function checkDue() {
    const now = new Date();
    const last = Number(localStorage.getItem(REM_LAST)) || (now.getTime() - 60000);
    // 앱을 오래 안 열었으면 최근 12시간 것만 알려 줌 (몇 주 전 알림이 쏟아지지 않게)
    const from = new Date(Math.max(last, now.getTime() - 12 * 3600000));
    localStorage.setItem(REM_LAST, String(now.getTime()));
    reminders.forEach(r => {
      occurrences(r, from, now).forEach(o => {
        const pet = r.petName ? `${r.petName} ` : '';
        const type = REM_TYPES[r.type] || REM_TYPES.vaccine;
        const title = o.pre ? `내일 ${pet}${type.name} 일정이 있어요` : `${type.emoji} ${pet}${r.title || type.name}`;
        const body = r.type === 'med' ? `${hm(o.at)} 약 먹을 시간이에요${r.memo ? ' · ' + r.memo : ''}`
          : o.pre ? `${r.title || type.name} · 내일 ${hm(new Date(o.at.getTime() + DAY))}` : `${type.name} 시간이에요${r.memo ? ' · ' + r.memo : ''}`;
        notify(title, body, `${r.id}-${o.at.getTime()}`);
      });
    });
    refreshBell();
  }

  async function askNotifyPermission() {
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (!('Notification' in window)) {
      if (isIOS && !standalone) {
        say('아이폰은 VETi를 홈 화면에 추가해야 알림을 받을 수 있어요');
        if (typeof showIosInstallGuide === 'function') setTimeout(showIosInstallGuide, 600);
      } else {
        say('이 브라우저는 알림을 지원하지 않아요. 캘린더에 넣기를 써 주세요');
      }
      return;
    }
    if (Notification.permission === 'denied') { say('알림이 꺼져 있어요. 휴대폰 설정 › VETi(또는 브라우저) › 알림을 켜 주세요'); return; }
    const p = await Notification.requestPermission();
    say(p === 'granted' ? '알림이 켜졌어요 🔔' : '알림을 허용하지 않았어요');
    renderReminderScreen();
  }

  // ── 캘린더 파일(.ics) 만들기 → 폰 캘린더가 알람을 대신 울려 줌 ──
  function icsDate(d) { return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`; }
  function icsText(t) { return String(t || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m); }
  function buildIcs(r) {
    const type = REM_TYPES[r.type] || REM_TYPES.vaccine;
    const summary = `${type.emoji} ${r.petName ? r.petName + ' ' : ''}${r.title || type.name}`;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const events = [];
    if (r.type === 'med') {
      const startDay = r.startDate || ymd(new Date());
      (r.times || []).forEach((t, i) => {
        const s = at(startDay, t);
        const until = r.endDate ? `;UNTIL=${icsDate(at(r.endDate, '23:59'))}` : '';
        events.push(['BEGIN:VEVENT', `UID:veti-${r.id}-${i}@veti`, `DTSTAMP:${stamp}`, `DTSTART:${icsDate(s)}`, 'DURATION:PT10M',
          `RRULE:FREQ=DAILY${until}`, `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(r.memo || 'VETi 약 알림')}`,
          'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(summary)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n'));
      });
    } else {
      const s = at(r.date, r.time);
      const lines = ['BEGIN:VEVENT', `UID:veti-${r.id}@veti`, `DTSTAMP:${stamp}`, `DTSTART:${icsDate(s)}`, 'DURATION:PT30M',
        `SUMMARY:${icsText(summary)}`, `DESCRIPTION:${icsText(r.memo || 'VETi 알림')}`];
      if (r.yearly) lines.push('RRULE:FREQ=YEARLY');
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(summary)}`, 'TRIGGER:PT0M', 'END:VALARM');
      if (r.dayBefore) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText('내일 ' + summary)}`, 'TRIGGER:-P1D', 'END:VALARM');
      lines.push('END:VEVENT');
      events.push(lines.join('\r\n'));
    }
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VETi//Care Reminder//KO', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n');
  }
  async function addToCalendar(id) {
    const r = reminders.find(x => x.id === id);
    if (!r) return;
    const ics = buildIcs(r);
    const name = `veti-${(REM_TYPES[r.type] || {}).name || 'reminder'}.ics`;
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) {
      // 아이폰: 캘린더 파일을 열면 "캘린더에 추가" 화면이 떠요
      window.location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
      return;
    }
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    say('받은 파일을 열면 캘린더에 들어가요 📅');
  }

  // ── 알림 화면 ──
  function renderReminderScreen() {
    const body = $('vx-reminders-body');
    if (!body) return;
    const perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    const list = upcoming();
    const noNext = reminders.filter(r => !list.some(x => x.r === r));
    const row = (r, next) => {
      const type = REM_TYPES[r.type] || REM_TYPES.vaccine;
      const w = next ? whenText(next) : null;
      const sub = r.type === 'med'
        ? `매일 ${(r.times || []).join(', ')}${r.endDate ? ` · ${r.endDate.slice(5).replace('-', '/')}까지` : ''}`
        : `${r.date.replace(/-/g, '.')} ${r.time}${r.yearly ? ' · 매년' : ''}${r.dayBefore ? ' · 하루 전에도' : ''}`;
      return `<div class="vx-rem-item" onclick="VX.editReminder('${r.id}')">
        <div class="vx-rem-ico">${type.emoji}</div>
        <div style="flex:1;min-width:0;">
          <div class="vx-rem-title">${esc(r.petName ? r.petName + ' · ' : '')}${esc(r.title || type.name)}</div>
          <div class="vx-rem-when">${esc(sub)}</div>
        </div>
        ${w ? `<span class="vx-chip ${w.cls}">${w.chip}</span>` : '<span class="vx-chip">지남</span>'}
      </div>`;
    };
    body.innerHTML = `
      ${perm !== 'granted' ? `
      <div class="vx-card" style="background:var(--pink-soft);">
        <div class="vx-h" style="color:var(--pink-dark);">🔔 알림을 켜 주세요</div>
        <div class="vx-sub" style="margin:4px 0 12px;">시간이 되면 휴대폰 알림으로 알려 드려요.${perm === 'unsupported' ? ' 아이폰은 홈 화면에 VETi를 추가한 뒤 켤 수 있어요.' : ''}</div>
        <button class="vx-btn pink" onclick="VX.askNotify()">알림 허용하기</button>
      </div>` : ''}
      <div class="vx-row" style="gap:8px;margin-bottom:12px;">
        ${Object.entries(REM_TYPES).map(([k, t]) => `<button class="vx-btn gray" style="flex:1;flex-direction:column;height:74px;gap:2px;font-size:13px;" onclick="VX.newReminder('${k}')"><span style="font-size:24px;">${t.emoji}</span>${t.name}</button>`).join('')}
      </div>
      <div class="vx-card" style="padding:6px 16px;">
        ${list.length || noNext.length
          ? list.map(x => row(x.r, x.next)).join('') + noNext.map(r => row(r, null)).join('')
          : `<div style="text-align:center;padding:26px 0;"><div style="font-size:34px;">🗓️</div><div class="vx-sub" style="margin-top:6px;">아직 등록한 알림이 없어요.<br>위에서 종류를 골라 추가해 보세요.</div></div>`}
      </div>
      <div class="vx-sub" style="font-size:12px;line-height:1.6;padding:0 4px;">
        · VETi 알림은 앱이 열려 있거나 다시 열 때 울려요.<br>
        · 앱을 꺼 둬도 꼭 받고 싶다면 알림을 눌러 <b>"폰 캘린더에 넣기"</b>를 해 주세요. 폰 캘린더가 대신 알람을 울려 줘요.<br>
        · 알림 목록은 이 휴대폰에만 저장돼요.
      </div>`;
  }

  function reminderForm(r) {
    const isNew = !r.id;
    const type = REM_TYPES[r.type] || REM_TYPES.vaccine;
    const pets = allPets();
    const times = (r.times && r.times.length ? r.times : ['09:00']);
    openSheet(`
      <div class="vx-h" style="font-size:19px;">${type.emoji} ${type.name} ${isNew ? '알림 추가' : '알림 수정'}</div>
      ${pets.length ? `<div class="vx-label">누구의 일정인가요?</div>
        <select class="vx-input" id="vx-f-pet">${pets.map(p => `<option value="${esc(p.name)}" ${(r.petName || (curPet() || {}).name) === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="">선택 안 함</option></select>` : ''}
      <div class="vx-label">이름</div>
      <input class="vx-input" id="vx-f-title" maxlength="30" placeholder="${type.ph}" value="${esc(r.title || '')}">
      ${r.type === 'med' ? `
        <div class="vx-label">먹이는 시간 (하루 최대 3번)</div>
        <div class="vx-row" style="gap:6px;">
          ${[0, 1, 2].map(i => `<input class="vx-input" type="time" id="vx-f-time${i}" value="${esc(times[i] || '')}" style="flex:1;padding:0 8px;">`).join('')}
        </div>
        <div class="vx-row" style="gap:6px;">
          <div style="flex:1;"><div class="vx-label">시작일</div><input class="vx-input" type="date" id="vx-f-start" value="${esc(r.startDate || ymd(new Date()))}"></div>
          <div style="flex:1;"><div class="vx-label">마지막 날 (선택)</div><input class="vx-input" type="date" id="vx-f-end" value="${esc(r.endDate || '')}"></div>
        </div>` : `
        <div class="vx-row" style="gap:6px;">
          <div style="flex:1.3;"><div class="vx-label">날짜</div><input class="vx-input" type="date" id="vx-f-date" value="${esc(r.date || ymd(new Date(Date.now() + 7 * DAY)))}"></div>
          <div style="flex:1;"><div class="vx-label">시간</div><input class="vx-input" type="time" id="vx-f-time0" value="${esc(r.time || '10:00')}"></div>
        </div>
        <label class="vx-check"><input type="checkbox" id="vx-f-before" ${r.dayBefore !== false ? 'checked' : ''}> 하루 전에도 알려 주기</label>
        ${r.type === 'vaccine' ? `<label class="vx-check"><input type="checkbox" id="vx-f-yearly" ${r.yearly ? 'checked' : ''}> 매년 반복 (추가 접종·광견병 등)</label>` : ''}`}
      <div class="vx-label">메모 (선택)</div>
      <input class="vx-input" id="vx-f-memo" maxlength="60" placeholder="예) 밥 먹고 30분 뒤, 병원 이름" value="${esc(r.memo || '')}">
      <button class="vx-btn pink" style="margin-top:18px;" onclick="VX.saveReminder('${r.type}','${r.id || ''}')">저장하기</button>
      ${isNew ? '' : `
        <button class="vx-btn gray" style="margin-top:8px;" onclick="VX.addToCalendar('${r.id}')">📅 폰 캘린더에 넣기</button>
        <button class="vx-btn gray" style="margin-top:8px;color:#E5304A;" onclick="VX.deleteReminder('${r.id}')">삭제</button>`}
    `);
  }

  function saveReminder(type, id) {
    const v = (k) => ($('vx-f-' + k) ? $('vx-f-' + k).value.trim() : '');
    const r = id ? reminders.find(x => x.id === id) : { id: 'r' + Date.now().toString(36), type, createdAt: Date.now() };
    if (!r) return;
    r.type = type;
    r.title = v('title') || REM_TYPES[type].name;
    r.petName = $('vx-f-pet') ? v('pet') : ((curPet() || {}).name || '');
    r.memo = v('memo');
    if (type === 'med') {
      r.times = [0, 1, 2].map(i => v('time' + i)).filter(Boolean).sort();
      if (!r.times.length) { say('먹이는 시간을 하나 이상 넣어 주세요'); return; }
      r.startDate = v('start') || ymd(new Date());
      r.endDate = v('end');
      if (r.endDate && r.endDate < r.startDate) { say('마지막 날이 시작일보다 빨라요'); return; }
    } else {
      r.date = v('date');
      r.time = v('time0') || '10:00';
      if (!r.date) { say('날짜를 골라 주세요'); return; }
      r.dayBefore = !!($('vx-f-before') && $('vx-f-before').checked);
      r.yearly = !!($('vx-f-yearly') && $('vx-f-yearly').checked);
    }
    if (!id) reminders.push(r);
    saveRems();
    closeSheet();
    const next = nextOf(r);
    say(next ? `${whenText(next).text}에 알려 드릴게요 🔔` : '저장했어요 (이미 지난 날짜예요)');
    if (!id && 'Notification' in window && Notification.permission === 'default') setTimeout(askNotifyPermission, 900);
  }

  function deleteReminder(id) {
    reminders = reminders.filter(x => x.id !== id);
    saveRems();
    closeSheet();
    say('알림을 지웠어요');
  }

  function openReminders() {
    makeScreen('reminders', '케어 알림');
    renderReminderScreen();
    go('reminders');
  }

  // ── 홈 화면: 다가오는 일정 카드 + 종 아이콘 ──
  function renderHomeReminders() {
    const scroll = document.querySelector('[data-s="home"] .scroll');
    if (!scroll) return;
    let box = $('vx-home-rem');
    if (!box) {
      box = document.createElement('div');
      box.id = 'vx-home-rem';
      box.className = 'card';
      box.style.cssText = 'padding:14px 16px 8px;';
      const sos = scroll.querySelector('.home-sos');
      if (sos) sos.insertAdjacentElement('afterend', box); else scroll.appendChild(box);
      box.style.marginTop = '12px';
    }
    const soon = upcoming(3);
    box.innerHTML = `
      <div class="vx-row" style="justify-content:space-between;margin-bottom:4px;">
        <div class="vx-h" style="font-size:15px;">🔔 다가오는 케어 일정</div>
        <span class="vx-link" onclick="VX.openReminders()">${soon.length ? '전체 · 추가' : '추가하기'}</span>
      </div>
      ${soon.length ? soon.map(({ r, next }) => {
        const type = REM_TYPES[r.type] || REM_TYPES.vaccine;
        const w = whenText(next);
        return `<div class="vx-rem-item" onclick="VX.openReminders()">
          <div class="vx-rem-ico">${type.emoji}</div>
          <div style="flex:1;min-width:0;"><div class="vx-rem-title">${esc(r.petName ? r.petName + ' · ' : '')}${esc(r.title)}</div><div class="vx-rem-when">${esc(w.text)}</div></div>
          <span class="vx-chip ${w.cls}">${w.chip}</span></div>`;
      }).join('') : `<div class="vx-sub" style="padding:4px 0 8px;">예방접종 날짜, 약 먹는 시간, 병원 재방문일을 등록하면 시간에 맞춰 알려 드려요.</div>`}`;
  }

  function refreshBell() {
    const bell = document.querySelector('[data-s="home"] .topbar .icon-btn');
    if (!bell) return;
    bell.style.position = 'relative';
    bell.setAttribute('onclick', 'VX.openReminders()');
    bell.setAttribute('aria-label', '케어 알림');
    const today = upcoming(20).some(x => whenText(x.next).cls === 'today');
    let dot = bell.querySelector('.vx-dot');
    if (today && !dot) { dot = document.createElement('i'); dot.className = 'vx-dot'; bell.appendChild(dot); }
    if (!today && dot) dot.remove();
  }

  function refreshReminderViews() {
    renderHomeReminders();
    refreshBell();
    if (activeScreen() === 'reminders') renderReminderScreen();
    renderStartGuide();
  }


  // =========================================================
  // 2. 위험도가 높을 때: 24시 병원 큰 버튼 + AI 안내
  // =========================================================
  let urgentFetchTried = false;
  function hospitals() { try { return (typeof rawKakaoHospitals !== 'undefined' && Array.isArray(rawKakaoHospitals)) ? rawKakaoHospitals : []; } catch (e) { return []; } }
  function nearest24() {
    const list = [...hospitals()].sort((a, b) => Number(a.distance) - Number(b.distance));
    return { h24: list.find(h => h.is24Hour) || null, any: list.find(h => h.isOpenNow) || list[0] || null };
  }
  const telHref = (p) => 'tel:' + String(p || '').replace(/[^0-9+]/g, '');
  const routeHref = (h) => `https://map.kakao.com/link/to/${encodeURIComponent(h.place_name)},${h.y},${h.x}`;
  const SEARCH_24 = 'https://map.kakao.com/link/search/' + encodeURIComponent('24시 동물병원');

  function renderUrgentBox(level) {
    const sheet = document.querySelector('#tr-screen .tr-sheet');
    if (!sheet) return;
    let box = $('vx-urgent');
    if (level < 3) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div');
      box.id = 'vx-urgent';
      box.className = 'vx-urgent';
      const note = $('vx-ai-note');
      if (note) note.insertAdjacentElement('afterend', box); else sheet.insertBefore(box, sheet.firstChild);
    }
    const { h24, any } = nearest24();
    const head = `<div class="vx-urgent-top">🚨 ${level >= 4 ? '지금 바로 이동하세요' : '서둘러 병원에 가세요'}</div>`;
    if (h24) {
      const km = (Number(h24.distance) / 1000).toFixed(1);
      const min = Math.max(3, Math.round(Number(h24.distance) / 250));
      box.innerHTML = `${head}
        <div class="vx-urgent-name">${esc(h24.place_name)}</div>
        <div class="vx-urgent-meta">가장 가까운 24시 병원 · ${km}km · 차로 약 ${min}분</div>
        <div class="vx-urgent-btns">
          ${h24.phone ? `<a class="vx-btn white" href="${telHref(h24.phone)}" style="text-decoration:none;">📞 바로 전화</a>` : `<a class="vx-btn white" href="${esc(h24.place_url || SEARCH_24)}" target="_blank" rel="noopener" style="text-decoration:none;">병원 정보</a>`}
          <a class="vx-btn ghost" href="${routeHref(h24)}" target="_blank" rel="noopener" style="text-decoration:none;">🧭 길찾기</a>
        </div>
        <div class="vx-urgent-more" onclick="go('hospital')">다른 병원 보기</div>`;
      return;
    }
    if (!hospitals().length && !urgentFetchTried && typeof fetchHanyangHospitals === 'function') {
      urgentFetchTried = true;
      box.innerHTML = `${head}<div class="vx-urgent-name">가까운 24시 병원을 찾는 중이에요…</div>
        <div class="vx-urgent-btns" style="grid-template-columns:1fr;"><a class="vx-btn white" href="${SEARCH_24}" target="_blank" rel="noopener" style="text-decoration:none;">🗺️ 지도에서 24시 병원 찾기</a></div>`;
      Promise.resolve(fetchHanyangHospitals()).catch(() => {}).then(() => {
        const lv = (typeof lastTriage !== 'undefined' && lastTriage) ? lastTriage.level : level;
        renderUrgentBox(lv);
      });
      return;
    }
    box.innerHTML = `${head}
      <div class="vx-urgent-name">근처 24시 병원을 못 찾았어요</div>
      <div class="vx-urgent-meta">${any ? `가장 가까운 병원: ${esc(any.place_name)}` : '지도에서 바로 검색해 보세요'}</div>
      <div class="vx-urgent-btns">
        <a class="vx-btn white" href="${SEARCH_24}" target="_blank" rel="noopener" style="text-decoration:none;">🗺️ 24시 병원 검색</a>
        ${any && any.phone ? `<a class="vx-btn ghost" href="${telHref(any.phone)}" style="text-decoration:none;">📞 ${esc(any.place_name.slice(0, 6))}</a>` : `<button class="vx-btn ghost" onclick="go('hospital')">병원 목록</button>`}
      </div>`;
  }

  function enhanceResult(result) {
    if (!result) return;
    const level = Number(result.level) || 1;
    const sheet = document.querySelector('#tr-screen .tr-sheet');
    if (!sheet) return;
    let note = $('vx-ai-note');
    if (!note) {
      note = document.createElement('div');
      note.id = 'vx-ai-note';
      sheet.insertBefore(note, sheet.firstChild);
    }
    note.className = 'vx-ai-note' + (level >= 3 ? ' strong' : '');
    note.innerHTML = `<span style="font-size:18px;line-height:1.2;">ⓘ</span><div><b>AI 판정은 진단이 아니에요</b>참고용 결과예요. 정확한 진단과 치료는 꼭 수의사에게 받으세요.${level >= 3 ? ' 망설여지면 일단 병원에 전화하세요.' : ''}</div>`;
    urgentFetchTried = false;
    renderUrgentBox(level);
    // 아래 고정 버튼도 위급할 땐 24시 병원으로
    const cta = document.querySelector('#tr-screen .tr-cta-main');
    if (cta) {
      if (level >= 3) {
        cta.textContent = '🚨 가장 가까운 24시 병원';
        cta.onclick = () => { const b = $('vx-urgent'); const s = document.querySelector('#tr-screen .scroll'); if (b && s) s.scrollTo({ top: Math.max(0, b.offsetTop - 80), behavior: 'smooth' }); };
      } else {
        cta.textContent = '가까운 병원 보기';
        cta.onclick = () => go('hospital');
      }
    }
  }

  // 병원 목록이 새로 불러와지면 열려 있는 결과 화면의 24시 병원도 다시 그림
  function hookHospitalRefresh() {
    if (typeof applyHospitalFilterAndRender !== 'function') return;
    const orig = applyHospitalFilterAndRender;
    window.applyHospitalFilterAndRender = function (...args) {
      const out = orig.apply(this, args);
      try { if ($('vx-urgent') && typeof lastTriage !== 'undefined' && lastTriage) renderUrgentBox(lastTriage.level); } catch (e) { /* 무시 */ }
      return out;
    };
  }


  // =========================================================
  // 3. 처음 쓰는 사람용 시작 가이드 (3단계)
  // =========================================================
  const START_KEY = 'veti-start-guide'; // { hidden, faSeen, welcomed }
  const startState = () => store.get(START_KEY, {});
  const setStart = (patch) => store.set(START_KEY, Object.assign(startState(), patch));

  function startSteps() {
    const st = startState();
    return [
      { t: '우리 아이 등록하기', s: '이름·나이·몸무게를 넣으면 판정이 더 정확해져요', done: allPets().length > 0, go: 'VX.startPet()' },
      { t: '예방접종·약 알림 등록하기', s: '다음 접종일이나 약 먹는 시간을 알려 드려요', done: reminders.length > 0, go: 'VX.openReminders()' },
      { t: '응급처치 가이드 미리 보기', s: '인터넷이 없어도 열려요. 미리 한 번 봐 두세요', done: !!st.faSeen, go: 'VX.openFirstAid()' },
    ];
  }

  function renderStartGuide() {
    const scroll = document.querySelector('[data-s="home"] .scroll');
    if (!scroll) return;
    const st = startState();
    const steps = startSteps();
    const doneN = steps.filter(s => s.done).length;
    let box = $('vx-start');
    // 로그인 전(예시 화면)이나 숨김을 눌렀으면 표시 안 함
    const loggedIn = !!(window.__vxUser);
    if (st.hidden || !loggedIn || doneN === steps.length && st.finishedShown) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div');
      box.id = 'vx-start';
      box.className = 'card vx-start';
      box.style.cssText = 'padding:16px;margin-bottom:12px;';
      scroll.insertBefore(box, scroll.firstChild);
    }
    if (doneN === steps.length) {
      box.innerHTML = `<span class="vx-close" onclick="VX.hideStart()">×</span>
        <div class="vx-h">🎉 준비 끝! 이제 VETi가 곁에 있어요</div>
        <div class="vx-sub" style="margin-top:4px;">아이가 아파 보이면 아래 <b>SOS</b> 버튼을 바로 눌러 주세요.</div>`;
      setStart({ finishedShown: true });
      return;
    }
    box.innerHTML = `<span class="vx-close" onclick="VX.hideStart()" aria-label="닫기">×</span>
      <div class="vx-h">VETi 시작하기 <span style="color:var(--pink-dark);">${doneN}/3</span></div>
      <div class="vx-start-bar"><i style="width:${Math.round(doneN / 3 * 100)}%"></i></div>
      ${steps.map((s, i) => `<div class="vx-step ${s.done ? 'done' : ''}" onclick="${s.go}">
        <div class="vx-step-num">${s.done ? '✓' : i + 1}</div>
        <div style="flex:1;min-width:0;"><div class="vx-step-t">${s.t}</div>${s.done ? '' : `<div class="vx-sub" style="font-size:12px;">${s.s}</div>`}</div>
        ${s.done ? '' : '<span style="color:var(--txt-lo);font-size:18px;">›</span>'}
      </div>`).join('')}`;
  }

  function startPet() {
    if (typeof openPetForm === 'function') openPetForm(null); else go('profile-add');
  }

  function showWelcome() {
    const st = startState();
    if (st.welcomed) return;
    setStart({ welcomed: true });
    openSheet(`
      <div style="text-align:center;">
        <img src="assets/mascot-happy.png" class="mascot" alt="" style="height:110px;">
        <div class="vx-h" style="font-size:20px;margin-top:4px;">반가워요! 3단계면 준비 끝이에요</div>
        <div class="vx-sub" style="margin-top:4px;">응급 상황에 바로 쓸 수 있게 미리 준비해 둘게요</div>
      </div>
      <div style="margin:16px 0 4px;">
        ${startSteps().map((s, i) => `<div class="vx-step" style="cursor:default;"><div class="vx-step-num">${i + 1}</div><div style="flex:1;"><div class="vx-step-t">${s.t}</div><div class="vx-sub" style="font-size:12px;">${s.s}</div></div></div>`).join('')}
      </div>
      <button class="vx-btn pink" style="margin-top:10px;" onclick="VX.closeSheet()">1단계: 우리 아이 등록하기</button>`);
  }


  // =========================================================
  // 4. 응급처치 가이드 (인터넷 없이도 열림)
  //    일반적인 반려동물 응급처치 원칙을 쉬운 말로 정리. 진단·치료를 대신하지 않음.
  // =========================================================
  const FIRST_AID = [
    { id: 'cpr', e: '🫀', t: '숨을 안 쉬어요', s: '심폐소생술(CPR)', red: true,
      steps: ['이름을 부르고 몸을 흔들어 반응을 확인하세요. 가슴이 움직이는지 10초 동안 보세요.',
        '숨을 안 쉬면 옆으로 눕히고, 입안에 막힌 게 있으면 손가락으로 조심히 빼 주세요.',
        '가슴의 가장 넓은 부분(작은 아이·고양이는 심장 위)을 1초에 2번 빠르기로 세게 눌러요. 가슴 두께의 1/3~1/2이 들어갈 만큼.',
        '30번 누른 뒤, 입을 손으로 막고 코에 숨을 2번 불어 넣어요. 가슴이 살짝 부풀면 충분해요.',
        '30번 누르기 + 2번 숨 넣기를 반복하면서, 다른 사람이 병원에 전화하고 이동을 준비하세요.'],
      dont: ['반응이 있는 아이에게 가슴 누르기를 하지 마세요.', '숨을 너무 세게 불어 넣지 마세요.'],
      go: ['CPR을 했다면 숨이 돌아와도 바로 응급실로 가야 해요.'] },
    { id: 'choke', e: '😮‍💨', t: '목에 걸렸어요', s: '질식 · 이물', red: true,
      steps: ['입을 벌려 안을 보세요. 보이는 물건은 손가락으로 조심히 빼요. (물릴 수 있어요)',
        '작은 아이·고양이: 뒷다리 쪽을 들어 머리가 아래로 가게 하고, 어깨뼈 사이를 손바닥으로 5번 두드려요.',
        '큰 아이: 뒤에서 안고 갈비뼈 바로 아래 배를 주먹으로 위·앞쪽으로 5번 세게 밀어 올려요.',
        '다시 입안을 확인하고, 안 빠지면 바로 병원으로 이동하면서 반복해요.'],
      dont: ['안 보이는 물건을 손가락으로 마구 휘젓지 마세요. 더 깊이 들어가요.', '실·끈이 삐져나와 있으면 잡아당기지 마세요.'],
      go: ['빠졌더라도 목·기도가 다쳤을 수 있어 진료를 받으세요.'] },
    { id: 'bleed', e: '🩸', t: '피가 나요', s: '출혈 · 상처',
      steps: ['깨끗한 거즈나 수건으로 상처를 세게 눌러요.',
        '최소 5분은 떼지 말고 계속 누르세요. 피가 배어 나오면 위에 한 겹 더 덧대요.',
        '다리라면 상처를 심장보다 높게 들어 주세요.',
        '붕대나 천으로 감아 고정하고 병원으로 가세요. (손가락 하나 들어갈 정도로)'],
      dont: ['피가 멈췄는지 자꾸 떼어 보지 마세요.', '고무줄 등으로 세게 묶지 마세요(지혈대는 위험).', '박힌 물건은 빼지 마세요.'],
      go: ['5~10분 눌러도 계속 나거나, 피가 뿜어져 나오면 바로 응급실로.'] },
    { id: 'seizure', e: '⚡', t: '경련·발작해요', s: '몸을 떨고 쓰러짐', red: true,
      steps: ['침착하게, 아이 주변의 딱딱하거나 날카로운 물건을 치우세요. 계단·소파에서 떨어지지 않게 막아요.',
        '조명을 낮추고 조용하게 해 주세요.',
        '시간을 재세요. 가능하면 영상을 찍어 두면 진료에 큰 도움이 돼요.',
        '멈춘 뒤에는 잠시 멍할 수 있어요. 시원한 곳에서 쉬게 하고 병원에 연락하세요.'],
      dont: ['입에 손이나 물건을 넣지 마세요. 혀를 삼키지 않아요.', '꽉 붙잡아 누르지 마세요.', '물이나 약을 먹이지 마세요.'],
      go: ['5분 넘게 이어지거나, 하루에 2번 이상 하거나, 깨어나지 않으면 즉시 응급실.'] },
    { id: 'heat', e: '🥵', t: '더위 먹었어요', s: '열사병 · 헐떡임', red: true,
      steps: ['바로 시원한 그늘이나 에어컨 있는 곳으로 옮기세요.',
        '미지근하거나 시원한 물(차가운 얼음물 X)을 몸, 특히 배·겨드랑이·발바닥에 적셔 주세요.',
        '선풍기 바람을 쐬어 주세요. 젖은 수건을 몸에 덮어 두지는 마세요(열이 갇혀요).',
        '정신이 있으면 물을 조금씩 마시게 해요. 억지로 먹이지는 마세요.',
        '식히면서 바로 병원으로 이동하세요.'],
      dont: ['얼음물에 담그지 마세요. 혈관이 좁아져 오히려 위험해요.', '좋아 보여도 집에서 끝내지 마세요.'],
      go: ['열사병은 겉으로 좋아져도 몸속 장기가 다칠 수 있어 꼭 진료가 필요해요.'] },
    { id: 'poison', e: '☠️', t: '이상한 걸 먹었어요', s: '중독 · 초콜릿 · 약', red: true,
      steps: ['무엇을, 얼마나, 언제 먹었는지 확인하세요. 포장지·남은 것은 챙겨 가요.',
        '바로 병원에 전화해서 먹은 것과 아이 몸무게를 말하세요.',
        '피부나 털에 묻었다면 장갑을 끼고 미지근한 물로 충분히 씻어 내요.',
        '병원 안내에 따라 바로 이동하세요.'],
      dont: ['병원 지시 없이 억지로 토하게 하지 마세요(소금물·과산화수소 X). 더 다칠 수 있어요.', '우유나 기름을 먹이지 마세요.'],
      go: ['위험한 음식: 초콜릿, 포도·건포도, 자일리톨(껌·사탕), 양파·마늘, 사람 약(진통제·감기약), 고양이에게 백합, 부동액, 쥐약.', '증상이 없어도 위 음식이면 바로 연락하세요.'] },
    { id: 'vomit', e: '🤮', t: '토하거나 설사해요', s: '구토 · 설사',
      steps: ['토한 것·변의 색과 횟수를 기록하고 사진을 찍어 두세요.',
        '어른 아이라면 몇 시간 동안 밥을 쉬고, 물은 조금씩 자주 주세요.',
        '나아지면 삶은 닭가슴살·흰쌀처럼 순한 음식을 조금씩 주세요.'],
      dont: ['사람 지사제·소화제를 먹이지 마세요.', '어린 아이(생후 6개월 미만)는 굶기지 말고 진료를 받으세요.'],
      go: ['피가 섞이거나, 하루 3번 넘게 반복하거나, 축 처지면 병원으로.', '배가 빵빵하게 부풀고 토하려 해도 안 나오면(큰 개) 즉시 응급실.'] },
    { id: 'injury', e: '🦴', t: '다쳤어요', s: '골절 · 교통사고 · 낙상',
      steps: ['아프면 보호자도 물 수 있어요. 수건으로 머리를 살짝 덮거나 천으로 입을 느슨하게 감싸세요(숨쉬기 힘들면 X).',
        '피가 나면 먼저 눌러서 멈춰요.',
        '판자·박스·담요 위에 몸을 일자로 눕혀 최대한 움직이지 않게 옮기세요.',
        '뼈를 맞추려고 하지 말고 그대로 병원으로 가세요.'],
      dont: ['다리를 억지로 펴거나 맞추지 마세요.', '겉으로 멀쩡해 보여도 집에서 지켜보지 마세요.'],
      go: ['차에 부딪혔거나 높은 데서 떨어졌다면 겉이 멀쩡해도 속을 다쳤을 수 있어요. 바로 진료.'] },
    { id: 'burn', e: '🔥', t: '데었어요', s: '화상 · 약품',
      steps: ['흐르는 시원한 물로 10분 이상 식혀 주세요.',
        '약품에 닿았다면 장갑을 끼고 물로 오래(15분 이상) 씻어 내요.',
        '깨끗하고 젖은 천으로 살짝 덮고 병원으로 가세요.'],
      dont: ['얼음을 직접 대지 마세요.', '버터·연고·된장 등을 바르지 마세요.'],
      go: ['넓게 데었거나 얼굴·발·생식기 부위면 바로 진료.'] },
    { id: 'sting', e: '🐝', t: '벌레에 쏘였어요', s: '벌 · 붓기 · 알레르기',
      steps: ['침이 보이면 카드 모서리로 긁어서 빼요(집게로 짜지 마세요).',
        '차가운 수건으로 10분 정도 대 주세요.',
        '30분~1시간 동안 숨쉬기와 붓기를 지켜보세요.'],
      dont: ['사람 알레르기약을 마음대로 먹이지 마세요(용량이 달라요).'],
      go: ['얼굴·목이 붓거나, 숨쉬기 힘들거나, 토하거나 쓰러지면 즉시 응급실.'] },
    { id: 'cold', e: '🥶', t: '몸이 차가워요', s: '저체온 · 물에 빠짐',
      steps: ['따뜻한 곳으로 옮기고 젖은 털을 수건으로 잘 닦아요.',
        '마른 담요로 감싸 주세요.',
        '수건에 싼 따뜻한 물병을 겨드랑이·배 옆에 대 주세요.'],
      dont: ['뜨거운 물·드라이기를 가까이 대지 마세요(화상 위험).', '갑자기 뜨거운 물에 담그지 마세요.'],
      go: ['떨림이 멈추고 축 처지거나 의식이 흐리면 즉시 병원.'] },
  ];

  function renderFirstAidList() {
    const body = $('vx-firstaid-body');
    if (!body) return;
    const online = navigator.onLine !== false;
    body.innerHTML = `
      <div class="vx-offline-ok"><span style="font-size:22px;">📶</span><div>${online ? '이 가이드는 <b>인터넷이 없어도</b> 열려요. 응급할 땐 먼저 병원에 전화하세요.' : '지금 인터넷이 없어요. 저장해 둔 가이드를 보여 드려요. 전화는 인터넷 없이도 돼요.'}</div></div>
      <div class="vx-fa-grid">
        ${FIRST_AID.map(f => `<div class="vx-fa-tile ${f.red ? 'red' : ''}" onclick="VX.openFirstAid('${f.id}')">
          <div class="e">${f.e}</div><div class="t">${f.t}</div><div class="s">${f.s}</div></div>`).join('')}
      </div>
      <div class="vx-sub" style="font-size:12px;text-align:center;margin:16px 8px 0;line-height:1.6;">일반적인 응급처치 방법이에요. 수의사의 진단·치료를 대신하지 않아요.<br>이상하면 망설이지 말고 병원에 가세요.</div>`;
  }

  function renderFirstAidDetail(f) {
    const body = $('vx-firstaid-body');
    if (!body) return;
    body.innerHTML = `
      <div class="vx-card" style="text-align:center;">
        <div style="font-size:40px;">${f.e}</div>
        <div class="vx-h" style="font-size:22px;margin-top:4px;">${f.t}</div>
        <div class="vx-sub">${f.s}</div>
      </div>
      <div class="vx-card"><div class="vx-h" style="margin-bottom:6px;">이렇게 하세요</div><div class="vx-fa-steps">${f.steps.map(s => `<div>${esc(s)}</div>`).join('')}</div></div>
      <div class="vx-card"><div class="vx-h" style="margin-bottom:4px;">하지 마세요</div><div class="vx-fa-dont">${f.dont.map(s => `<div>${esc(s)}</div>`).join('')}</div></div>
      <div class="vx-card" style="background:var(--pink-soft);"><div class="vx-h" style="margin-bottom:4px;color:var(--pink-dark);">바로 병원에 가야 할 때</div><div class="vx-fa-go">${f.go.map(s => `<div>${esc(s)}</div>`).join('')}</div></div>
      <a class="vx-btn red" href="${SEARCH_24}" target="_blank" rel="noopener" style="text-decoration:none;margin-bottom:8px;">🚨 가까운 24시 병원 찾기</a>
      <button class="vx-btn gray" onclick="VX.openFirstAid()">다른 상황 보기</button>`;
    const sc = $('vx-firstaid-body'); if (sc) sc.scrollTop = 0;
  }

  let faFrom = null;
  function openFirstAid(id) {
    makeScreen('firstaid', '응급처치 가이드');
    setStart({ faSeen: true });
    const f = id ? FIRST_AID.find(x => x.id === id) : null;
    if (f) renderFirstAidDetail(f); else renderFirstAidList();
    if (activeScreen() !== 'firstaid') { faFrom = activeScreen(); go('firstaid'); }
    renderStartGuide();
  }

  function renderHomeFirstAid() {
    const scroll = document.querySelector('[data-s="home"] .scroll');
    if (!scroll || $('vx-home-fa')) return;
    const quick = scroll.querySelector('.home-quick');
    const card = document.createElement('div');
    card.id = 'vx-home-fa';
    card.className = 'card';
    card.style.cssText = 'padding:14px 16px;margin-top:12px;';
    card.innerHTML = `<div class="vx-fa-entry" onclick="VX.openFirstAid()">
      <div class="vx-rem-ico">⛑️</div>
      <div style="flex:1;"><div class="vx-rem-title">응급처치 가이드</div><div class="vx-rem-when">질식·출혈·발작·중독 등 · 인터넷 없이도 열려요</div></div>
      <span style="color:var(--txt-lo);font-size:18px;">›</span></div>`;
    if (quick) quick.insertAdjacentElement('afterend', card); else scroll.appendChild(card);
  }

  // 인터넷이 끊기면 위쪽에 안내 띠
  function updateOfflineBar() {
    let bar = $('vx-offline-bar');
    if (navigator.onLine === false) {
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'vx-offline-bar';
        bar.innerHTML = `<span>📵 인터넷 연결이 없어요</span><button onclick="VX.openFirstAid()">응급처치 가이드</button>`;
        document.body.appendChild(bar);
      }
      bar.hidden = activeScreen() === 'firstaid';
    } else if (bar) {
      bar.remove();
    }
  }


  // =========================================================
  // 화면 이동·기존 함수 감싸기
  // =========================================================
  function back() {
    const cur = activeScreen();
    if (cur === 'firstaid' && faFrom && faFrom !== 'firstaid') { go(faFrom); return; }
    if (cur === 'reminders' || cur === 'firstaid') { go(window.__vxUser ? 'home' : (typeof prevS !== 'undefined' && prevS) || 'home'); return; }
    if (typeof goBack === 'function') goBack(); else go('home');
  }

  if (typeof go === 'function') {
    const _vxGo = go;
    window.go = function (id) {
      _vxGo(id);
      try {
        if (id === 'home') { renderHomeReminders(); renderHomeFirstAid(); renderStartGuide(); refreshBell(); }
        if (id === 'mypage') mountThemePicker();
        if (id === 'reminders') renderReminderScreen();
        if (id === 'profile-add' && allPets().length === 0 && window.__vxUser) showWelcome();
        updateOfflineBar();
      } catch (e) { console.warn('[care-extras] 화면 이동 후 처리 실패', e); }
    };
  }

  if (typeof renderTriageResult === 'function') {
    const _vxRender = renderTriageResult;
    window.renderTriageResult = function (result) {
      _vxRender(result);
      try { enhanceResult(result); } catch (e) { console.warn('[care-extras] 결과 화면 안내 추가 실패', e); }
    };
  }

  if (typeof renderPetList === 'function') {
    const _vxPets = renderPetList;
    window.renderPetList = function (...args) {
      const out = _vxPets.apply(this, args);
      try { renderStartGuide(); } catch (e) { /* 무시 */ }
      return out;
    };
  }

  // 로그인 상태 기억 (시작 가이드는 로그인한 사람에게만)
  try {
    if (typeof supabaseClient !== 'undefined' && supabaseClient && supabaseClient.auth) {
      supabaseClient.auth.onAuthStateChange((event, session) => {
        window.__vxUser = session && session.user ? session.user.id : null;
        setTimeout(() => { renderStartGuide(); }, 0);
      });
    }
  } catch (e) { /* 인터넷 없음 등 */ }

  // 마이페이지 "알림 설정" 메뉴 → 케어 알림 화면
  function rebindMenus() {
    document.querySelectorAll('[data-s="mypage"] .menu-row').forEach(row => {
      if (/알림 설정/.test(row.textContent)) row.setAttribute('onclick', 'VX.openReminders()');
    });
  }

  // 다른 파일·HTML 버튼에서 부를 수 있게 공개
  window.VX = {
    setTheme, openReminders, newReminder: (type) => reminderForm({ type }),
    editReminder: (id) => { const r = reminders.find(x => x.id === id); if (r) reminderForm(r); },
    saveReminder, deleteReminder, addToCalendar, askNotify: askNotifyPermission,
    openFirstAid, startPet, hideStart: () => { setStart({ hidden: true }); renderStartGuide(); },
    closeSheet, back,
    _test: { occurrences, nextOf, buildIcs, whenText, FIRST_AID },
  };

  function init() {
    makeScreen('reminders', '케어 알림');
    makeScreen('firstaid', '응급처치 가이드');
    renderHomeReminders();
    renderHomeFirstAid();
    refreshBell();
    mountThemePicker();
    rebindMenus();
    hookHospitalRefresh();
    updateOfflineBar();
    checkDue();
    setInterval(checkDue, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDue(); });
    window.addEventListener('online', updateOfflineBar);
    window.addEventListener('offline', updateOfflineBar);
    // 알림을 눌러서 열었을 때 (#reminders)
    if (location.hash === '#reminders') setTimeout(openReminders, 300);
    if (location.hash === '#firstaid') setTimeout(() => openFirstAid(), 300);
    // 다른 탭에서 바뀐 알림 반영
    window.addEventListener('storage', (e) => { if (e.key === REM_KEY) { reminders = store.get(REM_KEY, []); refreshReminderViews(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
