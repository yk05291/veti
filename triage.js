// =========================================================
// VETi AI 위험도 판정(triage) · 담당: 이다혜
// 위험도: 4단계 = 가장 위험(즉시 응급실), 1단계 = 가장 안전(가정 관찰)
// 규칙 기반으로 1~4단계 위험도를 계산해 결과 화면에 보여줌
// 2단계(다음): 판정 기록을 Supabase triage 테이블에 저장
// 3단계(다음): Supabase Edge Function으로 AI 판정 호출
// index.html의 기존 startAnalysis()를 이 파일의 startAnalysis()가 덮어씁니다.
// =========================================================

// 부위별 문진 질문. score 4 = 그 증상 하나만으로 4단계(즉시 응급실)
// key는 부위끼리 겹치지 않게 짓고, 판정 기록·AI 요청에 그대로 쓰입니다.
const TRIAGE_QUESTIONS = {
  body: { name: '전신', items: [
    { key: 'seizure',      label: '발작 / 경련',                     score: 4 },
    { key: 'collapse',     label: '쓰러짐 / 불러도 반응이 없음',       score: 4 },
    { key: 'toxin',        label: '먹으면 안 되는 것 섭취 (초콜릿·포도·약 등)', score: 3 },
    { key: 'fever',        label: '몸이 뜨겁고 떨림',                 score: 2 },
    { key: 'lethargy',     label: '무기력 / 식욕 저하',               score: 1 },
  ]},
  head: { name: '머리 · 목', items: [
    { key: 'breathing',    label: '호흡 곤란 / 입 벌리고 헐떡임',      score: 4 },
    { key: 'blue_gum',     label: '잇몸·혀가 파랗거나 하얗게 변함',    score: 4 },
    { key: 'face_swell',   label: '얼굴·주둥이가 갑자기 부음',         score: 3 },
    { key: 'head_tilt',    label: '고개가 기울고 비틀거림',            score: 3 },
    { key: 'cough',        label: '기침 / 켁켁거림',                  score: 2 },
  ]},
  belly: { name: '복부', items: [
    { key: 'bloat',        label: '배가 빵빵하게 부풀고 헛구역질',      score: 4 },
    { key: 'no_urine',     label: '소변을 못 보거나 계속 힘줌',         score: 3 },
    { key: 'blood_stool',  label: '피 섞인 구토 / 혈변',               score: 3 },
    { key: 'vomit',        label: '구토 / 설사',                      score: 2 },
    { key: 'belly_pain',   label: '배를 만지면 아파함',                score: 2 },
  ]},
  leg: { name: '다리 · 발', items: [
    { key: 'paralysis',    label: '갑자기 뒷다리를 못 씀 (마비)',       score: 4 },
    { key: 'fracture',     label: '다리가 휘어 보임 / 골절 의심',       score: 3 },
    { key: 'leg_bleeding', label: '발·다리 출혈',                      score: 3 },
    { key: 'limp',         label: '다리를 절거나 딛지 못함',            score: 2 },
  ]},
  skin: { name: '피부', items: [
    { key: 'deep_wound',   label: '깊은 상처 / 멈추지 않는 출혈',       score: 3 },
    { key: 'bite',         label: '다른 동물·뱀·벌에 물림/쏘임',        score: 3 },
    { key: 'burn',         label: '화상',                             score: 3 },
    { key: 'hives',        label: '두드러기 / 피부가 붓고 붉어짐',      score: 2 },
  ]},
  eye: { name: '눈 · 귀', items: [
    { key: 'eye_out',      label: '눈알이 튀어나옴',                   score: 4 },
    { key: 'sudden_blind', label: '갑자기 앞을 못 보는 것 같음',        score: 3 },
    { key: 'eye_red',      label: '눈을 못 뜨거나 심하게 충혈',          score: 2 },
    { key: 'ear_shake',    label: '귀를 긁고 머리를 계속 흔듦',          score: 1 },
  ]},
};

// key로 질문 찾기 쉽게 한 줄로 펼친 표
const TRIAGE_SYMPTOMS = Object.fromEntries(
  Object.entries(TRIAGE_QUESTIONS).flatMap(([area, g]) =>
    g.items.map(q => [q.key, { ...q, area, areaName: g.name }]))
);

// 위험도 단계별 화면 정보
const TRIAGE_LEVELS = {
  4: { emoji: '🔴', name: '4단계 · 위급', desc: '지금 바로 응급실로 가야 해요', color: 'var(--danger)', short: '즉시 응급실',
       warning: '집에서 처치하지 말고 바로 이동하세요' },
  3: { emoji: '🟠', name: '3단계 · 주의', desc: '빠른 시간 내 병원 방문이 필요해요', color: 'var(--warn)', short: '빠른 병원 방문',
       warning: '집에서 처치하지 말고 서둘러 이동하세요' },
  2: { emoji: '🟡', name: '2단계 · 관찰 필요', desc: '오늘 안에 진료를 받아 보세요', color: '#C9A100', short: '당일 내 진료',
       warning: '증상이 심해지면 바로 병원으로 가세요' },
  1: { emoji: '🟢', name: '1단계 · 안정', desc: '집에서 지켜봐도 괜찮아요', color: '#34C759', short: '가정 관찰 가능',
       warning: '변화가 있으면 다시 판정해 주세요' },
};

