// =========================================================
// VETi 추가 기능 (담당: 이다혜)
// 1) 음성 응급처치 가이드: 판정 결과의 대처법을 한 단계씩 크게 보여 주고 읽어 줌
// 2) 증상별 예상 진료비: 판정 결과 화면에 증상·위험도·시간대 기준 예상 금액 표시
// 3) 보험금·실부담금 계산 + 펫보험 추천: 내 영수증으로 계산 (보험 화면을 실제 데이터로)
//
// index.html에서 triage.js 다음에 불러옵니다. 다른 파일의 함수는 고치지 않고,
// renderTriageResult()와 go()를 감싸서 화면이 열릴 때 내용을 채워 넣어요.
// =========================================================

// 공용 도우미 ------------------------------------------------
const cpEsc = (t) => (typeof escapeHtml === 'function')
  ? escapeHtml(t)
  : String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cpWon = (n) => '₩' + Math.round(Number(n) || 0).toLocaleString('ko-KR');
const cpPet = () => (typeof currentPet !== 'undefined' && currentPet) ? currentPet : null;
const cpRound = (n, unit = 1000) => Math.round(n / unit) * unit;


// =========================================================
// 1. 음성 응급처치 가이드
// =========================================================
// 위험도별 이동·준비 단계 (증상별 대처법 뒤에 붙음)
const VOICE_LEVEL_STEPS = {
  4: ['병원에 전화해서 지금 출발한다고 알리세요. 판정 결과 화면의 리포트를 보내면 더 빨라요.',
      '가능하면 다른 사람이 운전하고, 보호자는 아이 옆에서 숨 쉬는 모습을 계속 지켜보세요.',
      '숨을 쉬지 않거나 잇몸 색이 계속 하얗거나 파랗다면, 병원과 통화하면서 안내를 받으며 이동하세요.'],
  3: ['병원에 전화해서 지금 진료가 가능한지 확인하세요.',
      '이동장이나 담요로 몸을 감싸서 흔들리지 않게 옮기세요.'],
  2: ['오늘 진료가 가능한 병원을 찾아 예약하세요.',
      '증상이 언제 생겼는지, 몇 번 반복됐는지 메모하거나 영상으로 남겨 두세요.'],
  1: ['평소와 다른 점이 있는지 하루 정도 지켜보세요.',
      '식사량, 물 마시는 양, 배변 상태를 기록해 두세요.'],
};

let voiceGuide = { steps: [], idx: 0, auto: true, speaking: false, wakeLock: null, timer: null };

function buildVoiceSteps(t) {
  const steps = [];
  const level = t && t.level ? t.level : 2;
  const info = (typeof TRIAGE_LEVELS !== 'undefined' && TRIAGE_LEVELS[level]) || { name: `${level}단계`, desc: '' };
  const pet = cpPet();
  steps.push({ title: '침착하게 시작해요', text: `${pet ? pet.name + '는 ' : ''}${info.name} 판정이에요. ${info.desc}. 지금부터 한 단계씩 안내할게요.` });

  // 증상별 대처법 (규칙 판정 증상이 있으면 전부, 없으면 결과의 대처법)
  const keys = (t && t.input && Array.isArray(t.input.symptoms)) ? t.input.symptoms : [];
  const seen = new Set();
  keys.forEach(k => {
    const sym = (typeof TRIAGE_SYMPTOMS !== 'undefined') ? TRIAGE_SYMPTOMS[k] : null;
    const acts = (typeof TRIAGE_ACTIONS !== 'undefined' && TRIAGE_ACTIONS[k]) || [];
    acts.forEach(a => {
      if (seen.has(a)) return;
      seen.add(a);
      steps.push({ title: sym ? sym.label : '대처법', text: a });
    });
  });
  ((t && t.actions) || []).forEach(a => {
    if (seen.has(a)) return;
    seen.add(a);
    steps.push({ title: '대처법', text: a });
  });

  (VOICE_LEVEL_STEPS[level] || VOICE_LEVEL_STEPS[2]).forEach(a => steps.push({ title: level >= 3 ? '병원으로 이동' : '다음 할 일', text: a }));
  steps.push({ title: '안내 끝', text: '안내가 끝났어요. 상태가 나빠지면 단계와 상관없이 바로 병원에 가세요.' });
  return steps;
}

