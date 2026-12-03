// =========================================================
// VETi 규칙 판정 시험 사례 (발표용 근거)
// 실행: 터미널에서 veti 폴더로 이동 후  node tests/triage-rules.test.js
// triage.js의 judgeTriageByRules()에 증상 조합을 넣고 기대 단계와 비교해요.
// 규칙을 바꾸면 이 파일을 다시 실행해서 결과가 그대로인지 확인하세요.
// =========================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'triage.js'), 'utf8');
const cut = src.indexOf('const TRIAGE_COLORS');
const { judge } = vm.runInNewContext(src.slice(0, cut) + '\n;({ judge: judgeTriageByRules })', {
  // 화면 관련 코드는 시험에 필요 없어서 빈 껍데기만 넣어요
  document: { getElementById: () => null, querySelectorAll: () => [], addEventListener: () => {} },
  window: {}, console,
});

const dog = (age, disease = '') => ({ species: '강아지', age_years: age, disease });

// [설명, 증상 key들, 지속시간, 반려동물, 기대 단계]
const CASES = [
  ['발작 하나만 있어도 위급',                 ['seizure'],              '30분 미만',     dog(4), 4],
  ['호흡 곤란은 위급',                        ['breathing'],            '30분 미만',     dog(4), 4],
  ['배 부풂 + 헛구역질 (위 꼬임 의심)',        ['bloat'],                '30분 미만',     dog(5), 4],
  ['초콜릿 섭취 (성견, 바로)',                 ['toxin'],                '30분 미만',     dog(4), 3],
  ['구토만, 막 시작',                         ['vomit'],                '30분 미만',     dog(4), 2],
  ['구토 + 배 통증 (합 4점)',                  ['vomit', 'belly_pain'],  '30분 ~ 1시간',  dog(4), 3],
  ['구토가 3시간 이상 계속',                   ['vomit'],                '3시간 이상',    dog(4), 3],
  ['노령견(12세) 구토',                        ['vomit'],                '30분 미만',     dog(12), 3],
  ['귀 긁기만',                               ['ear_shake'],            '30분 미만',     dog(4), 1],
  ['무기력, 기저질환 있음',                    ['lethargy'],             '30분 미만',     dog(4, '심장병'), 2],
  ['절뚝거림 + 발 출혈 (합 5점)',              ['limp', 'leg_bleeding'], '30분 ~ 1시간',  dog(4), 4],
  ['증상 선택 없음',                           [],                       '',              dog(4), 1],
];

let pass = 0;
CASES.forEach(([name, symptoms, duration, pet, want], i) => {
  const r = judge({ symptoms, duration }, pet);
  const ok = r.level === want;
  if (ok) pass++;
  console.log(`${ok ? '✅' : '❌'} ${String(i + 1).padStart(2)}. ${name} → ${r.level}단계 (기대 ${want}단계)${ok ? '' : '\n      근거: ' + r.reasons.join(' / ')}`);
});
console.log(`\n${pass} / ${CASES.length} 통과`);
process.exit(pass === CASES.length ? 0 : 1);