// 증상별 즉시 대처법
const TRIAGE_ACTIONS = {
  seizure:      ['주변 물건을 치워 다치지 않게 하기', '입에 손이나 물건 넣지 않기', '발작 시간 재고 영상 찍어 두기'],
  collapse:     ['기도가 막히지 않게 옆으로 눕히기', '담요로 감싸 체온 유지하며 바로 이동'],
  toxin:        ['억지로 토하게 하지 않기', '먹은 것·포장지를 챙겨 병원에 가져가기'],
  fever:        ['시원한 곳에 두고 젖은 수건으로 발바닥 식히기', '얼음물에 담그지 않기'],
  lethargy:     ['조용하고 따뜻한 곳에서 쉬게 하기', '물 마시는 양과 소변 횟수 기록하기'],
  breathing:    ['목줄·옷 풀어 주고 시원한 곳에 두기', '안거나 누르지 말고 편한 자세 유지'],
  blue_gum:     ['움직임을 최소화하고 즉시 이동', '이동 중 호흡 확인하기'],
  face_swell:   ['알레르기 원인(벌레·새 음식) 떠올려 두기', '숨소리가 거칠어지면 즉시 이동'],
  head_tilt:    ['높은 곳·계단에서 떨어지지 않게 하기', '어두운 곳에서 쉬게 하기'],
  cough:        ['목줄 대신 하네스 사용', '기침 장면 영상 찍어 두기'],
  bloat:        ['음식·물 주지 않기', '배를 누르지 말고 바로 이동 (위 꼬임 위험)'],
  no_urine:     ['마지막 소변 시간 기록하기', '배를 누르지 말고 이동'],
  blood_stool:  ['구토물·변 사진 찍어 두기', '음식·물 잠시 제한'],
  vomit:        ['물·음식 잠시 제한 (구토 악화 방지)', '구토물 사진 찍어 두기', '복부 압박 금지'],
  belly_pain:   ['배를 만지지 말고 편한 자세 유지', '음식 주지 않기'],
  paralysis:    ['허리를 펴서 평평한 판 위에 눕혀 이동', '안을 때 허리가 휘지 않게'],
  fracture:     ['다친 다리를 펴거나 맞추려 하지 않기', '수건으로 감싸 움직이지 않게 이동'],
  leg_bleeding: ['깨끗한 거즈로 5분 이상 눌러 지혈', '멈추지 않으면 압박한 채로 이동'],
  limp:         ['산책·뛰기 멈추고 쉬게 하기', '발바닥 이물질·상처 확인'],
  deep_wound:   ['깨끗한 거즈로 눌러 지혈', '연고·소독약 바르지 말고 덮어서 이동'],
  bite:         ['물린 곳을 심장보다 낮게', '뱀이라면 움직임을 최소화하고 즉시 이동'],
  burn:         ['미지근한 물로 10분 식히기', '연고·얼음 사용하지 않기'],
  hives:        ['새로 먹은 음식·약 확인', '얼굴이 붓거나 숨이 거칠어지면 즉시 이동'],
  eye_out:      ['눈을 깨끗한 젖은 거즈로 덮기', '눈을 넣으려 하지 말고 즉시 이동'],
  sudden_blind: ['가구 배치 바꾸지 말고 안전한 곳에 두기'],
  eye_red:      ['눈을 비비지 못하게 하기 (넥카라)', '사람용 안약 쓰지 않기'],
  ear_shake:    ['귀 안을 면봉으로 파지 않기', '냄새·분비물 확인'],
};

// 마지막 판정 결과 (다음 단계에서 저장·공유할 때 씀)
let lastTriage = null;

// ---------------------------------------------------------
// 1. 입력 화면에서 선택한 값 읽기
// ---------------------------------------------------------
function readTriageInput() {
  const screen = document.querySelector('[data-s="triage-input"]');
  const areas = [...screen.querySelectorAll('.symptom-pill.on[data-area]')].map(p => p.dataset.area);
  const symptoms = [...screen.querySelectorAll('#triage-questions .check-item[data-sym]')]
    .filter(item => item.querySelector('.checkbox').classList.contains('on'))
    .map(item => item.dataset.sym);
  const bodyParts = areas.map(a => TRIAGE_QUESTIONS[a].name);
  const durationEl = document.getElementById('triage-duration');
  const duration = durationEl ? durationEl.value : '';
  return { areas, bodyParts, symptoms, duration };
}

// 부위 버튼 누르면 그 부위 질문을 보이게/숨기게 (이미 체크한 답은 유지)
function toggleTriageArea(el) {
  el.classList.toggle('on');
  renderTriageQuestions();
}

const CHECK_SVG = '<svg width="12" height="10" viewBox="0 0 12 10" fill="none"><path d="M1 5l3.5 3.5L11 1" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderTriageQuestions() {
  const box = document.getElementById('triage-questions');
  if (!box) return;
  const checked = new Set([...box.querySelectorAll('.check-item[data-sym]')]
    .filter(i => i.querySelector('.checkbox').classList.contains('on'))
    .map(i => i.dataset.sym));
  const areas = [...document.querySelectorAll('[data-s="triage-input"] .symptom-pill.on[data-area]')].map(p => p.dataset.area);

  if (areas.length === 0) {
    box.innerHTML = '<div style="padding:16px 0;font-size:14px;color:var(--txt-mid);text-align:center;">위에서 증상 부위를 골라 주세요</div>';
    return;
  }
  box.innerHTML = areas.map(area => {
    const g = TRIAGE_QUESTIONS[area];
    return `<div style="font-size:12px;font-weight:700;color:var(--pink);padding:12px 0 2px;">${g.name}</div>` +
      g.items.map(q => `
        <div class="check-item" data-sym="${q.key}" onclick="toggleCheck(this)">
          <div class="checkbox${checked.has(q.key) ? ' on' : ''}">${checked.has(q.key) ? CHECK_SVG : ''}</div>
          <span style="font-size:15px;color:var(--txt-hi);">${q.label}</span>
        </div>`).join('');
  }).join('');
}

// 페이지가 열리면 기본 부위(전신) 질문 그리기
renderTriageQuestions();