function openVoiceGuide() {
  const t = (typeof lastTriage !== 'undefined') ? lastTriage : null;
  if (!t) { toast('먼저 AI 판정을 해 주세요'); return; }
  voiceGuide.steps = buildVoiceSteps(t);
  voiceGuide.idx = 0;
  closeVoiceGuide(true);

  const [bg] = (typeof TRIAGE_COLORS !== 'undefined' && TRIAGE_COLORS[t.level]) || ['#FF9F43'];
  const el = document.createElement('div');
  el.id = 'voice-guide';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '음성 응급처치 가이드');
  el.style.cssText = `position:fixed;inset:0;z-index:9999;display:flex;justify-content:center;background:rgba(0,0,0,0.45);`;
  const btn = 'border:none;border-radius:16px;font-family:inherit;font-weight:700;cursor:pointer;';
  el.innerHTML = `
    <div style="width:100%;max-width:430px;height:100%;background:#fff;display:flex;flex-direction:column;">
      <div style="background:${bg};color:#fff;padding:calc(env(safe-area-inset-top,0px) + 16px) 20px 18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:15px;font-weight:700;">음성 응급처치 가이드</div>
          <button onclick="closeVoiceGuide()" aria-label="닫기" style="${btn}background:rgba(255,255,255,0.25);color:#fff;width:36px;height:36px;border-radius:18px;font-size:18px;">✕</button>
        </div>
        <div id="vg-progress" style="display:flex;gap:4px;margin-top:14px;"></div>
      </div>
      <div style="flex:1;overflow-y:auto;padding:28px 24px;display:flex;flex-direction:column;justify-content:center;">
        <div id="vg-count" style="font-size:14px;color:var(--txt-mid);font-weight:600;"></div>
        <div id="vg-title" style="font-size:16px;color:${bg};font-weight:700;margin-top:6px;"></div>
        <div id="vg-text" aria-live="polite" style="font-size:26px;line-height:1.45;font-weight:700;color:var(--txt-hi);margin-top:10px;letter-spacing:-0.02em;word-break:keep-all;"></div>
      </div>
      <div style="padding:12px 20px calc(env(safe-area-inset-bottom,0px) + 18px);border-top:1px solid var(--border);">
        <label style="display:flex;align-items:center;gap:8px;font-size:14px;color:var(--txt-mid);margin-bottom:12px;cursor:pointer;">
          <input type="checkbox" id="vg-auto" ${voiceGuide.auto ? 'checked' : ''} onchange="voiceGuide.auto=this.checked" style="width:20px;height:20px;accent-color:var(--pink);">
          읽고 나면 자동으로 다음 단계로 넘기기
        </label>
        <div style="display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:8px;">
          <button onclick="voiceGuideMove(-1)" style="${btn}height:56px;background:var(--bg-2);color:var(--txt-hi);font-size:15px;">‹ 이전</button>
          <button id="vg-play" onclick="voiceGuideToggle()" style="${btn}height:56px;background:var(--bg-2);color:var(--txt-hi);font-size:15px;">다시 듣기</button>
          <button onclick="voiceGuideMove(1)" style="${btn}height:56px;background:${bg};color:#fff;font-size:16px;">다음 ›</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(el);

  // 안내 중에는 화면이 꺼지지 않게 (지원하는 브라우저만)
  if (navigator.wakeLock && navigator.wakeLock.request) {
    navigator.wakeLock.request('screen').then(l => { voiceGuide.wakeLock = l; }).catch(() => {});
  }
  if (!('speechSynthesis' in window)) toast('이 기기는 음성 읽기를 지원하지 않아 글로만 안내해요');
  showVoiceStep();
}

function showVoiceStep() {
  const s = voiceGuide.steps[voiceGuide.idx];
  if (!s) return;
  const n = voiceGuide.steps.length;
  document.getElementById('vg-count').textContent = `${voiceGuide.idx + 1} / ${n}`;
  document.getElementById('vg-title').textContent = s.title;
  document.getElementById('vg-text').textContent = s.text;
  document.getElementById('vg-progress').innerHTML = voiceGuide.steps.map((_, i) =>
    `<div style="flex:1;height:4px;border-radius:2px;background:${i <= voiceGuide.idx ? '#fff' : 'rgba(255,255,255,0.35)'};"></div>`).join('');
  speakVoiceStep();
}

function pickKoreanVoice() {
  const voices = window.speechSynthesis.getVoices() || [];
  return voices.find(v => /ko[-_]KR/i.test(v.lang) && /Yuna|유나|Google/i.test(v.name))
      || voices.find(v => /^ko/i.test(v.lang)) || null;
}

function speakVoiceStep() {
  clearTimeout(voiceGuide.timer);
  if (!('speechSynthesis' in window)) return;
  const s = voiceGuide.steps[voiceGuide.idx];
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(`${s.text}`);
  u.lang = 'ko-KR';
  u.rate = 0.95;
  const v = pickKoreanVoice();
  if (v) u.voice = v;
  const myIdx = voiceGuide.idx;
  u.onstart = () => { voiceGuide.speaking = true; setVoicePlayLabel(); };
  u.onend = () => {
    voiceGuide.speaking = false; setVoicePlayLabel();
    // 자동 넘김: 따라 할 시간 3초 주고 다음 단계
    if (voiceGuide.auto && myIdx === voiceGuide.idx && voiceGuide.idx < voiceGuide.steps.length - 1 && document.getElementById('voice-guide')) {
      voiceGuide.timer = setTimeout(() => voiceGuideMove(1), 3000);
    }
  };
  u.onerror = () => { voiceGuide.speaking = false; setVoicePlayLabel(); };
  window.speechSynthesis.speak(u);
}

function setVoicePlayLabel() {
  const b = document.getElementById('vg-play');
  if (b) b.textContent = voiceGuide.speaking ? '멈춤' : '다시 듣기';
}

function voiceGuideToggle() {
  if (voiceGuide.speaking && 'speechSynthesis' in window) {
    clearTimeout(voiceGuide.timer);
    window.speechSynthesis.cancel();
    voiceGuide.speaking = false;
    setVoicePlayLabel();
  } else {
    speakVoiceStep();
  }
}

function voiceGuideMove(d) {
  const next = voiceGuide.idx + d;
  if (next < 0) return;
  if (next >= voiceGuide.steps.length) { closeVoiceGuide(); return; }
  voiceGuide.idx = next;
  showVoiceStep();
}

function closeVoiceGuide(silent) {
  clearTimeout(voiceGuide.timer);
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  voiceGuide.speaking = false;
  if (voiceGuide.wakeLock) { voiceGuide.wakeLock.release().catch(() => {}); voiceGuide.wakeLock = null; }
  const el = document.getElementById('voice-guide');
  if (el) el.remove();
}
// 목소리 목록은 늦게 로드되는 브라우저가 있어 미리 한 번 불러 둠
if ('speechSynthesis' in window) { window.speechSynthesis.getVoices(); }


// =========================================================
// 2. 증상별 예상 진료비 (판정 결과 화면)
// =========================================================
// 증상 → 진료비 분류 (영수증 분류와 같은 이름)
const SYMPTOM_FEE_CATEGORY = {
  seizure: '신경계', collapse: '신경계', head_tilt: '신경계', paralysis: '신경계', sudden_blind: '신경계',
  toxin: '소화기', bloat: '소화기', blood_stool: '소화기', vomit: '소화기', belly_pain: '소화기',
  fracture: '외상/골절', leg_bleeding: '외상/골절', limp: '외상/골절', deep_wound: '외상/골절', bite: '외상/골절', burn: '외상/골절',
  hives: '피부/귀', face_swell: '피부/귀', eye_red: '피부/귀', ear_shake: '피부/귀', eye_out: '피부/귀',
  breathing: '기타 진료', blue_gum: '기타 진료', cough: '기타 진료', fever: '기타 진료', lethargy: '기타 진료', no_urine: '기타 진료',
};
// 분류별 기본 진료비 [낮음, 보통, 높음] (post-care.js의 BASE_FEE_BY_CATEGORY가 있으면 그 값을 씀)
const CP_BASE_FEE = {
  '소화기': [45000, 68000, 95000],
  '신경계': [85000, 120000, 165000],
  '외상/골절': [70000, 110000, 180000],
  '피부/귀': [35000, 52000, 75000],
  '기타 진료': [30000, 48000, 70000],
};
// 위험도가 높을수록 검사·처치·입원 가능성이 커져서 금액을 올림
const LEVEL_FEE_FACTOR = {
  4: { f: 2.2, note: '응급 처치·정밀 검사·입원 가능성 반영' },
  3: { f: 1.4, note: '혈액·영상 검사 가능성 반영' },
  2: { f: 1.0, note: '일반 진료 기준' },
  1: { f: 0.8, note: '진료가 필요 없을 수도 있어요' },
};

function isNightOrHoliday(d = new Date()) {
  const h = d.getHours();
  return h >= 21 || h < 9 || d.getDay() === 0;
}

// 판정 결과로 예상 진료비 계산 (다른 곳에서도 쓸 수 있게 따로 둠)
function estimateTriageFee(t, myReceipts = []) {
  const keys = (t && t.input && t.input.symptoms) || [];
  const cats = [...new Set(keys.map(k => SYMPTOM_FEE_CATEGORY[k]).filter(Boolean))];
  if (cats.length === 0) cats.push('기타 진료');
  const table = (typeof BASE_FEE_BY_CATEGORY !== 'undefined') ? BASE_FEE_BY_CATEGORY : CP_BASE_FEE;
  // 가장 비싼 분류 기준 + 분류가 여러 개면 하나당 20% 추가
  const main = cats.reduce((a, c) => ((table[c] || CP_BASE_FEE[c])[1] > (table[a] || CP_BASE_FEE[a])[1] ? c : a), cats[0]);
  const base = table[main] || CP_BASE_FEE[main];
  const lv = LEVEL_FEE_FACTOR[t.level] || LEVEL_FEE_FACTOR[2];
  const night = isNightOrHoliday();
  const factor = lv.f * (1 + 0.2 * (cats.length - 1)) * (night ? 1.3 : 1);
  let [low, mid, high] = base.map(v => cpRound(v * factor));

  // 내 영수증 중 같은 분류가 있으면 보통 금액에 섞어서 현실에 가깝게
  const mine = myReceipts.filter(r => cats.includes(r.category) && Number(r.amount) > 0).map(r => Number(r.amount));
  const myAvg = mine.length ? Math.round(mine.reduce((a, b) => a + b, 0) / mine.length) : null;
  if (myAvg) {
    mid = cpRound((mid * 2 + myAvg * lv.f) / 3);
    low = Math.min(low, mid); high = Math.max(high, mid);
  }
  return { cats, main, low, mid, high, night, levelNote: lv.note, myAvg, myCount: mine.length };
}

let cpReceiptsCache = null;
async function cpLoadMyReceipts(force = false) {
  if (cpReceiptsCache && !force) return cpReceiptsCache;
  try {
    if (typeof supabaseClient === 'undefined') return [];
    const { data: u } = await supabaseClient.auth.getUser();
    if (!u || !u.user) return [];
    const { data, error } = await supabaseClient.from('receipts').select('*').order('visit_date', { ascending: false });
    if (error) { console.warn('[care-plus] 영수증 불러오기 실패', error); return []; }
    cpReceiptsCache = data || [];
    return cpReceiptsCache;
  } catch (e) { return []; }
}
// 선택한 반려동물 영수증만 (pet_id가 있으면 pet_id로, 없으면 이름으로)
function cpReceiptsForPet(list, pet) {
  if (!pet) return list;
  const hasPetId = list.some(r => r.pet_id !== undefined && r.pet_id !== null);
  return list.filter(r => hasPetId ? r.pet_id === pet.id : (!r.pet_name || r.pet_name === pet.name));
}

async function renderTriageFeeCard(t) {
  const scroll = document.querySelector('#tr-screen .tr-scroll');
  if (!scroll || !t) return;
  let card = document.getElementById('tr-fee-card');
  if (!card) {
    card = document.createElement('section');
    card.id = 'tr-fee-card';
    card.className = 'tr-section';
    // '가까운 병원' 카드 바로 다음에 넣기
    const hospSec = document.getElementById('tr-hospital-list');
    const anchor = hospSec ? hospSec.closest('section') : null;
    if (anchor) anchor.insertAdjacentElement('afterend', card); else scroll.appendChild(card);
  }
  const all = await cpLoadMyReceipts();
  const fee = estimateTriageFee(t, cpReceiptsForPet(all, cpPet()));
  const ins = loadMyInsurance();
  let insLine = '';
  if (ins.has) {
    const cover = calcClaim(fee.mid, ins, fee.main);
    insLine = `<div style="margin-top:12px;padding:12px 14px;border-radius:14px;background:var(--bg-2);font-size:14px;color:var(--txt-hi);line-height:1.6;">
      내 보험 적용 시 <b>예상 보험금 ${cpWon(cover)}</b> · 내 부담 약 <b>${cpWon(fee.mid - cover)}</b>
      <div style="font-size:12px;color:var(--txt-mid);">보상 ${ins.ratio}% · 자기부담 ${cpWon(ins.deductible)} 기준</div></div>`;
  } else {
    insLine = `<div style="margin-top:10px;font-size:13px;color:var(--txt-mid);">보험이 있다면 <span onclick="go('insurance')" style="color:var(--pink);font-weight:700;cursor:pointer;">보험 정보 입력하기 ›</span></div>`;
  }
  card.innerHTML = `
    <div class="tr-h-row"><div class="tr-h">예상 진료비</div><span class="tr-chip">${cpEsc(fee.cats.join(' · '))}</span></div>
    <div style="font-size:28px;font-weight:800;color:var(--txt-hi);letter-spacing:-0.02em;font-variant-numeric:tabular-nums;">${cpWon(fee.mid)}</div>
    <div style="font-size:14px;color:var(--txt-mid);margin-top:2px;">보통 ${cpWon(fee.low)} ~ ${cpWon(fee.high)}</div>
    <div class="tr-list" style="margin-top:12px;">
      <div>${cpEsc(fee.levelNote)}</div>
      ${fee.night ? '<div>야간·휴일 진료 할증(약 30%) 반영</div>' : ''}
      ${fee.myAvg ? `<div>내 지난 ${cpEsc(fee.main)} 진료 평균 ${cpWon(fee.myAvg)} (${fee.myCount}건) 반영</div>` : ''}
    </div>
    ${insLine}
    <div style="font-size:12px;color:var(--txt-lo);margin-top:10px;">지역 평균 진료비와 내 영수증으로 계산한 참고 금액이에요. 실제 금액은 병원과 검사 내용에 따라 달라요.</div>`;
}

// 판정 결과 화면에 버튼·진료비 카드 붙이기
function enhanceTriageResult() {
  const t = (typeof lastTriage !== 'undefined') ? lastTriage : null;
  if (!t) return;
  // '지금 해야 할 일' 카드 아래 음성 안내 버튼
  if (!document.getElementById('tr-voice-btn')) {
    const warn = document.getElementById('tr-warning');
    if (warn) {
      const b = document.createElement('button');
      b.id = 'tr-voice-btn';
      b.className = 'btn';
      b.style.cssText = 'margin-top:12px;width:100%;height:50px;border-radius:14px;background:var(--lv-bg);color:#fff;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;gap:8px;';
      b.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14"/></svg>음성으로 응급처치 안내 듣기`;
      b.onclick = openVoiceGuide;
      warn.insertAdjacentElement('afterend', b);
    }
  }
  renderTriageFeeCard(t);
}

