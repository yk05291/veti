// =========================================================
// VETi 추가 기능 3 (owner-guide.js) - 초보 보호자 가이드
// 1) 따라 하기 가이드: 알약·물약 먹이기, 항문낭 짜기, 귀 청소, 발톱, 양치, 하면 안 되는 행동
//    - 목록: 시간·난이도·영상 표시 (레시피 앱처럼), 따라 해 본 개수 진행 막대
//    - 상세: 준비물 → '따라 하기 시작' 을 누르면 한 화면에 한 단계씩 넘겨 보는 스토리형 화면
//    (인터넷 없이도 열림 - 서비스 워커가 이 파일을 저장해 둠)
// 2) 품종 맞춤 주의사항: 등록한 반려동물의 종·품종을 보고 위험한 약·주의할 점을 가로로 넘기는 카드로 보여 줌
//    (카드를 누르면 아래에서 자세한 설명이 올라옴)
// 3) 손동작이 어려운 주제(항문낭 등)는 수의사 영상 찾아보기(YouTube) 버튼 (인터넷 필요)
//
// index.html 에서 care-extras.js 다음에 불러와요. 다른 파일의 함수는 고치지 않고 go() 를 감싸요.
// 화면 글자는 한국어로 쓰고, 다른 언어는 i18n/*.js 번역표로 바뀌어요.
// 일반적인 관리 방법이며 수의사의 진료를 대신하지 않아요.
// =========================================================
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const curPet = () => { try { return (typeof currentPet !== 'undefined' && currentPet) ? currentPet : null; } catch (e) { return null; } };
  const activeScreen = () => (document.querySelector('.screen.active') || {}).dataset?.s;
  const lang = () => window.VETI_LANG || 'ko';

  // =========================================================
  // 1. 관리 가이드 (단계: [아이콘, 짧은 제목, 한 줄 설명])
  // =========================================================
  const TOPICS = [
    { id: 'pill', e: '💊', t: '알약 먹이기', min: '1분', lv: 1, c: ['#FFE8E0', '#3A2620'], prep: ['간식', '물 주사기'],
      video: { ko: '강아지 고양이 알약 먹이는 법 수의사', en: 'how to give a dog or cat a pill veterinarian', ja: '犬 猫 薬の飲ませ方 獣医', zh: '狗 猫 喂药 方法 兽医' },
      steps: [
        ['🍗', '간식에 숨기기', '필포켓·치즈로 감싸기'],
        ['🔁', '간식 3번 연속', '빈 간식 → 약 간식 → 빈 간식'],
        ['✋', '코끝을 위로', '위턱 잡고 머리 살짝 들기'],
        ['👇', '혀 안쪽에 쏙', '아래턱 내리고 깊숙이'],
        ['🤐', '입 닫고 목 쓰담', '코를 핥으면 삼킨 거예요'],
        ['💧', '물 조금 먹이기', '고양이는 꼭 (식도 보호)'],
        ['🎉', '칭찬 + 간식', ''],
      ],
      dont: ['마음대로 부수기·쪼개기', '머리 뒤로 젖히기', '오래 씨름하기'],
      go: ['계속 토해요', '삼켰는지 모르겠어요'],
      tip: '고양이는 필건(투약기)이 편해요' },

    { id: 'liquid', e: '🧴', t: '물약 먹이기', min: '1분', lv: 1, c: ['#E3F2FF', '#1C2A3A'], prep: ['투약 주사기', '간식'],
      steps: [
        ['💉', '정확히 재기', '바늘 없는 주사기에'],
        ['🤗', '머리는 수평', '위로 들지 않기'],
        ['👄', '입꼬리 틈으로', '송곳니 뒤 볼 쪽'],
        ['🐢', '조금씩 천천히', '삼킬 시간 주기'],
        ['🥄', '가루약은 소량에', '사료 한 숟갈에 섞기'],
        ['🎉', '칭찬 + 간식', ''],
      ],
      dont: ['목구멍 쪽으로 세게 쏘기', '밥 전체에 섞기'],
      go: ['계속 기침해요', '숨쉬기 힘들어해요'] },

    { id: 'anal', e: '🍑', t: '항문낭 짜기', min: '5분', lv: 3, c: ['#FFF0D9', '#3A2E1A'], prep: ['장갑', '휴지', '물티슈'],
      intro: '대부분 저절로 비워져요. 처음엔 병원에서 배워 보세요.',
      video: { ko: '강아지 항문낭 짜는 법 수의사', en: 'how to express dog anal glands veterinarian', ja: '犬 肛門腺絞り やり方 獣医', zh: '狗 肛门腺 挤 方法 兽医' },
      steps: [
        ['🔍', '이럴 때 해요', '엉덩이 끌기·핥기·비린내'],
        ['🧤', '장갑·휴지 준비', '목욕 직전이 편해요'],
        ['🐕', '꼬리 들기', '한 사람은 잡아 주기'],
        ['🕓', '4시·8시 방향', '콩알 같은 주머니 찾기'],
        ['🤏', '아래에서 위로 살살', '휴지 덮고 엄지·검지로'],
        ['🧻', '닦고 씻기', '미지근한 물 + 칭찬'],
      ],
      dont: ['세게 쥐어짜기', '습관처럼 자주', '아파하는데 계속'],
      go: ['붓기·피·고름', '짜도 계속 엉덩이 끌기'],
      tip: '손동작은 영상으로 보면 쉬워요' },

    { id: 'ear', e: '👂', t: '귀 청소', min: '5분', lv: 2, c: ['#EEE8FF', '#2A2340'], prep: ['귀 세정제', '솜', '수건'],
      steps: [
        ['🧴', '전용 세정제', '병원 추천 제품'],
        ['👂', '귓구멍에 채우기', '귀를 살짝 들고'],
        ['💆', '귀 뿌리 마사지', '20~30초, 찰박 소리'],
        ['💨', '고개 털기', '수건 준비'],
        ['🧻', '입구만 닦기', '손가락 닿는 곳까지'],
      ],
      dont: ['면봉 깊이 넣기', '알코올·과산화수소', '너무 자주 (1~2주 1번)'],
      go: ['심한 냄새·빨갛게 부음', '검은 귀지', '고개를 흔들거나 기울임'] },

    { id: 'nail', e: '✂️', t: '발톱 깎기', min: '10분', lv: 2, c: ['#E3F7EA', '#1C3324'], prep: ['발톱깎이', '지혈 가루', '간식'],
      video: { ko: '강아지 발톱 깎는 법 수의사', en: 'how to trim dog nails veterinarian', ja: '犬 爪切り やり方 獣医', zh: '狗 剪指甲 方法 兽医' },
      steps: [
        ['🧰', '준비', '전용 깎이 + 지혈 가루'],
        ['🐾', '발가락 살짝 누르기', '발톱이 나오게'],
        ['🔦', '흰 발톱', '분홍 혈관 2mm 앞까지'],
        ['⚫', '검은 발톱', '조금씩, 검은 점 보이면 멈춤'],
        ['🍖', '하루 한 발씩', '자를 때마다 간식'],
        ['🩸', '피가 나면', '지혈 가루로 1~2분 누르기'],
      ],
      dont: ['억지로 다 자르기', '큰 아이에 사람 손톱깎이'],
      go: ['피가 5분 넘게 나요', '살을 파고든 발톱'],
      tip: '바닥에 타닥 소리가 나면 자를 때예요' },

    { id: 'teeth', e: '🪥', t: '양치하기', min: '3분', lv: 1, c: ['#DFF6F7', '#183236'], prep: ['전용 치약', '칫솔'],
      video: { ko: '강아지 양치하는 법 수의사', en: 'how to brush dog teeth veterinarian', ja: '犬 歯磨き やり方 獣医', zh: '狗 刷牙 方法 兽医' },
      steps: [
        ['🦷', '전용 치약', '사람 치약 X'],
        ['👅', '맛보기부터', '며칠은 핥게만'],
        ['☝️', '손가락으로', '송곳니·어금니 바깥'],
        ['🪥', '칫솔로 45도', '30초~1분'],
        ['🎉', '칭찬 + 놀이', '매일 같은 시간'],
      ],
      dont: ['사람 치약 (자일리톨·불소)', '억지로 오래'],
      go: ['심한 입 냄새', '잇몸 피', '한쪽으로만 씹기'] },

    { id: 'never', e: '🚫', t: '하면 안 돼요', stepsTitle: '이것만은 피하세요', plain: true, c: ['#FFE6EB', '#3A1A22'], prep: [],
      steps: [
        ['💊', '사람 약', '진통제·감기약 한 알도 위험'],
        ['🍫', '사람 음식', '초콜릿·포도·양파·자일리톨'],
        ['🙌', '앞다리만 잡고 들기', '가슴 + 엉덩이 받쳐 안기'],
        ['🚗', '차 안에 혼자', '몇 분 만에 뜨거워져요'],
        ['🔥', '한낮 아스팔트', '손등 7초 테스트'],
        ['😠', '혼내기·때리기', '칭찬이 훨씬 효과적'],
        ['🦮', '줄 풀기', '갑자기 뛰어나가요'],
        ['📅', '접종 미루기', '케어 알림에 등록'],
      ],
      dont: [], go: [], firstAid: 'poison' },
  ];

  // =========================================================
  // 2. 품종 맞춤 주의사항 (항목: [아이콘, 짧게, 자세히])
  // =========================================================
  const BREED_GROUPS = [
    { id: 'mdr1', e: '🧬', red: true, sp: 'dog', t: '약에 예민한 유전자 (MDR1)', ex: '콜리·셸티·셰퍼드 등',
      re: /콜리|collie|셸티|쉘티|셔틀랜드|sheltie|shetland|오스트레일리(?:안|언)\s*셰퍼드|오스트레일리(?:안|언)\s*쉐퍼드|aussie|australian\s*shepherd|저먼\s*[셰쉐]퍼드|독일\s*[셰쉐]퍼드|german\s*shepherd|올드\s*잉글리[시쉬]\s*쉽독|old\s*english\s*sheepdog/i,
      items: [['💊', '이버멕틴·지사제 주의', '이버멕틴(일부 구충제), 로페라마이드(사람 지사제), 아세프로마진(진정제) 같은 약에 아주 예민할 수 있어요. 떨림·침흘림·비틀거림, 심하면 의식을 잃을 수 있어요.'],
        ['🩺', '구충제는 처방받은 것만', '구충제와 심장사상충 예방약은 꼭 수의사가 처방한 제품과 용량만 쓰세요. 소·말용 구충제는 절대 안 돼요.'],
        ['🧬', 'MDR1 유전자 검사 권장', '병원에 가면 견종을 먼저 말하고, MDR1 유전자 검사를 했는지 알려 주세요. 입안을 면봉으로 긁는 간단한 검사예요.']] },
    { id: 'brachy', e: '😤', red: true, sp: 'any', t: '코가 짧은 품종', ex: '퍼그·불독·시츄·페르시안 등',
      re: /퍼그|pug|불독|불도그|bulldog|시츄|시추|shih\s*-?tzu|페키니즈|페키니스|pekingese|보스턴\s*테리어|boston\s*terrier|복서|boxer|페르시안|persian|히말라얀|himalayan|엑조틱|exotic/i,
      items: [['🥵', '더위에 아주 약해요', '더위에 아주 약해요. 여름에는 이른 아침이나 밤에 짧게 산책하고, 심하게 헐떡이면 바로 시원한 곳에서 쉬게 하세요.'],
        ['🦺', '목줄 대신 가슴줄', '목줄 대신 가슴줄(하네스)을 쓰세요. 목이 눌리면 숨쉬기가 더 힘들어요.'],
        ['🟣', '혀가 보라색이면 응급', '숨소리가 갑자기 커지거나 잇몸·혀가 보라색이면 바로 병원에 가세요.'],
        ['👁️', '눈을 다치기 쉬워요', '눈이 튀어나와 있어 다치기 쉬워요. 눈을 자주 비비거나 잘 못 뜨면 빨리 진료를 받으세요.'],
        ['💤', '마취 전 꼭 상담', '마취 위험이 조금 더 높아요. 수술이나 스케일링 전에 꼭 상담하세요.']] },
    { id: 'small', e: '🦵', sp: 'dog', t: '작은 견종', ex: '말티즈·포메·푸들·치와와 등',
      re: /말티즈|maltese|포메|pomeranian|치와와|chihuahua|요크|yorkshire|yorkie|푸들|poodle|비숑|bichon|스피츠|spitz|파피용|papillon|핀셔|pinscher|시바|shiba/i,
      items: [['🦵', '슬개골: 점프 줄이기', '무릎뼈가 빠지는 슬개골 탈구가 많아요. 소파·침대에서 뛰어내리지 않게 계단이나 경사로를 놓아 주세요.'],
        ['🧶', '미끄러운 바닥에 매트', '미끄러운 바닥에는 매트를 깔고, 발바닥 털을 짧게 정리해 주세요.'],
        ['🦺', '목줄 대신 가슴줄', '거위 울음 같은 기침(기관 협착)이 생기기 쉬워요. 목줄 대신 가슴줄을 쓰세요.'],
        ['🐇', '깡충 걸음이면 진료', '한쪽 뒷다리를 들고 깡충깡충 걸으면 슬개골 문제일 수 있어요. 진료를 받아 보세요.'],
        ['🍯', '아기 때 저혈당 주의', '아기 강아지는 오래 굶으면 저혈당이 올 수 있어요. 축 처지고 떨면 꿀을 잇몸에 조금 바르고 바로 병원에 가세요.']] },
    { id: 'longback', e: '🌭', sp: 'dog', t: '허리가 긴 견종', ex: '닥스훈트·코기 등',
      re: /닥스|dachshund|코기|corgi|바셋|basset|페키니즈|pekingese/i,
      items: [['🪜', '계단·점프 줄이기', '디스크(추간판 질환)가 잘 생겨요. 계단과 소파 뛰어오르기를 줄이고 경사로를 쓰세요.'],
        ['🤲', '안을 땐 허리 일자로', '안을 때는 한 손은 가슴, 한 손은 엉덩이를 받쳐 허리가 일자가 되게 하세요.'],
        ['⚖️', '체중 관리 필수', '살이 찌면 허리에 부담이 커요. 체중을 꼭 관리해 주세요.'],
        ['🚨', '뒷다리 끌면 바로 병원', '갑자기 뒷다리를 끌거나, 안을 때 비명을 지르거나, 등을 웅크리면 바로 병원에 가세요. 몇 시간 차이로 회복이 달라질 수 있어요.']] },
    { id: 'large', e: '🐕‍🦺', red: true, sp: 'dog', t: '큰 견종', ex: '리트리버·셰퍼드·허스키 등',
      re: /리트리버|retriever|래브라도|labrador|골든|golden|[셰쉐]퍼드|shepherd|그레이트\s*데인|great\s*dane|도베르만|doberman|와이마라너|weimaraner|아키타|akita|버니즈|버나즈|bernese|세인트\s*버나드|saint\s*bernard|세터|setter|허스키|husky|말라뮤트|malamute|사모예드|samoyed|진돗개|진도|jindo|스탠다드\s*푸들|standard\s*poodle|복서|boxer/i,
      items: [['🍽️', '식사 전후 1시간 안정', '밥을 급하게 먹고 바로 뛰면 위가 꼬일 수 있어요(위 확장·염전). 밥 먹기 전후 1시간은 격하게 놀지 않게 하세요.'],
        ['🥣', '2~3번 나눠 먹이기', '하루 밥을 2~3번에 나눠 주고, 너무 빨리 먹으면 천천히 먹는 그릇을 써 보세요.'],
        ['🚨', '배 부풀고 헛구역질은 응급', '배가 빵빵하게 부풀고, 토하려는데 안 나오고, 침을 흘리며 안절부절못하면 생명이 위험해요. 즉시 응급실로 가세요.'],
        ['🦴', '관절 위해 체중 관리', '고관절·팔꿈치가 약할 수 있어요. 살찌지 않게 하고, 어릴 때 무리한 운동은 피하세요.'],
        ['✂️', '털 바짝 밀지 않기', '털이 두꺼운 견종은 더위에 약해요. 그렇다고 털을 바짝 밀면 오히려 피부가 상할 수 있어요.']] },
    { id: 'sight', e: '🏃', sp: 'dog', t: '하운드 견종', ex: '그레이하운드·휘핏 등',
      re: /그레이하운드|greyhound|휘핏|whippet|살루키|saluki|보르조이|borzoi/i,
      items: [['💤', '마취 전 견종 알리기', '몸에 지방이 적어 일부 마취약에 더 예민해요. 마취 전에 견종을 꼭 알려 주세요.'],
        ['🩹', '피부가 잘 찢어져요', '피부가 얇아 잘 찢어져요. 거친 놀이나 가시덤불을 조심하세요.'],
        ['🧥', '겨울엔 옷 입히기', '추위에 약해요. 겨울에는 옷을 입혀 주세요.'],
        ['🦮', '열린 곳에선 줄 꼭', '뛰어나가는 본능이 강해요. 열린 곳에서는 줄을 꼭 잡으세요.']] },
    { id: 'fold', e: '🐱', sp: 'cat', t: '스코티시 폴드', ex: '연골이 약한 품종',
      re: /스코티[시쉬]|scottish|폴드|fold/i,
      items: [['🦴', '관절 통증 살피기', '관절·연골 질환이 생기기 쉬워요. 잘 뛰어오르지 않거나, 꼬리·다리를 만지면 아파하면 진료를 받으세요.'],
        ['🩺', '검진 때 관절 체크', '정기 검진 때 관절 상태를 같이 봐 달라고 하세요.']] },
    { id: 'hcm', e: '🫀', sp: 'cat', t: '심장병 많은 고양이', ex: '메인쿤·랙돌·브숏 등',
      re: /메인\s*쿤|maine\s*coon|랙돌|래그돌|ragdoll|브리티[시쉬]|british|스핑크스|sphynx/i,
      items: [['🫀', '정기 심장 검사', '심장 근육이 두꺼워지는 병(비대성 심근병증)이 많은 편이에요. 정기적으로 심장 검사를 받아 보세요.'],
        ['🚨', '입 벌리고 숨 쉬면 응급', '입을 벌리고 숨을 쉬거나, 뒷다리를 갑자기 못 쓰고 아파하면 즉시 응급실로 가세요.']] },
  ];
  const SPECIES_COMMON = {
    dog: { id: 'dog', e: '🐶', t: '모든 강아지',
      items: [['💊', '사람 진통제 금지', '사람 진통제(이부프로펜, 아세트아미노펜, 아스피린 등)는 먹이지 마세요. 적은 양으로도 위·간·신장이 다쳐요.'],
        ['🍇', '포도·초콜릿·양파·자일리톨', '자일리톨(껌·사탕·일부 땅콩버터), 포도·건포도, 초콜릿, 양파·마늘은 위험한 음식이에요.'],
        ['⚖️', '약은 처방 용량만', '약은 꼭 수의사가 정한 용량만 주세요. 몸무게에 따라 용량이 크게 달라요.']] },
    cat: { id: 'cat', e: '🐱', red: true, t: '모든 고양이',
      items: [['🐶', '강아지용 벼룩약 금지', '강아지용 벼룩·진드기 약(퍼메트린 성분)은 고양이에게 치명적이에요. 꼭 고양이 전용 제품만 쓰세요.'],
        ['💊', '사람 해열진통제 금지', '사람 진통제·해열제(아세트아미노펜 등)는 한 알로도 위험해요.'],
        ['🌷', '백합은 치명적', '백합은 꽃가루나 꽃병 물만 먹어도 신장이 망가질 수 있어요. 집에 두지 마세요.'],
        ['🌿', '아로마 오일 주의', '아로마 오일·디퓨저(티트리 등)는 고양이에게 해로울 수 있어요.'],
        ['🚽', '소변 안 나오면 응급', '수컷이 화장실을 들락날락하는데 소변이 안 나오면 요도가 막혔을 수 있어요. 바로 병원에 가세요.'],
        ['🍽️', '하루 넘게 굶으면 진료', '하루 이상 거의 안 먹으면 간에 문제가 생길 수 있어요. 진료를 받으세요.']] },
  };

  function speciesOf(pet) {
    const s = String(pet && pet.species || '');
    if (/고양이|cat/i.test(s)) return 'cat';
    if (/강아지|개|dog/i.test(s)) return 'dog';
    return '';
  }
  function matchBreed(pet) {
    const sp = speciesOf(pet);
    const breed = String(pet && pet.breed || '').trim();
    const groups = breed ? BREED_GROUPS.filter(g => (g.sp === 'any' || !sp || g.sp === sp) && g.re.test(breed)) : [];
    // 스탠다드 푸들은 '큰 견종', 그냥 '푸들'은 '작은 견종'
    if (/스탠다드|standard/i.test(breed)) { const i = groups.findIndex(g => g.id === 'small'); if (i >= 0) groups.splice(i, 1); }
    return { sp, breed, groups };
  }

  // =========================================================
  // 화면
  // =========================================================
  function makeScreen(id, title) {
    if (document.querySelector(`[data-s="${id}"]`)) return;
    const s = document.createElement('div');
    s.className = 'screen';
    s.dataset.s = id;
    s.innerHTML = `
      <div class="topbar">
        <div class="topbar-back" onclick="VG.back()">‹ 뒤로</div>
        <div class="topbar-title">${title}</div>
        <div style="min-width:40px;"></div>
      </div>
      <div class="scroll" id="vg-${id}-body"></div>`;
    const app = $('app') || document.body;
    const toastEl = $('toast');
    if (toastEl && toastEl.parentNode === app) app.insertBefore(s, toastEl); else app.appendChild(s);
  }

  // ---------- 완료 기록 (이 기기에만) ----------
  const DONE_KEY = 'veti-guide-done';
  const doneSet = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch (e) { return new Set(); } };
  function markDone(id) { const d = doneSet(); d.add(id); try { localStorage.setItem(DONE_KEY, JSON.stringify([...d])); } catch (e) { /* 저장 공간 없음 */ } }

  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
  const tint = (t) => (t.c ? t.c[isDark() ? 1 : 0] : 'var(--bg-2)');
  const LV = ['', '쉬워요', '보통', '어려워요'];
  const dots = (lv) => [1, 2, 3].map(i => `<i class="${i <= lv ? 'on' : ''}"></i>`).join('');

  // ---------- 품종 묶음 (시트 안에서 칩 + 자세히) ----------
  function groupBlock(g, open) {
    return `<div class="vg-g ${g.red ? 'red' : ''}">
      <div class="vg-g-h"><span class="e">${g.e}</span><span class="t">${esc(g.t)}</span>${g.ex ? `<span class="ex">${esc(g.ex)}</span>` : ''}</div>
      <div class="vg-chips">${g.items.map(x => `<div class="vg-chip"><span>${x[0]}</span><b>${esc(x[1])}</b></div>`).join('')}</div>
      <details class="vg-more" ${open ? 'open' : ''}><summary>자세히</summary>
        <div class="vg-more-list">${g.items.map(x => `<div>${esc(x[2])}</div>`).join('')}</div></details>
    </div>`;
  }
  // 가로로 넘겨 보는 주의 카드 (지갑 카드처럼)
  function alertCard(g) {
    return `<div class="vg-ac ${g.red ? 'red' : ''}" onclick="VG.group('${g.id}')">
      <div class="vg-ac-top"><span class="e">${g.e}</span>${g.red ? '<span class="lvl">중요</span>' : ''}</div>
      <div class="vg-ac-t">${esc(g.t)}</div>
      <div class="vg-ac-list">${g.items.slice(0, 3).map(x => `<div><span>${x[0]}</span>${esc(x[1])}</div>`).join('')}</div>
      <div class="vg-ac-more">자세히 ›</div>
    </div>`;
  }
  const allGroups = () => [...BREED_GROUPS, SPECIES_COMMON.dog, SPECIES_COMMON.cat];

  function mySection() {
    const pet = curPet();
    if (!pet) {
      return `<div class="vg-empty" onclick="VG.addPet()">
        <span class="e">🐾</span><div style="flex:1;min-width:0;"><div class="t">우리 아이 맞춤 주의사항</div><div class="s">반려동물을 등록하면 품종에 맞춰 알려 드려요</div></div><span class="arr">›</span></div>`;
    }
    const m = matchBreed(pet);
    const cards = [...m.groups, SPECIES_COMMON[m.sp]].filter(Boolean);
    const note = !m.breed ? '품종을 입력하면 더 정확해져요' : (!m.groups.length ? '이 품종은 공통 주의사항만 있어요' : '');
    return `<div class="vg-h2"><span><span data-no-i18n>${esc(pet.name)}</span> 맞춤 주의사항</span>${m.breed ? `<span class="badge badge-pink" data-no-i18n>${esc(m.breed)}</span>` : ''}</div>
      ${note ? `<div class="vg-note">${note}</div>` : ''}
      ${cards.length ? `<div class="vg-hs">${cards.map(alertCard).join('')}</div>` : ''}`;
  }

  // ---------- 목록 ----------
  function renderList() {
    const body = $('vg-guide-body');
    if (!body) return;
    const done = doneSet();
    const learnable = TOPICS.filter(t => !t.plain);
    const doneN = learnable.filter(t => done.has(t.id)).length;
    const pct = Math.round(doneN / learnable.length * 100);
    body.innerHTML = `
      <div class="vg-top">
        <div style="flex:1;min-width:0;">
          <div class="vg-top-t">처음 키우는 보호자를 위한<br>돌봄 가이드</div>
          <div class="vg-prog"><i style="width:${pct}%"></i></div>
          <div class="vg-prog-t"><span data-no-i18n>${doneN} / ${learnable.length}</span> 따라 해 봤어요</div>
        </div>
        <img src="assets/clear/mascot-smile.png" alt="" class="vg-top-img">
      </div>
      ${mySection()}
      <div class="vg-h2">따라 하기</div>
      <div class="vg-list">
        ${TOPICS.map(t => `<div class="vg-item" onclick="VG.open('${t.id}')">
          <div class="vg-item-ic" style="background:${tint(t)}">${t.e}</div>
          <div class="vg-item-x">
            <div class="vg-item-t">${esc(t.t)}${done.has(t.id) ? ' <span class="vg-done">✓</span>' : ''}</div>
            <div class="vg-meta">${t.plain ? `<span>${t.steps.length}가지</span>` : `<span>⏱ ${esc(t.min)}</span><span class="vg-dots">${dots(t.lv)}</span><span>${LV[t.lv]}</span>`}${t.video ? '<span class="vg-v">▶ 영상</span>' : ''}</div>
          </div>
          <span class="arr">›</span>
        </div>`).join('')}
        <div class="vg-item" onclick="VG.breeds()">
          <div class="vg-item-ic" style="background:var(--bg-2)">📖</div>
          <div class="vg-item-x"><div class="vg-item-t">품종별 주의사항</div><div class="vg-meta"><span>강아지·고양이 ${BREED_GROUPS.length + 2}가지</span></div></div>
          <span class="arr">›</span>
        </div>
      </div>
      <div class="vg-foot">수의사 진료를 대신하지 않아요</div>`;
    body.scrollTop = 0;
  }

  function renderBreeds() {
    const body = $('vg-guide-body');
    if (!body) return;
    body.innerHTML = `
      <div class="vg-h2" style="margin-top:4px;">품종별 주의사항</div>
      ${allGroups().map(g => groupBlock(g)).join('')}
      <div class="vg-foot">품종에 따른 경향일 뿐, 모든 아이에게 생기진 않아요</div>
      <button class="vx-btn gray" style="margin-top:12px;" onclick="VG.open()">가이드 목록으로</button>`;
    body.scrollTop = 0;
  }

  function videoUrl(t) {
    const q = t.video[lang()] || t.video.en;
    return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
  }

  // ---------- 상세 (레시피 앱처럼: 시간·난이도·준비물 → 따라 하기) ----------
  function renderDetail(t) {
    const body = $('vg-guide-body');
    if (!body) return;
    body.innerHTML = `
      <div class="vg-cover" style="background:${tint(t)}">
        <div class="e">${t.e}</div>
        <div class="t">${esc(t.t)}</div>
        ${t.plain ? '' : `<div class="vg-cover-meta"><span>⏱ ${esc(t.min)}</span><span><span class="vg-dots">${dots(t.lv)}</span> ${LV[t.lv]}</span><span>${t.steps.length}단계</span></div>`}
        ${t.intro ? `<div class="s">${esc(t.intro)}</div>` : ''}
      </div>
      ${t.prep && t.prep.length ? `<div class="vg-h3">준비물</div><div class="vg-prep">${t.prep.map(p => `<span>${esc(p)}</span>`).join('')}</div>` : ''}
      <button class="vg-start" onclick="VG.story('${t.id}')">${t.plain ? '하나씩 보기' : '▶ 따라 하기 시작'}</button>
      ${t.video ? `<a class="vg-video" href="${videoUrl(t)}" target="_blank" rel="noopener">수의사 영상으로 보기 <span>YouTube ↗</span></a>` : ''}
      <div class="vg-h3">${esc(t.stepsTitle || '한눈에 보기')}</div>
      <div class="vg-steps">
        ${t.steps.map((s, i) => `<div class="vg-row" onclick="VG.story('${t.id}', ${i})">
          ${t.plain ? '' : `<span class="n">${i + 1}</span>`}<span class="e">${s[0]}</span>
          <div class="x"><div class="t">${esc(s[1])}</div>${s[2] ? `<div class="s">${esc(s[2])}</div>` : ''}</div>
        </div>`).join('')}
      </div>
      ${t.tip ? `<div class="vg-tip">💡 ${esc(t.tip)}</div>` : ''}
      ${(t.dont.length || t.go.length) ? `<div class="vg-two">
        ${t.dont.length ? `<div class="vg-box no"><div class="h">❌ 하지 마세요</div>${t.dont.map(s => `<div class="i">${esc(s)}</div>`).join('')}</div>` : ''}
        ${t.go.length ? `<div class="vg-box go"><div class="h">🏥 병원 가요</div>${t.go.map(s => `<div class="i">${esc(s)}</div>`).join('')}</div>` : ''}
      </div>` : ''}
      ${t.firstAid && window.VX ? `<button class="vx-btn pink" style="margin-top:12px;" onclick="VX.openFirstAid('${t.firstAid}')">⛑️ 뭔가 먹었다면: 응급처치 가이드</button>` : ''}
      <div class="vg-foot">처음이라면 병원에서 한 번 배워 보세요</div>`;
    body.scrollTop = 0;
  }

  // ---------- 스토리형 따라 하기 (한 화면에 한 단계, 탭해서 넘기기) ----------
  let st = null; // { t, i }
  function story(id, start) {
    const t = TOPICS.find(x => x.id === id);
    if (!t) return;
    closeStory();
    st = { t, i: start || 0 };
    const el = document.createElement('div');
    el.id = 'vg-story';
    el.innerHTML = '<div class="vg-st" id="vg-st"></div>';
    document.body.appendChild(el);
    drawStory();
  }
  function drawStory() {
    const box = $('vg-st');
    if (!box || !st) return;
    const { t, i } = st;
    const n = t.steps.length;
    box.style.background = tint(t);
    const bars = `<div class="vg-bars">${t.steps.map((_, k) => `<i class="${k < i ? 'full' : k === i ? 'cur' : ''}"></i>`).join('')}<i class="${i >= n ? 'cur' : ''}"></i></div>`;
    const head = `<div class="vg-st-head"><span>${t.e} ${esc(t.t)}</span><button onclick="VG.closeStory()" aria-label="닫기">✕</button></div>`;
    if (i >= n) {
      box.innerHTML = `${bars}${head}
        <div class="vg-st-body">
          <img src="assets/clear/mascot-happy.png" alt="" class="vg-st-mascot">
          <div class="vg-st-t">${t.plain ? '꼭 기억해 주세요!' : '잘했어요!'}</div>
          ${(t.dont.length || t.go.length) ? `<div class="vg-st-sum">
            ${t.dont.length ? `<div class="no"><b>❌ 하지 마세요</b>${t.dont.map(s => `<div>${esc(s)}</div>`).join('')}</div>` : ''}
            ${t.go.length ? `<div class="go"><b>🏥 병원 가요</b>${t.go.map(s => `<div>${esc(s)}</div>`).join('')}</div>` : ''}
          </div>` : ''}
        </div>
        <div class="vg-st-foot"><button class="ghost" onclick="VG.storyGo(-1)">‹ 이전</button><button class="main" onclick="VG.finish()">완료 ✓</button></div>`;
      return;
    }
    const s = t.steps[i];
    box.innerHTML = `${bars}${head}
      <div class="vg-st-tap l" onclick="VG.storyGo(-1)"></div><div class="vg-st-tap r" onclick="VG.storyGo(1)"></div>
      <div class="vg-st-body">
        <div class="vg-st-pic">${s[0]}</div>
        <div class="vg-st-step">${t.plain ? '이것만은 피하세요' : `<span data-no-i18n>STEP ${i + 1}</span>`}</div>
        <div class="vg-st-t">${esc(s[1])}</div>
        ${s[2] ? `<div class="vg-st-s">${esc(s[2])}</div>` : ''}
      </div>
      <div class="vg-st-foot"><button class="ghost" onclick="VG.storyGo(-1)" ${i === 0 ? 'disabled' : ''}>‹ 이전</button><button class="main" onclick="VG.storyGo(1)">${i === n - 1 ? '마무리' : '다음 ›'}</button></div>`;
  }
  function storyGo(d) {
    if (!st) return;
    st.i = Math.max(0, Math.min(st.t.steps.length, st.i + d));
    drawStory();
  }
  function closeStory() { const el = $('vg-story'); if (el) el.remove(); st = null; }
  function finish() {
    if (st) markDone(st.t.id);
    const id = st && st.t.id;
    closeStory();
    if (activeScreen() === 'guide' && id) { const t = TOPICS.find(x => x.id === id); if (t) renderDetail(t); }
  }

  // ---------- 품종 카드 시트 ----------
  function group(id) {
    const g = allGroups().find(x => x.id === id);
    if (!g) return;
    closeSheet();
    const bg = document.createElement('div');
    bg.id = 'vg-sheet';
    bg.className = 'vx-sheet-bg';
    bg.onclick = (e) => { if (e.target === bg) closeSheet(); };
    bg.innerHTML = `<div class="vx-sheet">${groupBlock(g, true)}
      <div class="vg-foot" style="margin:6px 0 12px;">약을 먹이거나 바꾸기 전에는 꼭 수의사와 상의하세요.</div>
      <button class="vx-btn gray" onclick="VG.closeSheet()">닫기</button></div>`;
    document.body.appendChild(bg);
  }
  function closeSheet() { const el = $('vg-sheet'); if (el) el.remove(); }

  let from = null;
  function open(id) {
    makeScreen('guide', '초보 보호자 가이드');
    const t = id ? TOPICS.find(x => x.id === id) : null;
    if (t) renderDetail(t); else renderList();
    if (activeScreen() !== 'guide') { from = activeScreen(); go('guide'); }
  }
  function breeds() {
    open();
    renderBreeds();
  }
  function back() {
    closeStory(); closeSheet();
    if (from && from !== 'guide') { go(from); return; }
    go('home');
  }
  function addPet() {
    if (window.VX && VX.startPet) VX.startPet(); else go('profile-add');
  }

  function renderHomeEntry() {
    const scroll = document.querySelector('[data-s="home"] .scroll');
    if (!scroll || $('vg-home')) return;
    const card = document.createElement('div');
    card.id = 'vg-home';
    card.className = 'card';
    card.style.cssText = 'padding:14px 16px;margin-top:12px;';
    card.innerHTML = `<div class="vx-fa-entry" onclick="VG.open()">
      <div class="vx-rem-ico vg-ico">🐾</div>
      <div style="flex:1;min-width:0;"><div class="vx-rem-title">초보 보호자 가이드</div><div class="vx-rem-when">약 먹이기 · 항문낭 · 품종별 주의사항</div></div>
      <span style="color:var(--txt-lo);font-size:18px;">›</span></div>`;
    const fa = $('vx-home-fa');
    if (fa) fa.insertAdjacentElement('afterend', card);
    else { const quick = scroll.querySelector('.home-quick'); if (quick) quick.insertAdjacentElement('afterend', card); else scroll.appendChild(card); }
  }

  if (typeof go === 'function') {
    const _vgGo = window.go || go;
    window.go = function (id) {
      if (id !== 'guide') { closeStory(); closeSheet(); }
      _vgGo(id);
      try {
        if (id === 'home') renderHomeEntry();
        if (id === 'guide' && $('vg-guide-body') && !$('vg-guide-body').innerHTML.trim()) renderList();
      } catch (e) { console.warn('[owner-guide] 화면 이동 후 처리 실패', e); }
    };
  }

  // 키보드(←/→/Esc)로도 넘기기
  document.addEventListener('keydown', (e) => {
    if (!st) return;
    if (e.key === 'ArrowRight') storyGo(1);
    else if (e.key === 'ArrowLeft') storyGo(-1);
    else if (e.key === 'Escape') closeStory();
  });

  window.VG = { open, breeds, back, addPet, story, storyGo, closeStory, finish, group, closeSheet,
    _test: { TOPICS, BREED_GROUPS, SPECIES_COMMON, matchBreed } };

  function init() {
    makeScreen('guide', '초보 보호자 가이드');
    renderHomeEntry();
    if (location.hash === '#guide') setTimeout(() => open(), 300);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