// ---------------------------------------------------------
// 2. 규칙 기반 위험도 계산 (1 = 가장 위급, 4 = 가장 안정)
// ---------------------------------------------------------
function judgeTriageByRules(input, pet) {
  const reasons = [];
  const picked = input.symptoms.filter(key => TRIAGE_SYMPTOMS[key]).map(key => TRIAGE_SYMPTOMS[key]);

  if (picked.length === 0) {
    return { level: 1, reasons: ['선택한 위험 증상이 없어요'], actions: ['평소와 다른 점이 있는지 지켜보기', '증상이 생기면 다시 판정하기'] };
  }

  let total = picked.reduce((sum, s) => sum + s.score, 0);
  const maxScore = Math.max(...picked.map(s => s.score));
  reasons.push(`[${[...new Set(picked.map(s => s.areaName))].join(', ')}] ` + picked.map(s => s.label).join(' + ') + (picked.length > 1 ? ' 조합' : ''));

  // 시간이 오래될수록 위험도 올림
  if (input.duration === '1 ~ 3시간' || input.duration === '3시간 이상') {
    total += 1;
    reasons.push(`증상 지속 ${input.duration}`);
  } else if (input.duration) {
    reasons.push(`증상 발생 ${input.duration}`);
  }

  // 반려동물 정보 반영 (나이, 기저질환)
  if (pet) {
    const age = Number(pet.age_years);
    if (!Number.isNaN(age) && pet.age_years !== null && (age < 1 || age >= 10)) {
      total += 1;
      reasons.push(`${age < 1 ? '어린' : '노령'} 나이(${age}세) 반영`);
    }
    if (pet.disease && pet.disease.trim()) {
      total += 1;
      reasons.push(`기저질환(${pet.disease.trim()}) 반영`);
    }
  }

  // 숫자가 클수록 위험 (4 = 위급, 1 = 안정)
  let level;
  if (maxScore >= 4 || total >= 5) level = 4;
  else if (total >= 3) level = 3;
  else if (total >= 2) level = 2;
  else level = 1;

  const actions = picked.flatMap(s => TRIAGE_ACTIONS[s.key] || []).slice(0, 4);
  return { level, reasons, actions };
}

// ---------------------------------------------------------
// 3. 결과 화면 채우기
// ---------------------------------------------------------
// 단계별 화면 색 (히어로 배경 / 진한 글자색)
const TRIAGE_COLORS = {
  4: ['#FF5A6E', '#E03A50'],
  3: ['#FF9F43', '#E07F22'],
  2: ['#F2B731', '#B8860B'],
  1: ['#3DC97A', '#23A35C'],
};

function renderTriageResult(result) {
  const info = TRIAGE_LEVELS[result.level];
  const [bg, dark] = TRIAGE_COLORS[result.level];
  const screen = document.getElementById('tr-screen');
  screen.style.setProperty('--lv-bg', bg);
  screen.style.setProperty('--lv-dark', dark);

  // 히어로: 단계, 설명, 반려동물, 마스코트, 단계 막대
  const pet = typeof currentPet !== 'undefined' && currentPet ? currentPet.name : '';
  document.getElementById('tr-pet-line').textContent = pet ? `${pet}의 판정 결과예요` : '방금 판정한 결과예요';
  document.getElementById('tr-risk-label').textContent = info.name;
  document.getElementById('tr-risk-desc').textContent = info.desc;
  // 단계별 마스코트 표정 (4·3 걱정, 2 기본, 1 웃음)
  const mascot = { 4: 'mascot-worried', 3: 'mascot-worried', 2: 'mascot-neutral', 1: 'mascot-smile' }[result.level];
  document.getElementById('tr-risk-emoji').innerHTML = `<img class="mascot" src="assets/${mascot}.png" alt="">`;
  document.getElementById('tr-meter').innerHTML = [1, 2, 3, 4]
    .map(lv => `<div class="${lv <= result.level ? 'on' : ''}">${lv}단계</div>`).join('');

  // 지금 할 일: 앞의 3개를 큰 번호 단계로
  document.getElementById('tr-quick-actions').innerHTML = result.actions.slice(0, 3).map((a, i) =>
    `<div class="tr-step"><div class="tr-step-num">${i + 1}</div><div class="tr-step-text">${escapeHtml(a)}</div></div>`).join('');
  document.getElementById('tr-warning').textContent = info.warning;

  renderHospitalSummary(result.level);

  document.getElementById('tr-source').textContent = result.source === 'ai' ? 'AI + 문진' : '문진 기준';
  document.getElementById('tr-reasons').innerHTML = result.reasons.map(r => `<div>${escapeHtml(r)}</div>`).join('');
  document.getElementById('tr-actions').innerHTML = result.actions.map(a => `<div>${escapeHtml(a)}</div>`).join('');

  document.getElementById('tr-level-list').innerHTML = [4, 3, 2, 1].map(lv => {
    const l = TRIAGE_LEVELS[lv];
    return `<div class="${lv === result.level ? 'on' : ''}"><i style="background:${TRIAGE_COLORS[lv][0]}"></i>${l.name} — ${l.short}${lv === result.level ? ' · 지금' : ''}</div>`;
  }).join('');

  const scroll = screen.querySelector('.scroll');
  if (scroll) scroll.scrollTop = 0;
}