if (typeof renderTriageResult === 'function') {
  const _cpRenderTriageResult = renderTriageResult;
  renderTriageResult = function (result) {
    _cpRenderTriageResult(result);
    try { enhanceTriageResult(); } catch (e) { console.warn('[care-plus] 결과 화면 추가 실패', e); }
  };
}


// =========================================================
// 3. 보험금·실부담금 계산 + 펫보험 추천
// =========================================================
// 내 보험 정보는 이 기기에만 저장 (계정별로 나눠 저장)
const INS_KEY = 'veti-my-insurance';
const INS_DEFAULT = { has: false, name: '', ratio: 70, deductible: 10000, limit: 300000 };
let cpUserId = null;

function loadMyInsurance() {
  try {
    const all = JSON.parse(localStorage.getItem(INS_KEY) || '{}');
    const pet = cpPet();
    const key = `${cpUserId || 'guest'}:${pet ? pet.id : 'none'}`;
    return { ...INS_DEFAULT, ...(all[key] || {}) };
  } catch (e) { return { ...INS_DEFAULT }; }
}
function saveMyInsurance(ins) {
  try {
    const all = JSON.parse(localStorage.getItem(INS_KEY) || '{}');
    const pet = cpPet();
    all[`${cpUserId || 'guest'}:${pet ? pet.id : 'none'}`] = ins;
    localStorage.setItem(INS_KEY, JSON.stringify(all));
  } catch (e) {}
}