// 병원 찾기 카드 아래 요약: 거리순 + 24시 운영 기준으로 지금 갈 수 있는 병원 수
// (post-care.js가 카카오에서 받아 둔 rawKakaoHospitals 사용)
function renderHospitalSummary(level) {
  const el = document.getElementById('tr-hospital-summary');
  const listEl = document.getElementById('tr-hospital-list');
  if (!el) return;
  const list = (typeof rawKakaoHospitals !== 'undefined' && Array.isArray(rawKakaoHospitals)) ? rawKakaoHospitals : [];
  if (list.length === 0) {
    el.textContent = '주변 병원을 아직 못 불러왔어요. 지도에서 찾아보세요';
    if (listEl) listEl.innerHTML = '';
    return;
  }
  const byDist = [...list].sort((a, b) => Number(a.distance) - Number(b.distance));
  const open24 = byDist.filter(h => h.is24Hour);
  const openNow = byDist.filter(h => h.isOpenNow);
  // 위급(4·3단계)이면 24시 병원 우선, 아니면 지금 진료 중인 병원
  const urgent = level >= 3;
  el.innerHTML = urgent
    ? `지금 갈 수 있는 <b>24시 병원 ${open24.length}곳</b>이 있어요<br><span style="font-size:13px;color:var(--txt-mid);">거리순 · 24시 운영 기준 · 진료 중 ${openNow.length}곳</span>`
    : `지금 <b>진료 중인 병원 ${openNow.length}곳</b>이 있어요<br><span style="font-size:13px;color:var(--txt-mid);">거리순 기준 · 24시 ${open24.length}곳</span>`;

  const picks = (urgent ? [...open24, ...openNow.filter(h => !h.is24Hour)] : (openNow.length ? openNow : byDist)).slice(0, 3);
  if (listEl) listEl.innerHTML = picks.map((h, i) => {
    const km = (Number(h.distance) / 1000).toFixed(1);
    const min = Math.max(3, Math.round(Number(h.distance) / 250));
    return `<div class="tr-hosp-row" onclick="go('hospital')">
      <div class="tr-hosp-rank">${i + 1}</div>
      <div style="flex:1;min-width:0;">
        <div class="tr-hosp-name">${escapeHtml(h.place_name)}${h.is24Hour ? '<span class="tr-badge24">24시</span>' : ''}</div>
        <div class="tr-hosp-meta">${km}km · 차로 약 ${min}분${h.isOpenNow ? ' · 진료 중' : ' · 진료 종료'}</div>
      </div>
      <span style="color:var(--txt-lo);font-size:18px;">›</span>
    </div>`;
  }).join('');
}

// ---------------------------------------------------------
// 4. "AI 판정 시작" 버튼 (index.html의 기존 함수를 덮어씀)
// ---------------------------------------------------------
// AI 판정 사용 여부 (Edge Function 배포 전에는 실패해도 규칙 판정으로 자동 대체됨)
const TRIAGE_AI_ENABLED = true;
const TRIAGE_AI_TIMEOUT_MS = 25000;
const TRIAGE_AI_FUNCTION = 'swift-api'; // Supabase에 배포된 AI 판정 함수 이름 (코드는 supabase/functions/triage-ai/index.ts)

// Supabase Edge Function(triage-ai) 호출
async function askTriageAI(input, pet, ruleLevel) {
  const body = {
    symptoms: input.symptoms.map(k => ({ label: TRIAGE_SYMPTOMS[k].label, area: TRIAGE_SYMPTOMS[k].areaName })),
    duration: input.duration,
    pet: pet ? { species: pet.species, breed: pet.breed, age_years: pet.age_years, weight_kg: pet.weight_kg, disease: pet.disease } : null,
    frames: triageVideo ? triageVideo.frames : [],
    ruleLevel,
  };
  const call = supabaseClient.functions.invoke(TRIAGE_AI_FUNCTION, { body });
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('AI 응답 시간 초과')), TRIAGE_AI_TIMEOUT_MS));
  const { data, error } = await Promise.race([call, timeout]);
  if (error) throw error;
  if (!data || ![1, 2, 3, 4].includes(data.level)) throw new Error('AI 응답 형식 오류: ' + JSON.stringify(data));
  return data;
}

async function startAnalysis() {
  const input = readTriageInput();
  if (input.areas.length === 0) { toast('증상 부위를 먼저 골라 주세요'); return; }

  const ov = document.getElementById('loading');
  ov.hidden = false;

  const pet = typeof currentPet !== 'undefined' ? currentPet : null;
  const rule = judgeTriageByRules(input, pet);
  let result = { ...rule, source: 'rule' };
  let ai = null;

  if (TRIAGE_AI_ENABLED) {
    try {
      ai = await askTriageAI(input, pet, rule.level);
      console.log('[triage] AI 응답', ai);
      // 규칙과 AI 중 더 위급한(숫자가 큰) 단계를 최종으로
      const level = Math.max(rule.level, ai.level);
      const reasons = [];
      if (ai.video_findings && ai.frames_used) reasons.push(`영상: ${ai.video_findings}`);
      reasons.push(...ai.reasons);
      if (rule.level > ai.level) reasons.push(`문진 기준 ${rule.level}단계라 더 위급한 쪽으로 판정했어요`);
      result = {
        level,
        reasons,
        actions: [...new Set([...ai.actions, ...rule.actions])].slice(0, 4),
        source: 'ai',
      };
    } catch (err) {
      console.warn('[triage] AI 판정 실패 → 규칙 판정 사용', err);
      result.reasons.push('AI 판정을 사용할 수 없어 문진 기준으로 판정했어요');
    }
  }

  lastTriage = { input, petId: pet ? pet.id : null, ruleLevel: rule.level, aiLevel: ai ? ai.level : null, ai, ...result };
  console.log('[triage] 최종 판정', lastTriage);

  renderTriageResult(result);
  ov.hidden = true;
  go('triage-result');
  saveTriageRecord(lastTriage); // 기다리지 않고 뒤에서 저장
}


// =========================================================
// 영상 첨부 / 카메라 촬영 → 미리보기 → 장면(프레임) 뽑기
// 뽑은 장면(JPEG)은 triageVideo.frames에 들어가고,
// 나중에 AI(LLM) 판정을 붙일 때 이 사진들을 그대로 보내면 됩니다.
// =========================================================
const TRIAGE_FRAME_COUNT = 6;      // 영상에서 뽑을 장면 수
const TRIAGE_FRAME_WIDTH = 512;    // 장면 가로 크기(px) - 작을수록 AI 비용·속도 유리
// 영상 자체는 서버에 올라가지 않고 폰 안에서 장면 6장만 뽑아 AI로 보내므로 큰 영상도 괜찮아요.
// 브라우저는 파일을 메모리에 통째로 올리지 않고 필요한 부분만 읽어서 큰 파일도 괜찮아요.
// 다만 아이폰은 앨범에서 고를 때 영상을 한 번 복사하느라 오래 걸릴 수 있어 2GB로 제한.
const TRIAGE_MAX_VIDEO_MB = 2048;

let triageVideo = null;     // { blob, frames: [dataURL...], duration, source: 'camera'|'file' }
let triageStream = null;    // 켜져 있는 카메라
let triageRecorder = null;

// --- 영상 파일 선택 ---
async function onTriageVideoPicked(event) {
  event.stopPropagation(); // 영수증 업로드 코드가 이 파일을 가져가지 않게
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('video/')) { toast('영상 파일만 올릴 수 있어요'); return; }
  if (file.size > TRIAGE_MAX_VIDEO_MB * 1024 * 1024) { toast(`${TRIAGE_MAX_VIDEO_MB}MB 이하 영상만 올릴 수 있어요`); return; }
  await useTriageVideo(file, 'file');
}

// --- 카메라 켜기 ---
async function openTriageCamera() {
  // 카메라를 못 쓰는 환경(http 주소로 폰 접속 등)에서는 폰 기본 카메라 앱으로 촬영
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
    const input = document.getElementById('triage-video-input');
    input.setAttribute('capture', 'environment');
    input.click();
    setTimeout(() => input.removeAttribute('capture'), 1000);
    return;
  }
  try {
    triageStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      audio: false,
    });
  } catch (err) {
    console.error('[triage] 카메라 열기 실패', err);
    toast(err.name === 'NotAllowedError' ? '카메라 권한을 허용해 주세요' : '카메라를 열 수 없어요. 영상 선택을 써 주세요');
    return;
  }
  document.getElementById('vid-camera-view').srcObject = triageStream;
  document.getElementById('vid-empty').hidden = true;
  document.getElementById('vid-preview').hidden = true;
  document.getElementById('vid-camera').hidden = false;
}

function closeTriageCamera() {
  if (triageRecorder && triageRecorder.state === 'recording') triageRecorder.stop();
  if (triageStream) triageStream.getTracks().forEach(t => t.stop());
  triageStream = null;
  document.getElementById('vid-camera-view').srcObject = null;
  document.getElementById('vid-camera').hidden = true;
  if (!triageVideo) document.getElementById('vid-empty').hidden = false;
}

// --- 5초 녹화 ---
function recordTriageClip() {
  if (!triageStream) return;
  const btn = document.getElementById('vid-rec-btn');
  const chunks = [];
  const mime = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  triageRecorder = new MediaRecorder(triageStream, mime ? { mimeType: mime } : undefined);
  triageRecorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  triageRecorder.onstop = async () => {
    const blob = new Blob(chunks, { type: triageRecorder.mimeType || 'video/webm' });
    closeTriageCamera();
    btn.disabled = false;
    btn.textContent = '⏺ 5초 녹화';
    await useTriageVideo(blob, 'camera', 5);
  };
  triageRecorder.start();
  btn.disabled = true;
  let left = 5;
  btn.textContent = `녹화 중... ${left}`;
  const timer = setInterval(() => {
    left -= 1;
    if (left > 0) btn.textContent = `녹화 중... ${left}`;
    else { clearInterval(timer); if (triageRecorder.state === 'recording') triageRecorder.stop(); }
  }, 1000);
}

// --- 영상 받아서 미리보기 + 장면 뽑기 ---
async function useTriageVideo(blob, source, knownDuration) {
  const url = URL.createObjectURL(blob);
  const player = document.getElementById('vid-preview-player');
  player.src = url;
  document.getElementById('vid-empty').hidden = true;
  document.getElementById('vid-preview').hidden = false;
  document.getElementById('vid-frames').innerHTML = '<span style="font-size:12px;color:var(--txt-lo);">장면 뽑는 중...</span>';

  try {
    const { frames, duration } = await extractTriageFrames(url, TRIAGE_FRAME_COUNT, knownDuration);
    triageVideo = { blob, frames, duration, source };
    document.getElementById('vid-frames-label').textContent = `AI가 볼 장면 ${frames.length}개 (영상 ${duration.toFixed(1)}초)`;
    document.getElementById('vid-frames').innerHTML = frames
      .map(f => `<img src="${f}" style="width:72px;height:72px;object-fit:cover;border-radius:10px;flex-shrink:0;">`).join('');
    console.log('[triage] 영상 준비 완료', { source, duration, frames: frames.length, sizeKB: Math.round(blob.size / 1024) });
    if (duration > 15) toast('15초가 넘는 영상이에요. 증상이 보이는 짧은 영상이 더 정확해요');
    else toast('영상이 준비됐어요 📹');
  } catch (err) {
    console.error('[triage] 장면 뽑기 실패', err);
    triageVideo = { blob, frames: [], duration: 0, source };
    document.getElementById('vid-frames').innerHTML = '<span style="font-size:12px;color:var(--danger);">이 영상에서는 장면을 뽑지 못했어요 (형식 확인 필요)</span>';
  }
}

function resetTriageVideo() {
  const player = document.getElementById('vid-preview-player');
  if (player.src) URL.revokeObjectURL(player.src);
  player.removeAttribute('src');
  player.load();
  triageVideo = null;
  document.getElementById('vid-preview').hidden = true;
  document.getElementById('vid-frames').innerHTML = '';
  document.getElementById('vid-empty').hidden = false;
}

// 영상 위치 이동 후 기다리기
function seekVideo(video, time) {
  return new Promise((resolve, reject) => {
    const done = () => { video.removeEventListener('seeked', done); resolve(); };
    video.addEventListener('seeked', done);
    video.onerror = () => reject(new Error('영상 읽기 실패'));
    video.currentTime = time;
  });
}