// 보험금 계산: (진료비 − 자기부담금) × 보상비율, 1회 한도까지. 예방접종은 보장 안 됨
function calcClaim(amount, ins, category) {
  if (!ins || amount <= 0) return 0;
  if (category === '예방접종') return 0;
  const raw = Math.max(0, amount - ins.deductible) * (ins.ratio / 100);
  return Math.round(ins.limit > 0 ? Math.min(raw, ins.limit) : raw);
}

// 추천용 보험 유형 (보험사 상품이 아니라 시장에 흔한 구성 3가지. 월 보험료는 예시 금액)
const INS_PLANS = [
  { id: 'basic',    name: '실속형', ratio: 70, deductible: 30000, limit: 150000, monthly: { dog: 18000, cat: 14000 },
    pitch: '큰 병에 대비하고 보험료는 아끼고 싶을 때' },
  { id: 'standard', name: '표준형', ratio: 70, deductible: 10000, limit: 300000, monthly: { dog: 28000, cat: 21000 },
    pitch: '병원을 자주 가는 편일 때' },
  { id: 'premium',  name: '든든형', ratio: 90, deductible: 10000, limit: 500000, monthly: { dog: 42000, cat: 32000 },
    pitch: '수술·입원처럼 큰 진료가 있었거나 노령일 때' },
];
function planMonthly(plan, pet) {
  const kind = pet && pet.species === '고양이' ? 'cat' : 'dog';
  const age = pet && pet.age_years !== null && pet.age_years !== undefined ? Number(pet.age_years) : 3;
  const ageF = age >= 10 ? 2.2 : age >= 7 ? 1.7 : age >= 3 ? 1.3 : 1.0;
  return cpRound(plan.monthly[kind] * ageF, 100);
}

// 최근 12개월 영수증만 (없으면 전체)
function recentYear(list) {
  const from = new Date(); from.setFullYear(from.getFullYear() - 1);
  const iso = from.toISOString().slice(0, 10);
  const r = list.filter(x => String(x.visit_date || '') >= iso);
  return r.length ? { list: r, label: '최근 1년' } : { list, label: '전체 기간' };
}

async function renderInsuranceScreen() {
  const screen = document.querySelector('[data-s="insurance"] .scroll');
  if (!screen) return;
  const { data: u } = (typeof supabaseClient !== 'undefined') ? await supabaseClient.auth.getUser() : { data: null };
  cpUserId = u && u.user ? u.user.id : null;
  const pet = cpPet();
  const petName = pet ? pet.name : '우리 아이';

  if (!cpUserId) {
    screen.innerHTML = `<div class="card" style="text-align:center;line-height:1.7;color:var(--txt-mid);">
      로그인하면 내 영수증으로 보험금을 계산하고<br>맞는 보험 유형을 추천해 드려요.
      <button class="btn btn-pink" style="margin-top:14px;" onclick="go('login')">로그인하기</button></div>`;
    return;
  }

  screen.innerHTML = `<div class="card" style="text-align:center;color:var(--txt-mid);">영수증을 불러오는 중이에요</div>`;
  const all = cpReceiptsForPet(await cpLoadMyReceipts(true), pet);
  const ins = loadMyInsurance();
  const { list, label } = recentYear(all);
  const total = list.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  // 분류별 합계
  const byCat = {};
  list.forEach(r => { const c = r.category || '기타 진료'; byCat[c] = (byCat[c] || 0) + (Number(r.amount) || 0); });
  const catRows = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  // ① 요약 카드
  let html = `
    <div class="card" style="margin-bottom:12px;">
      <div style="font-size:14px;color:var(--txt-mid);">${cpEsc(petName)}의 ${label} 진료비</div>
      <div style="font-size:28px;font-weight:800;color:var(--txt-hi);font-variant-numeric:tabular-nums;margin-top:2px;">${cpWon(total)}</div>
      <div style="font-size:13px;color:var(--txt-mid);">영수증 ${list.length}건</div>
      ${catRows.length ? `<div style="margin-top:12px;">${catRows.map(([c, v]) => `
        <div style="display:flex;align-items:center;gap:10px;margin-top:6px;font-size:13px;">
          <span style="width:64px;color:var(--txt-mid);">${cpEsc(c)}</span>
          <div style="flex:1;height:8px;border-radius:4px;background:var(--bg-2);overflow:hidden;"><div style="width:${total ? Math.round(v / total * 100) : 0}%;height:100%;background:var(--pink);"></div></div>
          <span style="width:84px;text-align:right;font-variant-numeric:tabular-nums;color:var(--txt-hi);">${cpWon(v)}</span>
        </div>`).join('')}</div>` : ''}
    </div>`;

  // ② 내 보험 설정
  const opt = (vals, cur, fmt) => vals.map(v => `<option value="${v}" ${Number(cur) === v ? 'selected' : ''}>${fmt(v)}</option>`).join('');
  html += `
    <div class="card" style="margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div style="font-size:16px;font-weight:700;color:var(--txt-hi);">내 펫보험</div>
        <label style="display:flex;align-items:center;gap:6px;font-size:14px;color:var(--txt-mid);cursor:pointer;">
          <input type="checkbox" id="ins-has" ${ins.has ? 'checked' : ''} onchange="onInsuranceFormChange()" style="width:20px;height:20px;accent-color:var(--pink);">가입했어요
        </label>
      </div>
      <div id="ins-form" style="display:${ins.has ? 'grid' : 'none'};grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
        <input class="input" id="ins-name" placeholder="보험 이름 (선택)" value="${cpEsc(ins.name)}" onchange="onInsuranceFormChange()" style="grid-column:1 / -1;">
        <label style="font-size:12px;color:var(--txt-mid);">보상 비율<select class="input" id="ins-ratio" onchange="onInsuranceFormChange()">${opt([50, 60, 70, 80, 90, 100], ins.ratio, v => v + '%')}</select></label>
        <label style="font-size:12px;color:var(--txt-mid);">1회 자기부담금<select class="input" id="ins-deductible" onchange="onInsuranceFormChange()">${opt([0, 10000, 20000, 30000, 50000], ins.deductible, v => v ? cpWon(v) : '없음')}</select></label>
        <label style="font-size:12px;color:var(--txt-mid);grid-column:1 / -1;">1회(1일) 보상 한도<select class="input" id="ins-limit" onchange="onInsuranceFormChange()">${opt([150000, 200000, 300000, 500000, 0], ins.limit, v => v ? cpWon(v) : '한도 없음')}</select></label>
      </div>
      <div style="font-size:12px;color:var(--txt-lo);margin-top:8px;">보험 정보는 이 기기에만 저장돼요. 약관의 보상 비율과 자기부담금을 넣어 주세요.</div>
    </div>`;

  // ③ 보험금·실부담금 계산
  if (ins.has) {
    const rows = list.map(r => ({ r, claim: calcClaim(Number(r.amount) || 0, ins, r.category) }));
    const claimSum = rows.reduce((s, x) => s + x.claim, 0);
    html += `
      <div class="card" style="margin-bottom:12px;">
        <div style="font-size:16px;font-weight:700;color:var(--txt-hi);">${label} 예상 보험금</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px;">
          <div style="background:var(--pink-soft);border-radius:14px;padding:12px;"><div style="font-size:12px;color:var(--txt-mid);">받을 보험금</div><div style="font-size:20px;font-weight:800;color:var(--pink);font-variant-numeric:tabular-nums;">${cpWon(claimSum)}</div></div>
          <div style="background:var(--bg-2);border-radius:14px;padding:12px;"><div style="font-size:12px;color:var(--txt-mid);">실제 내 부담</div><div style="font-size:20px;font-weight:800;color:var(--txt-hi);font-variant-numeric:tabular-nums;">${cpWon(total - claimSum)}</div></div>
        </div>
        ${rows.length ? `<div style="margin-top:12px;">${rows.map(({ r, claim }) => `
          <div style="display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid var(--border);font-size:13px;">
            <div style="min-width:0;"><div style="color:var(--txt-hi);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${cpEsc(r.hospital_name)}</div>
              <div style="color:var(--txt-mid);">${cpEsc(String(r.visit_date || '').replaceAll('-', '.'))} · ${cpEsc(r.category || '')} · ${cpWon(r.amount)}</div></div>
            <div style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;"><div style="color:var(--pink);font-weight:700;">+${cpWon(claim)}</div>
              <div style="color:var(--txt-lo);font-size:12px;">${claim === 0 && r.category === '예방접종' ? '보장 제외' : '부담 ' + cpWon((Number(r.amount) || 0) - claim)}</div></div>
          </div>`).join('')}</div>
          <button class="btn btn-soft" style="margin-top:12px;" onclick="copyClaimSummary()">보험 청구용 내역 복사</button>` : ''}
      </div>`;
  }

  // ④ 보험 유형 추천
  const plans = INS_PLANS.map(p => {
    const monthly = planMonthly(p, pet);
    const yearPremium = monthly * 12;
    const yearClaim = list.reduce((s, r) => s + calcClaim(Number(r.amount) || 0, p, r.category), 0);
    return { ...p, monthlyFee: monthly, yearPremium, yearClaim, net: yearClaim - yearPremium };
  });
  let best;
  if (list.length === 0) best = plans[0];
  else best = [...plans].sort((a, b) => b.net - a.net)[0];
  // 노령·큰 진료 이력이 있으면 든든형을 우선 고려
  const age = pet && pet.age_years !== null && pet.age_years !== undefined ? Number(pet.age_years) : null;
  const bigVisit = list.some(r => Number(r.amount) >= 300000);
  if ((bigVisit || (age !== null && age >= 8)) && best.id === 'basic') best = plans.find(p => p.id === 'standard');

  const tips = [];
  if (byCat['외상/골절']) tips.push('외상·골절 진료가 있어요. 슬개골·골절 보장이 기본에 들어 있는지 확인하세요.');
  if (byCat['피부/귀']) tips.push('피부·귀 진료가 있어요. 피부병이 보장 제외인 상품이 많으니 약관을 확인하세요.');
  if (byCat['신경계']) tips.push('신경계 진료는 MRI 등 검사비가 커요. 1회 한도가 높은 쪽이 유리해요.');
  if (age !== null && age >= 8) tips.push(`${age}세는 가입 나이 제한이 있는 상품이 있어요. 가입 가능 나이를 먼저 확인하세요.`);
  if (list.length === 0) tips.push('영수증을 등록하면 내 진료 기록으로 계산해서 추천이 더 정확해져요.');

  html += `
    <div style="font-size:16px;font-weight:700;color:var(--txt-hi);margin:20px 4px 4px;">${cpEsc(petName)}에게 맞는 보험 유형</div>
    <div style="font-size:13px;color:var(--txt-mid);margin:0 4px 10px;">${list.length ? `${label} 영수증 ${list.length}건에 각 보험을 적용해 비교했어요` : '영수증이 없어서 보험료 기준으로 보여 드려요'}</div>
    ${plans.map(p => `
      <div class="ins-card ${p.id === best.id ? 'top' : ''}" style="margin-bottom:10px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <div><div style="font-size:15px;font-weight:700;color:var(--txt-hi);">${p.name}</div>
            <div style="font-size:12px;color:var(--txt-mid);">보상 ${p.ratio}% · 자기부담 ${cpWon(p.deductible)} · 1일 한도 ${cpWon(p.limit)}</div></div>
          ${p.id === best.id ? '<span class="badge badge-pink" style="white-space:nowrap;flex-shrink:0;">추천</span>' : ''}
        </div>
        <div style="font-size:13px;color:var(--txt-mid);line-height:1.7;">
          월 약 ${cpWon(p.monthlyFee)} (1년 ${cpWon(p.yearPremium)})<br>
          ${list.length ? `내 영수증 기준 받을 보험금 <b style="color:var(--txt-hi);">${cpWon(p.yearClaim)}</b> · ${p.net >= 0 ? `<span style="color:#23A35C;font-weight:700;">${cpWon(p.net)} 이득</span>` : `보험료가 ${cpWon(-p.net)} 더 많음`}<br>` : ''}
          ${cpEsc(p.pitch)}
        </div>
      </div>`).join('')}
    ${tips.length ? `<div class="card" style="margin-top:4px;"><div style="font-size:14px;font-weight:700;color:var(--txt-hi);margin-bottom:6px;">가입 전에 확인할 것</div>
      <div class="tr-list">${tips.map(x => `<div>${cpEsc(x)}</div>`).join('')}</div></div>` : ''}
    <div style="font-size:12px;color:var(--txt-lo);line-height:1.6;margin:12px 4px 20px;">
      보험료는 ${pet && pet.species === '고양이' ? '고양이' : '강아지'} ${age !== null ? age + '세' : ''} 기준 예시 금액이에요. 실제 보험료와 보장은 보험사·품종·특약에 따라 달라요.
      보험금은 (진료비 − 자기부담금) × 보상 비율, 1일 한도까지로 계산했고 예방접종은 보장에서 뺐어요.
    </div>`;

  screen.innerHTML = html;
}