// 영상에서 고르게 n장의 장면을 JPEG로 뽑기
async function extractTriageFrames(url, n, knownDuration) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  await new Promise((resolve, reject) => {
    video.onloadedmetadata = resolve;
    video.onerror = () => reject(new Error('영상 메타데이터 읽기 실패'));
  });

  // 크롬으로 녹화한 webm은 길이가 Infinity로 나와서 끝으로 한 번 보내 실제 길이를 알아냄
  let duration = video.duration;
  if (!isFinite(duration)) {
    await seekVideo(video, 1e6).catch(() => {});
    duration = isFinite(video.duration) ? video.duration : (knownDuration || 5);
  }

  const scale = Math.min(1, TRIAGE_FRAME_WIDTH / (video.videoWidth || TRIAGE_FRAME_WIDTH));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((video.videoWidth || 640) * scale);
  canvas.height = Math.round((video.videoHeight || 480) * scale);
  const ctx = canvas.getContext('2d');

  const frames = [];
  for (let i = 0; i < n; i++) {
    const t = duration * (i + 0.5) / n;   // 처음·끝을 피해 고르게
    await seekVideo(video, Math.min(t, Math.max(0, duration - 0.05)));
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    frames.push(canvas.toDataURL('image/jpeg', 0.7));
  }
  return { frames, duration };
}


// =========================================================
// 카카오톡 공유 (판정 결과 → 보호자/가족에게)
// 별도 서버 없이 카카오 JavaScript SDK(Kakao.Share)로 카톡 공유창을 엽니다.
// 카카오 개발자 콘솔 > 내 애플리케이션 > 플랫폼 > Web 에
//   http://127.0.0.1:5500, http://localhost:5500, (배포 후) https://배포주소
// 를 등록해야 동작해요.
// =========================================================
const KAKAO_JS_KEY = '61213333c395faee0441613e11c98ba3'; // 지도에 쓰는 것과 같은 JavaScript 키

function initKakaoShare() {
  if (!window.Kakao) return false;
  if (!Kakao.isInitialized()) Kakao.init(KAKAO_JS_KEY);
  return Kakao.isInitialized();
}

// 공유할 글 만들기
function buildTriageShareText() {
  const t = lastTriage;
  const info = TRIAGE_LEVELS[t.level];
  const pet = typeof currentPet !== 'undefined' && currentPet ? currentPet.name : '우리 아이';
  const steps = t.actions.slice(0, 3).map((a, i) => `${i + 1}. ${a}`).join('\n');
  return {
    title: `[VETi] ${pet} 위험도 ${info.name}`,
    desc: info.desc,
    steps,
  };
}

async function shareTriageResult() {
  if (!lastTriage) { toast('먼저 판정을 진행해 주세요'); return; }
  const { title, desc, steps } = buildTriageShareText();
  const link = { webUrl: location.origin + location.pathname, mobileWebUrl: location.origin + location.pathname };

  if (initKakaoShare() && Kakao.Share) {
    try {
      const mascot = { 4: 'mascot-worried', 3: 'mascot-worried', 2: 'mascot-neutral', 1: 'mascot-smile' }[lastTriage.level];
      if (location.protocol === 'https:') {
        // 배포(https) 환경: 마스코트 이미지가 들어간 카드형 공유
        Kakao.Share.sendDefault({
          objectType: 'feed',
          content: {
            title,
            description: `${desc}\n${steps}`.slice(0, 200),
            imageUrl: `${location.origin}${location.pathname.replace(/[^/]*$/, '')}assets/${mascot}.png`,
            link,
          },
          buttons: [{ title: 'VETi에서 보기', link }],
        });
      } else {
        // 로컬(Live Server) 환경: 카카오가 내 컴퓨터 이미지를 못 읽어서 글자형 공유
        Kakao.Share.sendDefault({
          objectType: 'text',
          text: `${title}\n${desc}\n\n지금 할 일\n${steps}`.slice(0, 200),
          link,
          buttonTitle: 'VETi에서 보기',
        });
      }
      return;
    } catch (err) {
      console.error('[share] 카카오톡 공유 실패', err);
      toast('카카오톡 공유에 실패했어요. 콘솔을 확인해 주세요');
      return;
    }
  }

  // 카카오 SDK를 못 불러온 경우: 휴대폰 기본 공유 → 그것도 없으면 복사
  const text = `${title}\n${desc}\n\n지금 할 일\n${steps}`;
  if (navigator.share) {
    try { await navigator.share({ title, text, url: link.webUrl }); } catch (_) {}
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    toast('판정 결과를 복사했어요 ✓');
  }
}



// =========================================================
// 판정 기록 저장·불러오기 (Supabase triage 테이블)
// triage_table.sql을 먼저 실행해 두어야 해요.
// =========================================================
let triageHistory = [];

async function saveTriageRecord(t) {
  if (typeof getCurrentUserId === 'function' && !(await getCurrentUserId())) {
    console.log('[triage] 로그인 전이라 판정 기록은 저장하지 않아요');
    return;
  }
  const row = {
    pet_id: t.petId,
    symptoms: t.input.symptoms,
    body_parts: t.input.bodyParts,
    duration: t.input.duration || null,
    level: t.level,
    reasons: t.reasons,
    actions: t.actions,
    source: t.source,
    rule_level: t.ruleLevel,
    ai_level: t.aiLevel,
    video_findings: t.ai && t.ai.frames_used ? t.ai.video_findings : null,
  };
  const { data, error } = await supabaseClient.from('triage').insert([row]).select().single();
  if (error) {
    console.error('[triage] 판정 기록 저장 실패', error);
    toast('판정 기록 저장에 실패했어요');
    return;
  }
  console.log('[triage] 판정 기록 저장 완료', data);
  t.recordId = data.id;
  loadTriageHistory();
}

async function loadTriageHistory() {
  const { data, error } = await supabaseClient
    .from('triage')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    console.error('[triage] 판정 기록 불러오기 실패', error);
    return;
  }
  triageHistory = data || [];
  renderTriageHistory();
}

// 기록 제목: 고른 증상 이름 앞의 2개
function triageRecordTitle(r) {
  const names = (r.symptoms || []).map(k => TRIAGE_SYMPTOMS[k] ? TRIAGE_SYMPTOMS[k].label.split(' / ')[0] : k);
  if (names.length === 0) return '증상 없음';
  return names.slice(0, 2).join(' · ') + (names.length > 2 ? ` 외 ${names.length - 2}개` : '');
}

function triageTimeText(iso) {
  const d = new Date(iso);
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return '방금 전';
  if (diffMin < 60) return `${diffMin}분 전`;
  if (diffMin < 60 * 24) return `${Math.floor(diffMin / 60)}시간 전`;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function triageRowHtml(r, petName) {
  const info = TRIAGE_LEVELS[r.level] || TRIAGE_LEVELS[1];
  const color = TRIAGE_COLORS[r.level] ? TRIAGE_COLORS[r.level][0] : '#999';
  const shortName = info.name.split(' · ')[1] || '';
  return `
    <div class="home-row" onclick="openTriageRecord(${r.id})">
      <div class="lv-dot" style="background:${color}1F;color:${color};"><span class="brand-font">${r.level}</span><small>단계</small></div>
      <div style="flex:1;min-width:0;">
        <div class="home-row-title">${escapeHtml(triageRecordTitle(r))}</div>
        <div class="home-row-sub">${shortName} · ${triageTimeText(r.created_at)}${petName ? ' · ' + escapeHtml(petName) : ''}</div>
      </div>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--txt-lo)" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
    </div>`;
}

function renderTriageHistory() {
  const petName = (id) => {
    const list = typeof myPets !== 'undefined' ? myPets : [];
    const p = list.find(x => x.id === id);
    return p ? p.name : '';
  };
  const empty = (msg) => `<div style="padding:18px 0;text-align:center;font-size:14px;color:var(--txt-lo);">${msg}</div>`;

  const home = document.getElementById('home-recent');
  if (home) {
    home.innerHTML = triageHistory.length
      ? triageHistory.slice(0, 3).map(r => triageRowHtml(r, petName(r.pet_id))).join('')
      : empty('아직 판정 기록이 없어요');
  }
  const arch = document.getElementById('arch-0');
  if (arch) {
    arch.innerHTML = triageHistory.length
      ? `<div class="card" style="padding:4px 16px;">${triageHistory.map(r => triageRowHtml(r, petName(r.pet_id))).join('')}</div>`
      : `<div class="card">${empty('판정을 하면 여기에 기록이 쌓여요')}</div>`;
  }
}

// 저장된 기록을 눌렀을 때 결과 화면으로 다시 보기
function openTriageRecord(id) {
  const r = triageHistory.find(x => x.id === id);
  if (!r) return;
  lastTriage = {
    input: { symptoms: r.symptoms || [], bodyParts: r.body_parts || [], duration: r.duration },
    petId: r.pet_id, level: r.level, reasons: r.reasons || [], actions: r.actions || [],
    source: r.source, ruleLevel: r.rule_level, aiLevel: r.ai_level, recordId: r.id,
    createdAt: r.created_at, videoFindings: r.video_findings || '',
  };
  renderTriageResult(lastTriage);
  const line = document.getElementById('tr-pet-line');
  if (line) line.textContent = `${triageTimeText(r.created_at)} 판정 기록`;
  go('triage-result');
}

// 로그인하면 기록 불러오기, 로그아웃하면 비우기
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (session && session.user && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN')) {
    setTimeout(loadTriageHistory, 300);
  }
  if (event === 'SIGNED_OUT') {
    triageHistory = [];
    renderTriageHistory();
  }
});


// =========================================================
// 병원 사전 리포트 (링크로 보내기)
// 판정 내용을 report.html#... 링크에 담아 병원에 문자/카톡/복사로 전달합니다.
// 내용은 링크의 # 뒤에만 들어가서 서버에 저장되지 않아요.
// =========================================================
function toBase64Url(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function buildHospitalReportUrl(t) {
  const petList = typeof myPets !== 'undefined' ? myPets : [];
  const pet = petList.find(p => p.id === t.petId) || (typeof currentPet !== 'undefined' ? currentPet : null);
  let guardian = null;
  try {
    const { data } = await supabaseClient.auth.getUser();
    const meta = data && data.user ? data.user.user_metadata || {} : {};
    const name = meta.nickname || meta.full_name || meta.name || '';
    if (name || meta.phone) guardian = { name, phone: meta.phone || '' };
  } catch (_) {}

  const report = {
    at: t.createdAt || new Date().toISOString(),
    level: t.level,
    pet: pet ? { name: pet.name, species: pet.species, breed: pet.breed, age_years: pet.age_years, weight_kg: pet.weight_kg, disease: pet.disease } : null,
    symptoms: (t.input.symptoms || []).map(k => TRIAGE_SYMPTOMS[k] ? TRIAGE_SYMPTOMS[k].label : k),
    areas: t.input.bodyParts || [],
    duration: t.input.duration || '',
    reasons: t.reasons || [],
    actions: t.actions || [],
    video: t.ai && t.ai.frames_used ? t.ai.video_findings : (t.videoFindings || ''),
    guardian,
  };
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  return base + 'report.html#' + toBase64Url(report);
}

// 리포트 보내기 시트 열기
async function openHospitalReportSheet() {
  if (!lastTriage) { toast('먼저 AI 판정을 해 주세요'); go('triage-input'); return; }
  const url = await buildHospitalReportUrl(lastTriage);
  const hosp = typeof selectedHospital !== 'undefined' && selectedHospital ? selectedHospital : null;
  const phone = hosp && hosp.phone ? hosp.phone.replace(/[^0-9]/g, '') : '';
  const info = TRIAGE_LEVELS[lastTriage.level];
  const petName = (typeof currentPet !== 'undefined' && currentPet) ? currentPet.name : '반려동물';
  const msg = `[VETi 응급 사전 리포트] ${petName} · ${info.name}\n곧 방문 예정입니다. 증상과 판정 내용을 확인해 주세요.\n${url}`;
  window._vetiReport = { url, msg, phone };

  closeHospitalReportSheet();
  const sheet = document.createElement('div');
  sheet.id = 'report-sheet';
  sheet.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);display:flex;align-items:flex-end;justify-content:center;z-index:9999;';
  sheet.onclick = (e) => { if (e.target === sheet) closeHospitalReportSheet(); };
  const btn = 'display:block;width:100%;height:52px;border:none;border-radius:14px;font-size:15px;font-weight:700;cursor:pointer;font-family:inherit;margin-top:8px;';
  sheet.innerHTML = `
    <div style="background:#fff;width:100%;max-width:430px;border-radius:22px 22px 0 0;padding:22px 20px 30px;">
      <div style="font-size:19px;font-weight:700;color:var(--txt-hi);">병원에 사전 리포트 보내기</div>
      <div style="font-size:14px;color:var(--txt-mid);margin:6px 0 14px;line-height:1.5;">
        ${hosp ? `<b>${escapeHtml(hosp.place_name)}</b>에 ` : ''}${escapeHtml(petName)}의 ${info.name} 판정 내용을 링크로 보내요.<br>도착 전에 의료진이 미리 확인할 수 있어요.
      </div>
      ${phone ? `<button style="${btn}background:var(--pink);color:#fff;" onclick="sendReportSms()">문자로 병원에 보내기</button>` : ''}
      <button style="${btn}background:${phone ? 'var(--bg-2)' : 'var(--pink)'};color:${phone ? 'var(--txt-hi)' : '#fff'};" onclick="shareReportLink()">카카오톡·다른 앱으로 보내기</button>
      <button style="${btn}background:var(--bg-2);color:var(--txt-hi);" onclick="copyReportLink()">링크 복사</button>
      <button style="${btn}background:#fff;color:var(--txt-mid);" onclick="window.open(window._vetiReport.url, '_blank')">리포트 미리보기</button>
    </div>`;
  document.body.appendChild(sheet);
}