function onInsuranceFormChange() {
  const has = document.getElementById('ins-has').checked;
  const ins = {
    has,
    name: (document.getElementById('ins-name')?.value || '').trim(),
    ratio: Number(document.getElementById('ins-ratio')?.value || INS_DEFAULT.ratio),
    deductible: Number(document.getElementById('ins-deductible')?.value ?? INS_DEFAULT.deductible),
    limit: Number(document.getElementById('ins-limit')?.value ?? INS_DEFAULT.limit),
  };
  saveMyInsurance(ins);
  renderInsuranceScreen();
}

async function copyClaimSummary() {
  const pet = cpPet();
  const ins = loadMyInsurance();
  const { list } = recentYear(cpReceiptsForPet(await cpLoadMyReceipts(), pet));
  const lines = list.map(r => `${r.visit_date} | ${r.hospital_name} | ${r.category || ''} | ${cpWon(r.amount)} | 예상 보험금 ${cpWon(calcClaim(Number(r.amount) || 0, ins, r.category))}`);
  const text = `[VETi 보험 청구 내역] ${pet ? pet.name : ''}${ins.name ? ' · ' + ins.name : ''}\n${lines.join('\n')}`;
  try { await navigator.clipboard.writeText(text); toast('청구 내역을 복사했어요'); }
  catch (e) { toast('복사를 못 했어요. 길게 눌러 직접 복사해 주세요'); }
}

// 화면 이동을 감싸서 보험 화면이 열릴 때마다 최신 데이터로 그림
if (typeof go === 'function') {
  const _cpGo = go;
  go = function (id) {
    _cpGo(id);
    if (id === 'insurance') renderInsuranceScreen();
    if (id !== 'triage-result' && document.getElementById('voice-guide')) closeVoiceGuide();
  };
}
// 영수증을 새로 저장·수정하면 다음 계산 때 다시 불러오도록 캐시 비우기
if (typeof loadReceipts === 'function') {
  const _cpLoadReceipts = loadReceipts;
  loadReceipts = async function (...args) { cpReceiptsCache = null; return _cpLoadReceipts.apply(this, args); };
}
if (typeof supabaseClient !== 'undefined') {
  supabaseClient.auth.onAuthStateChange((event, session) => {
    cpUserId = session && session.user ? session.user.id : null;
    cpReceiptsCache = null;
  });
}