function closeHospitalReportSheet() {
  const el = document.getElementById('report-sheet');
  if (el) el.remove();
}

function sendReportSms() {
  const r = window._vetiReport;
  // iOS와 안드로이드 모두 동작하는 형식
  location.href = `sms:${r.phone}${/iPhone|iPad/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(r.msg)}`;
  closeHospitalReportSheet();
}

async function copyReportLink() {
  const r = window._vetiReport;
  try {
    await navigator.clipboard.writeText(r.msg);
    toast('리포트 링크를 복사했어요 ✓');
  } catch (_) {
    prompt('아래 내용을 복사해 주세요', r.msg);
  }
  closeHospitalReportSheet();
}

async function shareReportLink() {
  const r = window._vetiReport;
  closeHospitalReportSheet();
  if (initKakaoShare() && Kakao.Share) {
    try {
      Kakao.Share.sendDefault({
        objectType: 'text',
        text: r.msg.split('\nhttp')[0].slice(0, 200),
        link: { webUrl: r.url, mobileWebUrl: r.url },
        buttonTitle: '리포트 보기',
      });
      return;
    } catch (err) {
      console.error('[report] 카카오 공유 실패', err);
    }
  }
  if (navigator.share) {
    try { await navigator.share({ title: 'VETi 응급 사전 리포트', text: r.msg }); } catch (_) {}
  } else {
    copyReportLink();
  }
}


// =========================================================
// 영수증 OCR: 보관함 > 영수증에서 사진을 고르면
// AI(Gemini, swift-api 함수)가 병원명·날짜·금액·진료 분야를 읽어 입력칸을 채워요.
// 입력칸 HTML은 post-care.js가 그리고, 여기서는 사진 선택만 감시합니다.
// =========================================================
function imageFileToDataUrl(file, maxSide = 1280) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('사진을 열 수 없어요'));
    img.src = URL.createObjectURL(file);
  });
}

async function runReceiptOcr(file) {
  const label = document.getElementById('receipt-file-label');
  const setLabel = (t) => { if (label) label.textContent = t; };
  setLabel('영수증을 읽는 중이에요...');
  try {
    const image = await imageFileToDataUrl(file);
    const call = supabaseClient.functions.invoke(TRIAGE_AI_FUNCTION, { body: { task: 'receipt', image } });
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('응답 시간 초과')), 30000));
    const { data, error } = await Promise.race([call, timeout]);
    if (error) throw error;
    console.log('[ocr] 영수증 읽기 결과', data);

    if (!data || data.is_receipt === false) {
      setLabel(`✅ ${file.name}`);
      toast('영수증으로 보이지 않아요. 직접 입력해 주세요');
      return;
    }
    const fill = (id, value) => {
      const el = document.getElementById(id);
      if (el && value) el.value = value;
    };
    fill('receipt-hospital', data.hospital_name);
    if (/^\d{4}-\d{2}-\d{2}$/.test(data.visit_date || '')) fill('receipt-date', data.visit_date);
    if (Number(data.total_amount) > 0) fill('receipt-amount', String(data.total_amount));
    const cat = document.getElementById('receipt-category');
    if (cat && data.category && [...cat.options].some(o => o.value === data.category)) cat.value = data.category;

    setLabel(`✅ ${file.name} · 자동 입력됨`);
    toast('영수증을 읽었어요. 내용이 맞는지 확인해 주세요');
  } catch (err) {
    console.warn('[ocr] 영수증 읽기 실패 → 직접 입력', err);
    setLabel(`✅ ${file.name}`);
    toast('영수증을 자동으로 읽지 못했어요. 직접 입력해 주세요');
  }
}

document.addEventListener('change', (e) => {
  const input = e.target;
  if (!input || input.id !== 'receipt-file') return;
  const file = input.files && input.files[0];
  if (file && file.type.startsWith('image/')) runReceiptOcr(file);
});
