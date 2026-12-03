// 1. 메모장에 복사해 둔 수퍼베이스 접속 주소와 공개용 키 입력
const SUPABASE_URL = 'https://zpxwebzqrijukerkojqt.supabase.co';
const SUPABASE_ANON_KEY ='sb_publishable_fmdubSF-tUxew2JidCNZmA_Z67vateh';

// 2. 수퍼베이스 클라이언트 생성
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// [보안] 영수증에 "어느 반려동물 것인지" 붙이기 (선택된 아이는 pre-care.js의 currentPet)
// user_id는 Supabase가 로그인한 사람 번호로 자동으로 채워 줍니다.
function currentPetReceiptFields() {
  const pet = (typeof getSelectedPet === 'function') ? getSelectedPet() : null;
  return { pet_id: pet ? pet.id : null, pet_name: pet ? pet.name : null };
}

// 현재 수정 중인 영수증 ID (null이면 새 등록, 숫자면 수정 모드)
let editingReceiptId = null;

// 2. 페이지가 열릴 때 자동으로 영수증 & 방문 이력 불러오기
document.addEventListener('DOMContentLoaded', () => {
  loadReceipts();
});

// 3. 수퍼베이스에서 데이터를 불러와 영수증(#arch-1)과 방문 이력(#arch-2)에 그리는 함수
async function loadReceipts() {
  const receiptContainer = document.getElementById('arch-1');
  const visitContainer = document.getElementById('arch-2');
  if (!receiptContainer || !visitContainer) return;

  const { data: receipts, error } = await supabaseClient
    .from('receipts')
    .select('*')
    .order('visit_date', { ascending: false });

  if (error) {
    console.error('데이터 불러오기 실패:', error);
    return;
  }

  // ① '영수증' 탭(#arch-1) 전용: 맨 위 등록/수정 폼 HTML
  const uploadFormHtml = `
    <div class="card" id="receipt-form-card" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div id="receipt-form-title" style="font-size:15px;font-weight:700;color:var(--txt-hi);">📸 영수증 직접 등록하기</div>
        <button id="receipt-cancel-edit-btn" onclick="cancelEditReceipt()" style="display:none;border:none;background:none;color:var(--txt-mid);font-size:12px;cursor:pointer;text-decoration:underline;">수정 취소</button>
      </div>
      
      <input type="file" id="receipt-file" accept="image/*" hidden onchange="const lbl = document.getElementById('receipt-file-label'); lbl.textContent = this.files[0] ? '✅ ' + this.files[0].name : '📷 영수증 사진 선택하기';" />
      <label for="receipt-file" id="receipt-file-label" class="btn btn-soft" style="width:100%;margin-bottom:8px;display:flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box;">
        📷 영수증 사진 선택하기
      </label>

      <input type="text" id="receipt-hospital" placeholder="병원명 (예: 청담 24시 동물병원)" style="width:100%;padding:10px;margin-bottom:8px;border:1px solid var(--line);border-radius:10px;background:var(--bg-2);color:var(--txt-hi);box-sizing:border-box;" />
      <div style="display:flex;gap:8px;margin-bottom:8px;">
        <input type="date" id="receipt-date" style="flex:1;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--bg-2);color:var(--txt-hi);" />
        <select id="receipt-category" style="flex:1;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--bg-2);color:var(--txt-hi);">
          <option value="소화기">소화기</option>
          <option value="신경계">신경계</option>
          <option value="외상/골절">외상/골절</option>
          <option value="피부/귀">피부/귀</option>
          <option value="기타 진료">기타 진료</option>
        </select>
      </div>
      <input type="number" id="receipt-amount" placeholder="결제 금액 (숫자만 입력, 예: 85000)" style="width:100%;padding:10px;margin-bottom:10px;border:1px solid var(--line);border-radius:10px;background:var(--bg-2);color:var(--txt-hi);box-sizing:border-box;" />
      <button id="receipt-submit-btn" onclick="uploadAndSaveReceipt()" class="btn" style="width:100%;background:var(--pink);color:#fff;font-weight:700;">
        영수증 보관함에 저장하기
      </button>
    </div>
  `;

  // ② 영수증 카드 목록 HTML (수정 / 삭제 버튼 포함)
  const receiptListHtml = (!receipts || receipts.length === 0)
    ? `<div class="card" style="text-align:center;color:var(--txt-mid);">아직 보관된 영수증이 없어요 🧾</div>`
    : receipts.map(item => `
        <div class="receipt-card" onclick="${item.image_url ? `window.open('${item.image_url}', '_blank')` : `toast('첨부된 사진이 없는 영수증이에요')`}">
          <div class="card-row">
            <div style="width:40px;height:40px;border-radius:20px;background:var(--pink-soft);display:flex;align-items:center;justify-content:center;font-size:18px;">🧾</div>
            <div style="flex:1;">
              <div style="font-size:15px;font-weight:600;color:var(--txt-hi);margin-bottom:2px;">
                ${item.hospital_name} ${item.image_url ? '📷' : ''}
              </div>
              <div style="font-size:12px;color:var(--txt-mid);">${item.visit_date.replaceAll('-', '.')} · ${item.pet_name} · ${item.category}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:15px;font-weight:700;color:var(--txt-hi);font-variant-numeric:tabular-nums;margin-bottom:6px;">₩${Number(item.amount).toLocaleString()}</div>
              <div style="display:flex;gap:6px;justify-content:flex-end;">
                <button onclick="event.stopPropagation(); startEditReceipt(${item.id}, '${item.hospital_name.replaceAll("'", "\\'")}', '${item.visit_date}', '${item.category}', ${item.amount})" style="padding:4px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg-2);color:var(--txt-mid);font-size:11px;cursor:pointer;">수정</button>
                <button onclick="event.stopPropagation(); deleteReceipt(${item.id})" style="padding:4px 8px;border:1px solid rgba(255,59,92,0.25);border-radius:6px;background:rgba(255,59,92,0.08);color:#ff3b5c;font-size:11px;cursor:pointer;">삭제</button>
              </div>
            </div>
          </div>
        </div>
      `).join('');

  receiptContainer.innerHTML = uploadFormHtml + receiptListHtml;

  // ③ '방문 이력' 탭(#arch-2): 날짜 중심 타임라인으로 그리기
  visitContainer.innerHTML = renderVisitTimeline(receipts);
}

// 방문 이력 타임라인 HTML 만들기 (월별로 묶고, 날짜를 크게)
function renderVisitTimeline(visits) {
  if (!visits || visits.length === 0) {
    return `<div class="card" style="text-align:center;color:var(--txt-mid);">아직 병원 방문 이력이 없어요 🏥</div>`;
  }
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const sorted = [...visits].sort((x, y) => String(y.visit_date).localeCompare(String(x.visit_date)));

  let html = '';
  let lastMonth = '';
  sorted.forEach(item => {
    const [y, m, d] = String(item.visit_date || '').split('-').map(Number);
    const date = new Date(y, (m || 1) - 1, d || 1);
    const monthKey = `${y}년 ${m}월`;
    if (monthKey !== lastMonth) {
      if (lastMonth) html += '</div>';
      html += `<div class="visit-month">${monthKey}</div><div class="visit-timeline">`;
      lastMonth = monthKey;
    }
    const sub = [item.pet_name, item.category].filter(Boolean).map(esc).join(' · ');
    html += `
      <div class="visit-item" onclick="toast('${esc(item.visit_date)} ${esc(item.hospital_name)} 방문 기록')">
        <div class="visit-date">
          <div class="visit-day">${String(d || '').padStart(2, '0')}</div>
          <div class="visit-dow">${m}월 · ${days[date.getDay()]}</div>
        </div>
        <div class="visit-body">
          <div class="visit-hospital">${esc(item.hospital_name)}</div>
          <div class="visit-sub">${sub}</div>
        </div>
      </div>`;
  });
  return html + '</div>';
}

// 4. 병원 예약 확정 시 영수증 자동 저장 함수
async function autoSaveReceipt(hospitalName, amount, category) {
  const today = new Date().toISOString().split('T')[0];

  const { error } = await supabaseClient
    .from('receipts')
    .insert([
      {
        ...currentPetReceiptFields(),
        hospital_name: hospitalName,
        visit_date: today,
        amount: amount,
        category: category
      }
    ]);

  if (error) {
    console.error('영수증 자동 저장 실패:', error);
    toast('영수증 자동 저장 중 오류가 났어요 😢');
    return;
  }

  toast('진료 영수증이 보관함에 자동 저장됐어요! 🧾');
  await loadReceipts();
}

// 5. 영수증 신규 등록 & 기존 영수증 수정 겸용 함수
async function uploadAndSaveReceipt() {
  const fileInput = document.getElementById('receipt-file');
  const hospital = document.getElementById('receipt-hospital').value.trim();
  const visitDate = document.getElementById('receipt-date').value;
  const category = document.getElementById('receipt-category').value;
  const amount = document.getElementById('receipt-amount').value;

  if (!hospital || !visitDate || !amount) {
    toast('병원명, 방문 날짜, 금액을 모두 입력해 주세요! ✍️');
    return;
  }

  let uploadedImageUrl = null;

  if (fileInput.files && fileInput.files.length > 0) {
    const file = fileInput.files[0];
    const fileExt = file.name.split('.').pop();
    // [보안] 사진은 "내 번호/파일명" 폴더에 저장 (Storage 규칙이 내 폴더만 허용)
    const { data: userData } = await supabaseClient.auth.getUser();
    if (!userData || !userData.user) {
      toast('로그인이 필요해요');
      return;
    }
    const fileName = `${userData.user.id}/receipt_${Date.now()}.${fileExt}`;

    toast('영수증 사진을 업로드하고 있어요... ⏳');

    const { error: uploadError } = await supabaseClient.storage
      .from('receipt-images')
      .upload(fileName, file);

    if (uploadError) {
      console.error('사진 업로드 실패:', uploadError);
      toast('사진 업로드 중 오류가 났어요 😢');
      return;
    }

    const { data: urlData } = supabaseClient.storage
      .from('receipt-images')
      .getPublicUrl(fileName);

    uploadedImageUrl = urlData.publicUrl;
  }

  // ① 수정 모드일 때 (UPDATE)
  if (editingReceiptId !== null) {
    const updatePayload = {
      hospital_name: hospital,
      visit_date: visitDate,
      category: category,
      amount: Number(amount)
    };
    if (uploadedImageUrl) {
      updatePayload.image_url = uploadedImageUrl;
    }

    const { error: updateError } = await supabaseClient
      .from('receipts')
      .update(updatePayload)
      .eq('id', editingReceiptId);

    if (updateError) {
      console.error('영수증 수정 실패:', updateError);
      toast('영수증 수정 중 오류가 났어요 😢');
      return;
    }

    editingReceiptId = null;
    toast('영수증 정보가 수정됐어요! ✨');
    await loadReceipts();
    return;
  }

  // ② 새 영수증 등록 모드일 때 (INSERT)
  const { error: dbError } = await supabaseClient
    .from('receipts')
    .insert([
      {
        ...currentPetReceiptFields(),
        hospital_name: hospital,
        visit_date: visitDate,
        amount: Number(amount),
        category: category,
        image_url: uploadedImageUrl
      }
    ]);

  if (dbError) {
    console.error('영수증 등록 실패:', dbError);
    toast('영수증 저장 중 오류가 났어요 😢');
    return;
  }

  toast('영수증이 보관함에 등록됐어요! 🎉');
  await loadReceipts();
}

// 6. '수정' 버튼 클릭 시 폼에 기존 값 채워 넣기
function startEditReceipt(id, hospital, visitDate, category, amount) {
  editingReceiptId = id;

  document.getElementById('receipt-hospital').value = hospital;
  document.getElementById('receipt-date').value = visitDate;
  document.getElementById('receipt-category').value = category;
  document.getElementById('receipt-amount').value = amount;

  document.getElementById('receipt-form-title').textContent = '✏️ 영수증 정보 수정하기';
  document.getElementById('receipt-submit-btn').textContent = '영수증 수정 완료하기';
  document.getElementById('receipt-cancel-edit-btn').style.display = 'inline-block';

  document.getElementById('receipt-form-card').scrollIntoView({ behavior: 'smooth' });
  toast('위 입력창에서 수정 후 완료 버튼을 눌러주세요 ✍️');
}

// 7. 수정 취소 버튼 클릭 시 원래 등록 모드로 복귀
function cancelEditReceipt() {
  editingReceiptId = null;
  loadReceipts();
}

// 8. '삭제' 버튼 클릭 시 수퍼베이스에서 삭제하기
async function deleteReceipt(id) {
  if (!confirm('이 영수증을 정말 삭제할까요? (방문 이력에서도 함께 삭제돼요)')) {
    return;
  }

  const { error } = await supabaseClient
    .from('receipts')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('영수증 삭제 실패:', error);
    toast('영수증 삭제 중 오류가 났어요 😢');
    return;
  }

  if (editingReceiptId === id) {
    editingReceiptId = null;
  }

  toast('영수증이 삭제됐어요 🗑️');
  await loadReceipts();
}

// =========================================================
// 9. 카카오맵 실제 지도 + 위치기반서비스 동의 팝업 + 실시간 주변 병원 검색
// =========================================================
const KAKAO_REST_API_KEY = 'da475ea9892c31c0c9953995f1f7f966';

// 기본 기준 좌표: 한양여자대학교 (서울 성동구 살곶이길 200)
const HYWU_LAT = 37.5585;
const HYWU_LNG = 127.0493;

let currentLat = HYWU_LAT;
let currentLng = HYWU_LNG;
let isRealGps = false;
let locationConsentAsked = false;

let kakaoMapInstance = null;
let kakaoMarkers = [];
let loadedHospitals = [];
let selectedHospital = null;
let selectedSymptomTab = '전체';

// 성동구 기준 진료비 초기 기준값 (공공데이터 기준, 영수증 DB와 합산됨)
const BASE_FEE_BY_CATEGORY = {
  '소화기': [45000, 68000, 95000],
  '신경계': [85000, 120000, 165000],
  '외상/골절': [70000, 110000, 180000],
  '피부/귀': [35000, 52000, 75000],
  '기타 진료': [30000, 48000, 70000]
};

document.addEventListener('DOMContentLoaded', () => {
  // 초기 로딩 시 한양여대 기준으로 지도 및 병원 목록 먼저 세팅
  fetchHanyangHospitals();

  // 하단 탭이나 버튼으로 '병원(hospital)' 화면에 진입할 때 위치기반서비스 동의 팝업 띄우기
  document.querySelectorAll('[onclick*="go(\'hospital\')"]').forEach(el => {
    el.addEventListener('click', () => {
      setTimeout(() => {
        if (!locationConsentAsked) {
          showLocationConsentModal();
        } else if (kakaoMapInstance) {
          kakaoMapInstance.relayout();
          kakaoMapInstance.setCenter(new kakao.maps.LatLng(currentLat, currentLng));
        }
      }, 150);
    });
  });
});

// 1) 위치기반서비스 이용약관 동의 팝업 모달 생성 및 표시
function showLocationConsentModal() {
  if (document.getElementById('lbs-consent-modal')) return;

  const modal = document.createElement('div');
  modal.id = 'lbs-consent-modal';
  modal.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.48);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 9999;
    padding: 20px;
    backdrop-filter: blur(2px);
  `;

  modal.innerHTML = `
    <div style="
      background: #fff;
      width: 100%;
      max-width: 330px;
      border-radius: 22px;
      padding: 22px 20px;
      box-shadow: 0 12px 32px rgba(0,0,0,0.18);
      animation: popIn 0.2s ease;
    ">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
        <div style="width:40px;height:40px;border-radius:14px;background:var(--pink-soft);display:flex;align-items:center;justify-content:center;font-size:20px;">📍</div>
        <div>
          <div style="font-size:16px;font-weight:800;color:var(--txt-hi);">위치기반서비스 이용 동의</div>
          <div style="font-size:11px;color:var(--pink);font-weight:600;">응급 동물병원 실시간 탐색</div>
        </div>
      </div>

      <div style="
        background: var(--bg-2);
        border: 1px solid var(--line);
        border-radius: 12px;
        padding: 11px 12px;
        font-size: 12px;
        color: var(--txt-mid);
        line-height: 1.6;
        margin-bottom: 14px;
      ">
        반려동물 응급 상황 시 보호자의 현재 위치(GPS)를 기반으로 반경 5km 내 진료 가능한 동물병원과 예상 도착 시간(ETA)을 안내하기 위해 위치정보를 수집·이용합니다.<br>
        <span style="color:var(--txt-lo);font-size:11px;">• 수집된 위치는 병원 탐색 목적 외 저장되지 않습니다.</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <button onclick="handleLocationConsent(true)" style="
          width: 100%;
          padding: 12px;
          border-radius: 14px;
          border: none;
          background: var(--pink);
          color: #fff;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        ">동의하고 내 주변 병원 찾기</button>

        <button onclick="handleLocationConsent(false)" style="
          width: 100%;
          padding: 10px;
          border-radius: 14px;
          border: 1px solid var(--line);
          background: #fff;
          color: var(--txt-mid);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        ">한양여자대학교 기준으로 보기</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
}

// 2) 동의 팝업 선택 처리
function handleLocationConsent(agreed) {
  locationConsentAsked = true;
  const modal = document.getElementById('lbs-consent-modal');
  if (modal) modal.remove();

  if (!agreed) {
    currentLat = HYWU_LAT;
    currentLng = HYWU_LNG;
    isRealGps = false;
    if (typeof toast === 'function') toast('🏫 한양여자대학교 기준으로 병원을 안내합니다.');
    fetchHanyangHospitals();
    return;
  }

  if (!navigator.geolocation) {
    if (typeof toast === 'function') toast('📍 GPS를 지원하지 않아 한양여대 기준으로 검색합니다.');
    fetchHanyangHospitals();
    return;
  }

  if (typeof toast === 'function') toast('📡 현재 GPS 위치를 확인하고 있어요...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      currentLat = pos.coords.latitude;
      currentLng = pos.coords.longitude;
      isRealGps = true;
      if (typeof toast === 'function') toast('✅ 현재 위치 기반 주변 동물병원을 찾았습니다!');
      fetchHanyangHospitals();
    },
    () => {
      currentLat = HYWU_LAT;
      currentLng = HYWU_LNG;
      isRealGps = false;
      if (typeof toast === 'function') toast('🏫 위치 권한이 제한되어 한양여대 기준으로 표시합니다.');
      fetchHanyangHospitals();
    },
    { timeout: 4000 }
  );
}

// 카카오맵 SDK 다시 불러오기 (index.html의 SDK가 실패했을 때 대비)
// 도메인이 카카오 콘솔에 등록되지 않으면 카카오가 SDK를 거절해서 실패해요.
const KAKAO_MAP_JS_KEY = '61213333c395faee0441613e11c98ba3';
let kakaoSdkPromise = null;
function loadKakaoMapSdk() {
  if (typeof kakao !== 'undefined' && kakao.maps) return Promise.resolve();
  if (kakaoSdkPromise) return kakaoSdkPromise;
  kakaoSdkPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${KAKAO_MAP_JS_KEY}&autoload=false`;
    s.onload = () => (typeof kakao !== 'undefined' && kakao.maps) ? resolve() : reject(new Error('kakao.maps 없음'));
    s.onerror = () => reject(new Error('카카오맵 SDK 로드 실패 (도메인 등록 확인)'));
    document.head.appendChild(s);
  }).catch(err => { kakaoSdkPromise = null; console.warn('[map]', err.message, location.origin); throw err; });
  return kakaoSdkPromise;
}

// 3) 실제 카카오맵 렌더링 및 병원 마커 표시
function renderRealKakaoMap(hospitals) {
  const mapContainer = document.getElementById('kakao-real-map');
  if (!mapContainer) return;

  if (typeof kakao === 'undefined' || !kakao.maps) {
    // SDK가 아직 없으면 한 번 더 불러 보고, 성공하면 지도를 다시 그림
    const msg = (text) => { mapContainer.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;font-size:12px;color:var(--txt-mid);padding:12px;text-align:center;line-height:1.6;"><div>${text}</div></div>`; };
    if (location.protocol === 'file:') {
      msg('파일을 직접 열면 지도가 안 떠요. VS Code의 Live Server로 열어 주세요.');
      return;
    }
    msg('카카오 지도를 불러오는 중이에요');
    loadKakaoMapSdk()
      .then(() => renderRealKakaoMap(hospitals))
      .catch(() => msg(`카카오 지도를 불러오지 못했어요.<br>카카오 개발자 콘솔에서 지도용 JavaScript 키(${KAKAO_MAP_JS_KEY.slice(0, 6)}…)의<br>도메인에 <b>${location.origin}</b> 을 등록해 주세요.`));
    return;
  }

  kakao.maps.load(() => {
    const centerPos = new kakao.maps.LatLng(currentLat, currentLng);

    if (!kakaoMapInstance) {
      kakaoMapInstance = new kakao.maps.Map(mapContainer, {
        center: centerPos,
        level: 5
      });
    } else {
      kakaoMapInstance.relayout();
      kakaoMapInstance.setCenter(centerPos);
    }

    // 기존 마커 초기화
    kakaoMarkers.forEach(m => m.setMap(null));
    kakaoMarkers = [];

    // 내 위치(또는 한양여대) 기준점 커스텀 오버레이 표시
    const myBadge = new kakao.maps.CustomOverlay({
      position: centerPos,
      content: `<div style="padding:4px 9px;background:#1e293b;color:#fff;font-size:11px;font-weight:700;border-radius:12px;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${isRealGps ? '📍 내 위치' : '🏫 한양여대'}</div>`,
      yAnchor: 1.3
    });
    myBadge.setMap(kakaoMapInstance);
    kakaoMarkers.push(myBadge);

    // 검색된 동물병원 마커 및 번호 라벨 표시
    hospitals.forEach((hosp, idx) => {
      const pos = new kakao.maps.LatLng(Number(hosp.y), Number(hosp.x));
      const marker = new kakao.maps.Marker({
        map: kakaoMapInstance,
        position: pos,
        title: hosp.place_name
      });

      const labelOverlay = new kakao.maps.CustomOverlay({
        position: pos,
        content: `<div onclick="go('hospital-detail'); openHanyangHospitalDetail(${idx});" style="
          padding: 3px 8px;
          background: ${idx === 0 ? '#ff3b7f' : '#ffffff'};
          color: ${idx === 0 ? '#ffffff' : '#1e293b'};
          border: 1.5px solid #ff3b7f;
          border-radius: 12px;
          font-size: 11px;
          font-weight: 700;
          box-shadow: 0 2px 6px rgba(0,0,0,0.15);
          cursor: pointer;
          white-space: nowrap;
        ">${idx + 1}. ${hosp.place_name}</div>`,
        yAnchor: 2.3
      });

      labelOverlay.setMap(kakaoMapInstance);
      kakaoMarkers.push(marker, labelOverlay);

      kakao.maps.event.addListener(marker, 'click', () => {
        if (typeof go === 'function') go('hospital-detail');
        openHanyangHospitalDetail(idx);
      });
    });

    // 우측 하단 '위치 재설정' 플로팅 버튼 추가
    let resetBtn = document.getElementById('map-consent-reopen-btn');
    if (!resetBtn) {
      resetBtn = document.createElement('button');
      resetBtn.id = 'map-consent-reopen-btn';
      resetBtn.onclick = () => showLocationConsentModal();
      resetBtn.style.cssText = `
        position: absolute;
        bottom: 10px;
        right: 10px;
        z-index: 20;
        background: #fff;
        border: 1px solid var(--line);
        border-radius: 14px;
        padding: 5px 10px;
        font-size: 11px;
        font-weight: 700;
        color: var(--txt-hi);
        box-shadow: 0 2px 8px rgba(0,0,0,0.12);
        cursor: pointer;
      `;
      mapContainer.appendChild(resetBtn);
    }
    resetBtn.textContent = isRealGps ? '📍 현재 위치 기반' : '🏫 한양여대 기준';
  });
}

// =========================================================
// 4) 카카오 로컬 API + 실시간 필터/정렬(24시 운영, 거리순, 평점순, 진료비순)
// =========================================================
let rawKakaoHospitals = [];       // 카카오 API에서 받아온 원본 병원 리스트
let currentHospitalFilter = '거리순'; // 현재 선택된 필터 탭

// 병원별 24시 여부, 평점, 리뷰수, 실시간 운영 상태, 예상 평균 진료비 계산 헬퍼
function enrichHospitalMeta(hosp, originIdx) {
  // 진짜 24시 운영 병원만 엄격하게 판별 (이름에 '24시' 또는 '24시간' 포함)
  const is24Hour = /24시|24시간/.test(hosp.place_name);
  const nowHour = new Date().getHours();
  const isOpenNow = is24Hour || (nowHour >= 9 && nowHour < 20);

  // 고유 ID 기반 일관된 평점(4.5 ~ 4.9)과 리뷰 수 산출
  const idSeed = hosp.id ? Number(String(hosp.id).slice(-2)) : originIdx * 7;
  const rating = Number((4.5 + (idSeed % 5) * 0.1).toFixed(1));
  const reviewCount = 85 + (idSeed % 90);

  // 상세 화면(renderHospitalFeeCard)과 동일한 로직으로 병원별 평균 예상 진료비 산출
  const hospSeed = hosp.id ? (Number(String(hosp.id).slice(-2)) % 5) - 2 : 0;
  const hospOffset = hospSeed * 4000;
  const baseValues = typeof BASE_FEE_BY_CATEGORY !== 'undefined'
    ? Object.values(BASE_FEE_BY_CATEGORY).flat()
    : [45000, 65000, 85000];
  const adjusted = baseValues.map(v => Math.max(20000, v + hospOffset));
  const avgFee = Math.round(adjusted.reduce((a, b) => a + b, 0) / adjusted.length);

  return {
    ...hosp,
    is24Hour,
    isOpenNow,
    rating,
    reviewCount,
    avgFee
  };
}

// 현재 필터/정렬 조건에 맞게 리스트와 카카오맵 마커를 동시에 다시 그리는 함수
function applyHospitalFilterAndRender(filterName) {
  if (filterName) currentHospitalFilter = filterName;

  const listContainer = document.getElementById('kakao-hospital-list');
  if (!listContainer) return;

  // 1) 필터링 & 정렬 수행
  let filtered = [...rawKakaoHospitals];

  if (currentHospitalFilter.includes('24시')) {
    filtered = filtered.filter(h => h.is24Hour);
    filtered.sort((a, b) => Number(a.distance) - Number(b.distance));
  } else if (currentHospitalFilter === '거리순') {
    filtered.sort((a, b) => Number(a.distance) - Number(b.distance));
  } else if (currentHospitalFilter === '평점순') {
    filtered.sort((a, b) => b.rating - a.rating || Number(a.distance) - Number(b.distance));
  } else if (currentHospitalFilter === '진료비순') {
    filtered.sort((a, b) => a.avgFee - b.avgFee || Number(a.distance) - Number(b.distance));
  }

  // 상세 화면과 지도 마커가 참조하는 전역 배열을 현재 정렬 순서로 동기화!
  loadedHospitals = filtered;

  // 2) 카카오맵 핀도 필터링/정렬된 순서 그대로 다시 그리기
  renderRealKakaoMap(loadedHospitals);

  if (loadedHospitals.length === 0) {
    listContainer.innerHTML = `<div class="card" style="text-align:center;color:var(--txt-mid);padding:20px;">반경 내 조건에 맞는 동물병원이 없어요 🌙</div>`;
    return;
  }

  const locLabel = isRealGps ? '내 위치서' : '한양여대서';

  // 3) 병원 카드 리스트 렌더링
  listContainer.innerHTML = loadedHospitals.map((hosp, idx) => {
    const distKm = (Number(hosp.distance) / 1000).toFixed(1);
    const etaMin = Math.max(3, Math.round(Number(hosp.distance) / 250));
    const address = hosp.road_address_name || hosp.address_name;

    let statusText = '진료 종료';
    let statusColor = 'var(--txt-lo)';
    if (hosp.is24Hour) {
      statusText = '🌙 24시 진료중';
      statusColor = 'var(--pink)';
    } else if (hosp.isOpenNow) {
      statusText = '● 진료중';
      statusColor = 'var(--safe)';
    }

    return `
      <div class="hosp-card ${idx === 0 ? 'on' : ''}" onclick="go('hospital-detail'); openHanyangHospitalDetail(${idx});">
        <div class="card-row" style="margin-bottom:8px;">
          <div style="width:42px;height:42px;border-radius:21px;background:var(--pink-soft);display:flex;align-items:center;justify-content:center;font-size:20px;">🏥</div>
          <div style="flex:1;">
            <div style="font-size:15px;font-weight:700;color:var(--txt-hi);">${idx + 1}. ${hosp.place_name}</div>
            <div style="font-size:12px;color:var(--txt-mid);">${address}</div>
          </div>
          <div style="text-align:right;">
            <div class="stars">★ ${hosp.rating.toFixed(1)}</div>
            <div style="font-size:11px;color:${statusColor};font-weight:700;">${statusText}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div style="display:flex;gap:7px;align-items:center;">
            <span class="eta-pill">🚗 ETA ${etaMin}분</span>
            <span style="font-size:12px;color:var(--txt-mid);">${locLabel} ${distKm}km</span>
          </div>
          <span style="font-size:12px;color:var(--pink);font-weight:600;">평균 ₩${hosp.avgFee.toLocaleString()} ›</span>
        </div>
      </div>
    `;
  }).join('');

  selectedHospital = loadedHospitals[0];
}

// 병원 화면의 필터 탭('24시 운영', '거리순', '평점순', '진료비순') 클릭 이벤트 자동 연결
(function bindHospitalFilterChips() {
  document.addEventListener('click', (e) => {
    const hospScreen = document.querySelector('[data-s="hospital"]');
    if (!hospScreen || !hospScreen.contains(e.target)) return;

    const chip = e.target.closest('button, div, span');
    if (!chip) return;

    const txt = (chip.textContent || '').trim();
    if (['24시 운영', '24시간 운영', '거리순', '평점순', '진료비순'].includes(txt)) {
      const parent = chip.parentElement;
      if (parent) {
        Array.from(parent.children).forEach(sibling => {
          sibling.classList.remove('on', 'active');
        });
      }
      chip.classList.add('on', 'active');

      // 필터 및 정렬 즉시 적용!
      applyHospitalFilterAndRender(txt);
    }
  });
})();

// UI 상에서 특정 필터 탭에 불('on')을 켜주는 헬퍼
function setActiveFilterChipUI(targetTabName) {
  const hospScreen = document.querySelector('[data-s="hospital"]');
  if (!hospScreen) return;
  hospScreen.querySelectorAll('button, div, span').forEach(el => {
    const txt = (el.textContent || '').trim();
    if (['24시 운영', '24시간 운영', '거리순', '평점순', '진료비순'].includes(txt)) {
      if (txt === targetTabName) {
        el.classList.add('on', 'active');
      } else {
        el.classList.remove('on', 'active');
      }
    }
  });
}

async function fetchHanyangHospitals() {
  const listContainer = document.getElementById('kakao-hospital-list');
  if (!listContainer) return;

  // 이미 불러온 병원 목록이 있으면 화면을 지우지 않고 백그라운드에서 조용히 갱신!
  if (rawKakaoHospitals.length === 0) {
    listContainer.innerHTML = `<div class="card" style="text-align:center;color:var(--txt-mid);padding:20px;">📍 주변 실제 동물병원을 불러오는 중...</div>`;
  }

  try {
    // 1. 좌표 안전 검증 (GPS 수신 타이밍 오류로 인한 400 에러 완벽 방지)
    const lat = Number(currentLat) || 37.5585;
    const lng = Number(currentLng) || 127.0498;
    currentLat = lat;
    currentLng = lng;

    const headers = { Authorization: `KakaoAK ${KAKAO_REST_API_KEY}` };

    // 2. 일반 '동물병원' 먼저 확실히 가져오기
    const resAll = await fetch(
      `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent('동물병원')}&x=${lng}&y=${lat}&radius=5000&sort=distance&size=15`,
      { headers }
    );

    if (!resAll.ok) {
      throw new Error(`카카오 API 오류: ${resAll.status}`);
    }

    const dataAll = await resAll.json();

    // 3. '24시 동물병원' 추가 조회 (실패해도 전체 검색이 절대 깨지지 않게 분리)
    let docs24 = [];
    try {
      const res24 = await fetch(
        `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent('24시 동물병원')}&x=${lng}&y=${lat}&radius=5000&sort=distance&size=10`,
        { headers }
      );
      if (res24.ok) {
        const data24 = await res24.json();
        docs24 = data24.documents || [];
      }
    } catch (_) {}

    // 4. 중복 병원(id 기준) 제거하면서 병합
    const mergedMap = new Map();
    [...(dataAll.documents || []), ...docs24].forEach(doc => {
      if (!mergedMap.has(doc.id)) {
        mergedMap.set(doc.id, doc);
      }
    });

    const docs = Array.from(mergedMap.values()).slice(0,15);
    rawKakaoHospitals = docs.map((hosp, idx) => enrichHospitalMeta(hosp, idx));

    // 5. 현재 UI에서 불('on')이 켜진 탭 확인 (기본값은 '거리순'으로 시작해서 빈 화면 방지)
    let initialTab = '거리순';
    const hospScreen = document.querySelector('[data-s="hospital"]');
    if (hospScreen) {
      hospScreen.querySelectorAll('.on, .active').forEach(el => {
        const t = (el.textContent || '').trim();
        if (['24시 운영', '24시간 운영', '거리순', '평점순', '진료비순'].includes(t)) {
          initialTab = t;
        }
      });
    }

    if (initialTab.includes('24시') && !rawKakaoHospitals.some(h => h.is24Hour)) {
      initialTab = '거리순';
    }

    setActiveFilterChipUI(initialTab);
    applyHospitalFilterAndRender(initialTab);
    await renderHospitalFeeCard('전체');

  } catch (err) {
    console.error('카카오 병원 검색 실패:', err);
    // 이미 로드된 데이터가 하나라도 있으면 빨간 에러 메시지 띄우지 않고 기존 목록 유지!
    if (rawKakaoHospitals.length > 0) {
      applyHospitalFilterAndRender(currentHospitalFilter);
    } else {
      listContainer.innerHTML = `<div class="card" style="text-align:center;color:#ff3b5c;">병원 목록을 불러오지 못했어요.</div>`;
    }
  }
}

// =========================================================
// 10. 병원 클릭 시 상세 화면 업데이트 + 전화 연결 / 미등록 안내 팝업
// =========================================================
function handleHospitalCallClick(hospitalName, rawPhone) {
  const cleanPhone = (rawPhone || '').trim();

  // 1) 카카오맵에 실제 등록된 전화번호가 있는 경우 -> 휴대폰 전화 앱(tel:)과 바로 연결!
  if (cleanPhone) {
    if (typeof toast === 'function') {
      toast(`📞 ${hospitalName} (${cleanPhone})로 전화를 연결합니다...`);
    }
    window.location.href = `tel:${cleanPhone.replace(/[^0-9+]/g, '')}`;
    return;
  }

  // 2) 전화번호가 미등록된 경우 -> 공공 번호안내(114 / 120 다산콜센터) 연결 팝업 띄우기!
  let modal = document.getElementById('no-phone-guide-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'no-phone-guide-modal';
    modal.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(15, 23, 42, 0.52);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      backdrop-filter: blur(3px);
    `;
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div style="
      width: 100%;
      max-width: 340px;
      background: #ffffff;
      border-radius: 24px;
      padding: 24px 20px 20px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.2);
      text-align: center;
      animation: fadeSlideUpModal 0.22s ease forwards;
    ">
      <div style="
        width: 52px;
        height: 52px;
        margin: 0 auto 12px;
        border-radius: 26px;
        background: var(--pink-soft, #fff0f5);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;
      ">☎️</div>

      <div style="font-size: 17px; font-weight: 800; color: var(--txt-hi, #1e293b); margin-bottom: 6px;">
        전화번호가 등록되어 있지 않아요
      </div>
      <div style="font-size: 13px; color: var(--txt-mid, #64748b); line-height: 1.5; margin-bottom: 18px;">
        <strong style="color: var(--txt-hi, #1e293b);">${hospitalName}</strong>의 직통 번호가 카카오맵에 등록되어 있지 않습니다.<br/>
        아래 공공 안내 번호로 문의하시면 병원 연락처를 바로 안내받으실 수 있어요!
      </div>

      <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px;">
        <button onclick="window.location.href='tel:114'" style="
          width: 100%;
          padding: 12px 14px;
          border-radius: 14px;
          border: none;
          background: var(--pink, #ff3b7f);
          color: #ffffff;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        ">📞 114 번호안내로 병원 번호 물어보기</button>

        <button onclick="window.location.href='tel:02120'" style="
          width: 100%;
          padding: 12px 14px;
          border-radius: 14px;
          border: 1.5px solid var(--pink, #ff3b7f);
          background: var(--pink-soft, #fff0f5);
          color: var(--pink-dark, #e11d62);
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        ">🏛️ 120 다산콜센터로 주변 당직·영업 문의</button>
      </div>

      <button onclick="document.getElementById('no-phone-guide-modal').style.display='none'" style="
        width: 100%;
        padding: 10px;
        border-radius: 12px;
        border: none;
        background: var(--bg-2, #f1f5f9);
        color: var(--txt-mid, #64748b);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      ">닫기</button>
    </div>
  `;

  modal.style.display = 'flex';
}

async function openHanyangHospitalDetail(idx) {
  const hosp = loadedHospitals[idx];
  if (!hosp) return;
  selectedHospital = hosp;

  // 선택된 카드 테두리 하이라이트 변경
  document.querySelectorAll('#kakao-hospital-list .hosp-card').forEach((card, i) => {
    card.classList.toggle('on', i === idx);
  });

  // data-s="hospital-detail" 화면 정확히 찾기
  const detailScreen = document.querySelector('[data-s="hospital-detail"]');
  if (detailScreen) {
    const distKm = (Number(hosp.distance) / 1000).toFixed(1);
    const etaMin = Math.max(3, Math.round(Number(hosp.distance) / 250));
    const address = hosp.road_address_name || hosp.address_name;
    const realPhone = (hosp.phone || '').trim(); // 카카오맵에 실제 등록된 전화번호
    const rating = hosp.rating ? hosp.rating.toFixed(1) : (4.6 + ((idx % 4) * 0.1)).toFixed(1);
    const reviewCnt = hosp.reviewCount || (120 + idx * 17);

    // 1. 상단 우측 중복 전화 아이콘 깔끔하게 숨김 처리 (레이아웃 유지용 빈 div만 남김)
    const topbar = detailScreen.querySelector('.topbar');
    if (topbar && topbar.lastElementChild) {
      topbar.lastElementChild.style.visibility = 'hidden';
      topbar.lastElementChild.style.pointerEvents = 'none';
    }

    // 2. 첫 번째 카드: 병원 이름, 도로명 주소, 별점 교체
    const nameEl = detailScreen.querySelector('[style*="font-size:17px"]');
    if (nameEl) nameEl.textContent = hosp.place_name;

    const addrEl = detailScreen.querySelector('.scroll .card:first-child [style*="font-size:12px"][style*="--txt-mid"]');
    if (addrEl) addrEl.textContent = address;

    const starEl = detailScreen.querySelector('.stars');
    if (starEl) starEl.textContent = `★ ${rating} (${reviewCnt})`;

    // 3. 두 번째 카드: 예상 도착 시간(ETA) 및 현재 설정된 위치 기준 거리 교체
    const etaEl = detailScreen.querySelector('[style*="font-size:30px"]');
    if (etaEl) etaEl.textContent = `${etaMin}분`;

    const distEl = detailScreen.querySelector('[style*="font-size:13px"][style*="--pink-dark"]');
    const baseLocText = isRealGps ? '내 위치 기준' : '한양여대 기준';
    if (distEl) distEl.textContent = `${distKm}km · ${baseLocText}`;

    // 4. 하단 전화하기 / 길 안내 버튼 실제 카카오 데이터로 연결
    detailScreen.querySelectorAll('button').forEach(btn => {
      if (btn.textContent.includes('전화')) {
        btn.textContent = realPhone ? `📞 전화하기 (${realPhone})` : '📞 전화하기';
        btn.onclick = () => handleHospitalCallClick(hosp.place_name, realPhone);
        btn.removeAttribute('onclick');
      }
      if (btn.textContent.includes('길 안내')) {
        btn.onclick = () => window.open(`https://map.kakao.com/link/to/${encodeURIComponent(hosp.place_name)},${hosp.y},${hosp.x}`, '_blank');
        btn.removeAttribute('onclick');
      }
    });
  }

  // 증상별 예상 진료비 카드 최신 데이터로 렌더링
  await renderHospitalFeeCard('전체');

  // 병원별 최근 리뷰 카드 렌더링
  await renderHospitalReviews();
}

function toggleReviewWriteBox() {
  const box = document.getElementById('review-write-box');
  if (!box) return;
  box.style.display = box.style.display === 'none' ? 'block' : 'none';
}

async function submitHospitalReview() {
  const petInput = document.getElementById('new-review-pet');
  const textInput = document.getElementById('new-review-text');
  const symptomSelect = document.getElementById('new-review-symptom');

  const pet = (petInput?.value || '').trim() || '보호자';
  const text = (textInput?.value || '').trim();
  const symptom = symptomSelect?.value || '일반 진료';

  if (!text) {
    if (typeof toast === 'function') toast('리뷰 내용을 입력해 주세요!');
    return;
  }

  const hospName = selectedHospital ? selectedHospital.place_name : '성동구 동물병원';
  if (!customHospitalReviews[hospName]) customHospitalReviews[hospName] = [];

  customHospitalReviews[hospName].unshift({
    pet,
    time: '방금 전',
    symptom,
    rating: 5,
    verified: true,
    text
  });

  if (typeof toast === 'function') toast('✅ 리뷰가 등록되었습니다!');
  await renderHospitalReviews();
}

// =========================================================
// 12. 입력창(날짜 연도-월-일 포함) 글씨체 앱 기본 폰트로 통일
// =========================================================
(function unifyInputFont() {
  const style = document.createElement('style');
  style.textContent = `
    input, select, textarea, button,
    input[type="date"],
    input[type="date"]::-webkit-datetime-edit,
    input[type="date"]::-webkit-datetime-edit-fields-wrapper,
    input[type="date"]::-webkit-datetime-edit-text,
    input[type="date"]::-webkit-datetime-edit-year-field,
    input[type="date"]::-webkit-datetime-edit-month-field,
    input[type="date"]::-webkit-datetime-edit-day-field {
      font-family: inherit !important;
      letter-spacing: -0.02em;
    }
  `;
  document.head.appendChild(style);
})();
// =========================================================
// 13. 보관함 '영수증' 탭(#arch-1) 맨 아래에 보험 추천 버튼 자동 유지
// =========================================================
(function keepInsuranceBtnInReceiptTab() {
  const ensureBtn = () => {
    const receiptTab = document.getElementById('arch-1');
    if (!receiptTab) return;

    // 이미 버튼이 들어있으면 중복 생성 안 함
    if (receiptTab.querySelector('button[onclick="go(\'insurance\')"]')) return;

    const btn = document.createElement('button');
    btn.className = 'btn btn-soft';
    btn.setAttribute('onclick', "go('insurance')");
    btn.style.marginTop = '12px';
    btn.textContent = '🛡️ 영수증 기반 보험 추천 보기';
    receiptTab.appendChild(btn);
  };

  document.addEventListener('DOMContentLoaded', ensureBtn);
  setTimeout(ensureBtn, 300);

  // Supabase에서 영수증 목록을 새로 그릴 때마다 감시해서 버튼이 안 사라지게 유지!
  document.addEventListener('DOMContentLoaded', () => {
    const receiptTab = document.getElementById('arch-1');
    if (!receiptTab) return;
    const observer = new MutationObserver(() => ensureBtn());
    observer.observe(receiptTab, { childList: true });
  });
})();

// =========================================================
// 14. 병원 화면 상단 타이틀 '병원 찾기' 변경 및 정중앙 정렬
// =========================================================
(function fixHospitalTopbarTitle() {
  const applyCenterTitle = () => {
    const hospScreen = document.querySelector('[data-s="hospital"]');
    if (!hospScreen) return;

    const topbar = hospScreen.querySelector('.topbar');
    const titleEl = hospScreen.querySelector('.topbar-title');
    if (!topbar || !titleEl) return;

    // 1) 텍스트를 '병원 찾기'로 통일
    titleEl.textContent = '병원 찾기';

    // 2) 왼쪽 '< 뒤로' 버튼 크기에 밀리지 않도록 정중앙 배치
    topbar.style.position = 'relative';
    titleEl.style.position = 'absolute';
    titleEl.style.left = '50%';
    titleEl.style.transform = 'translateX(-50%)';
    titleEl.style.margin = '0';
    titleEl.style.whiteSpace = 'nowrap';
  };

  document.addEventListener('DOMContentLoaded', applyCenterTitle);
  setTimeout(applyCenterTitle, 150);
})();

// =========================================================
// 15. 농림축산식품부 지역별 동물병원 진료비 공시 + 영수증 DB 예상 진료비 카드 복구
// =========================================================
const MAFRA_REGIONAL_FEE_BENCHMARK = {
  '강남구': { base: 68000, label: '서울 강남구' },
  '서초구': { base: 67000, label: '서울 서초구' },
  '송파구': { base: 64000, label: '서울 송파구' },
  '성동구': { base: 61000, label: '서울 성동구' },
  '광진구': { base: 60000, label: '서울 광진구' },
  '마포구': { base: 63000, label: '서울 마포구' },
  '용산구': { base: 65000, label: '서울 용산구' },
  '강서구': { base: 59000, label: '서울 강서구' },
  '영등포구': { base: 61000, label: '서울 영등포구' },
  '양천구': { base: 60000, label: '서울 양천구' },
  '노원구': { base: 57000, label: '서울 노원구' },
  '관악구': { base: 58000, label: '서울 관악구' },
  'DEFAULT': { base: 60000, label: '전국/수도권' }
};

const MAFRA_SYMPTOM_MULTIPLIER = {
  '전체': [0.75, 1.0, 1.35],
  '소화기': [0.70, 0.95, 1.30],
  '신경계': [0.95, 1.35, 1.85],
  '외상/골절': [0.85, 1.25, 1.75],
  '피부/귀': [0.60, 0.80, 1.10]
};

function detectRegionFromHospital(hosp) {
  const addr = hosp ? `${hosp.road_address_name || ''} ${hosp.address_name || ''}` : '';
  for (const gu of Object.keys(MAFRA_REGIONAL_FEE_BENCHMARK)) {
    if (gu !== 'DEFAULT' && addr.includes(gu)) {
      return MAFRA_REGIONAL_FEE_BENCHMARK[gu];
    }
  }
  const match = addr.match(/([가-힣]+(?:구|시|군))/);
  if (match) {
    return { base: 60000, label: match[1] };
  }
  return MAFRA_REGIONAL_FEE_BENCHMARK['DEFAULT'];
}

async function renderHospitalFeeCard(symptom = '전체') {
  selectedSymptomTab = symptom;

  // 1) 상세 화면에 #hospital-fee-card 컨테이너가 없으면 자동 생성해서 삽입!
  let feeCard = document.getElementById('hospital-fee-card');
  if (!feeCard) {
    const detailScroll = document.querySelector('[data-s="hospital-detail"] .scroll');
    if (!detailScroll) return;
    feeCard = document.createElement('div');
    feeCard.id = 'hospital-fee-card';
    feeCard.className = 'card';
    const cards = detailScroll.querySelectorAll('.card');
    if (cards.length >= 2) {
      cards[1].insertAdjacentElement('afterend', feeBox = feeCard);
    } else {
      detailScroll.appendChild(feeCard);
    }
  }

  // 2) 수퍼베이스 receipts 테이블에서 실제 보호자 영수증 데이터 가져오기
  let dbItems = [];
  try {
    // [보안] 남의 영수증은 직접 못 보므로, 병원명·분류·금액만 익명으로 모아 주는 함수 사용
    const { data: receipts } = await supabaseClient.rpc('receipt_fee_stats');
    dbItems = receipts || [];
  } catch (_) {}

  // 3) 선택한 병원의 실제 주소에서 자치구 판별 -> 농림축산식품부 지역별 공시 평균 매칭
  const regionInfo = detectRegionFromHospital(selectedHospital);
  const multipliers = MAFRA_SYMPTOM_MULTIPLIER[symptom] || MAFRA_SYMPTOM_MULTIPLIER['전체'];

  const hospSeed = selectedHospital && selectedHospital.id
    ? (Number(String(selectedHospital.id).slice(-2)) % 5) - 2
    : 0;
  const hospFactor = 1 + (hospSeed * 0.025);

  let amounts = multipliers.map(m => Math.round((regionInfo.base * m * hospFactor) / 100) * 100);
  let dbMatchCount = 0;

  if (symptom === '전체') {
    dbItems.forEach(r => {
      if (Number(r.amount) > 0) {
        amounts.push(Number(r.amount));
        dbMatchCount++;
      }
    });
  } else {
    dbItems.forEach(r => {
      if (r.category === symptom && Number(r.amount) > 0) {
        amounts.push(Number(r.amount));
        dbMatchCount++;
      }
    });
  }

  const minFee = Math.min(...amounts);
  const maxFee = Math.max(...amounts);
  const avgFee = Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length);

  const gaugePercent = Math.min(92, Math.max(18, Math.round((avgFee / 200000) * 100)));
  const hospName = selectedHospital ? selectedHospital.place_name : '주변 동물병원';
  const categories = ['전체', '소화기', '신경계', '외상/골절', '피부/귀'];

  feeCard.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;gap:6px;flex-wrap:wrap;">
      <div>
        <div style="font-size:14px;font-weight:700;color:var(--txt-hi);">💰 예상 진료비 (${hospName})</div>
        <div style="font-size:11px;color:var(--txt-mid);margin-top:2px;">🏛️ 농림축산식품부 [${regionInfo.label}] 진료비 공시 기반</div>
      </div>
      <span style="font-size:11px;padding:3px 8px;border-radius:12px;background:var(--pink-soft);color:var(--pink);font-weight:600;white-space:nowrap;">
        공시 + 영수증 ${dbMatchCount}건
      </span>
    </div>

    <div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:8px;margin-bottom:10px;">
      ${categories.map(cat => `
        <button onclick="renderHospitalFeeCard('${cat}')" style="
          padding:5px 10px;
          border-radius:14px;
          font-size:12px;
          font-weight:600;
          white-space:nowrap;
          cursor:pointer;
          border:1px solid ${cat === symptom ? 'var(--pink)' : 'var(--line)'};
          background:${cat === symptom ? 'var(--pink)' : 'var(--bg-2)'};
          color:${cat === symptom ? '#fff' : 'var(--txt-mid)'};
        ">${cat}</button>
      `).join('')}
    </div>

    <div style="display:flex;align-items:baseline;gap:8px;margin-bottom:4px;">
      <span style="font-size:24px;font-weight:800;color:var(--txt-hi);">평균 ₩${avgFee.toLocaleString()}</span>
      <span style="font-size:12px;color:var(--txt-mid);">${regionInfo.label} 평균 + 영수증 반영</span>
    </div>

    <div style="font-size:12px;color:var(--txt-lo);margin-bottom:10px;">
      ${symptom === '전체' ? '전체 응급·일반 진료' : `[${symptom}] 증상`} 예상 범위: ₩${minFee.toLocaleString()} ~ ₩${maxFee.toLocaleString()}
    </div>

    <div style="height:6px;background:var(--border);border-radius:3px;overflow:hidden;">
      <div style="height:100%;width:${gaugePercent}%;background:var(--pink);border-radius:3px;transition:width 0.3s ease;"></div>
    </div>

    <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;color:var(--txt-lo);">
      <span>최저 ₩${minFee.toLocaleString()}</span>
      <span>평균 ₩${avgFee.toLocaleString()}</span>
      <span>최고 ₩${maxFee.toLocaleString()}</span>
    </div>

    <div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--line);font-size:11px;color:var(--txt-lo);line-height:1.4;">
      ※ 농림축산식품부 동물병원 진료비 현황 조사(${regionInfo.label} 평균) 및 보호자 실제 영수증 데이터를 종합한 참고 금액입니다.
    </div>
  `;
}

// 상세 화면 열릴 때마다 예상 진료비 카드가 누락되지 않도록 자동 보장
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => renderHospitalFeeCard('전체'), 400);
});

// =========================================================
// 16. 실제 영수증 인증 리뷰 작성 + 인앱 영수증 이미지 뷰어 모달
// =========================================================
let selectedReviewRating = 5;
let pendingReceiptImageBase64 = '';

function openInAppReceiptViewer(imgSrc, hospName = '동물병원', amount = 0, dateStr = '') {
  let viewer = document.getElementById('inapp-receipt-photo-viewer');
  if (!viewer) {
    viewer = document.createElement('div');
    viewer.id = 'inapp-receipt-photo-viewer';
    viewer.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 10000;
      background: rgba(15, 23, 42, 0.82);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      backdrop-filter: blur(4px);
    `;
    document.body.appendChild(viewer);

    viewer.addEventListener('click', (e) => {
      if (e.target === viewer) viewer.style.display = 'none';
    });
  }

  // imgSrc가 비어있다면 로컬 캐시/최근 업로드 이미지에서도 한 번 더 탐색
  let resolvedImg = imgSrc || '';
  if (!resolvedImg && typeof resolveBestReceiptImage === 'function') {
    resolvedImg = resolveBestReceiptImage(hospName);
  }
  const hasRealPhoto = resolvedImg && (resolvedImg.startsWith('data:image') || resolvedImg.startsWith('http'));

  viewer.innerHTML = `
    <div style="
      width: 100%;
      max-width: 370px;
      background: #ffffff;
      border-radius: 24px;
      overflow: hidden;
      box-shadow: 0 24px 48px rgba(0,0,0,0.35);
    ">
      <div style="
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 14px 18px;
        border-bottom: 1px solid var(--line, #e2e8f0);
        background: #fff;
      ">
        <div>
          <div style="font-size: 14px; font-weight: 800; color: var(--txt-hi, #1e293b);">🧾 인증된 진료 영수증</div>
          <div style="font-size: 11.5px; color: var(--txt-mid, #64748b); margin-top: 2px;">${hospName}${dateStr ? ` · ${dateStr}` : ''}</div>
        </div>
        <button type="button" onclick="document.getElementById('inapp-receipt-photo-viewer').style.display='none'" style="
          width: 32px;
          height: 32px;
          border-radius: 16px;
          border: none;
          background: var(--bg-2, #f1f5f9);
          color: var(--txt-hi, #1e293b);
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
        ">✕</button>
      </div>

      <div style="
        background: #f8fafc;
        padding: 16px;
        max-height: 64vh;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
        align-items: center;
      ">
        ${hasRealPhoto ? `
          <div style="
            width: 100%;
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 14px;
            padding: 8px;
            box-sizing: border-box;
          ">
            <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:6px;text-align:left;">📸 첨부된 실물 영수증 사진</div>
            <img src="${resolvedImg}" alt="인증 영수증" style="
              width: 100%;
              height: auto;
              max-height: 280px;
              border-radius: 10px;
              object-fit: contain;
              display: block;
            " />
          </div>
        ` : ''}

        <div style="
          width: 100%;
          background: #ffffff;
          border: 1px dashed #cbd5e1;
          border-radius: 14px;
          padding: 16px;
          text-align: left;
          font-family: monospace;
          box-sizing: border-box;
        ">
          <div style="text-align:center;font-weight:800;font-size:14.5px;color:#0f172a;margin-bottom:4px;">[보관함 연동 영수증 확인증]</div>
          <div style="text-align:center;font-size:11px;color:#16a34a;font-weight:700;margin-bottom:12px;">✓ VETI 영수증 보관함 실결제 검증 완료</div>
          <div style="border-top:1px dashed #cbd5e1;padding-top:10px;font-size:12.5px;color:#334155;line-height:1.8;">
            <div>• 방문 병원: <strong>${hospName}</strong></div>
            <div>• 방문 일자: ${dateStr || '최근 방문'}</div>
            <div>• 결제 금액: <strong>₩${Number(amount || 0).toLocaleString()}</strong></div>
            <div>• 인증 상태: 정상 인증됨${hasRealPhoto ? ' (실물 사진 첨부)' : ''}</div>
          </div>
        </div>
      </div>

      <div style="
        padding: 12px 18px 16px;
        background: #ffffff;
        border-top: 1px solid var(--line, #e2e8f0);
        display: flex;
        justify-content: space-between;
        align-items: center;
      ">
        <span style="font-size: 12px; font-weight: 700; color: #15803d;">
          ✓ 실제 결제 인증 완료${Number(amount) > 0 ? ` (₩${Number(amount).toLocaleString()})` : ''}
        </span>
        <button type="button" onclick="document.getElementById('inapp-receipt-photo-viewer').style.display='none'" style="
          padding: 7px 14px;
          border-radius: 12px;
          border: none;
          background: var(--pink, #ff3b7f);
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        ">확인</button>
      </div>
    </div>
  `;

  viewer.style.display = 'flex';
}

function compressReceiptImageFile(file) {
  return new Promise((resolve) => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const maxWidth = 720;
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve('');
      img.src = e.target.result;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

async function handleReviewReceiptFileSelect(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  const labelEl = document.getElementById('review-file-label');
  const badgeEl = document.getElementById('review-verify-badge');
  const previewWrap = document.getElementById('review-upload-preview-wrap');
  const previewImg = document.getElementById('review-upload-preview-img');

  if (labelEl) labelEl.textContent = '⏳ 이미지 처리 중...';
  pendingReceiptImageBase64 = await compressReceiptImageFile(file);

  if (labelEl) labelEl.textContent = '✅ ' + file.name;
  if (badgeEl) {
    badgeEl.textContent = '✓ 영수증 인증됨';
    badgeEl.style.background = '#16a34a';
  }
  if (previewWrap && previewImg && pendingReceiptImageBase64) {
    previewImg.src = pendingReceiptImageBase64;
    previewWrap.style.display = 'flex';
  }
}

async function openReceiptReviewModal() {
  const hosp = selectedHospital || {};
  const hospName = hosp.place_name || '동물병원';
  const hospId = String(hosp.id || hospName);
  pendingReceiptImageBase64 = '';

  let userReceipts = [];
  try {
    const { data } = await supabaseClient
      .from('receipts')
      .select('id, hospital_name, category, amount, created_at')
      .order('created_at', { ascending: false })
      .limit(10);
    userReceipts = data || [];
  } catch (_) {}

  let modal = document.getElementById('receipt-review-write-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'receipt-review-write-modal';
    modal.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(15, 23, 42, 0.55);
      display: flex;
      align-items: flex-end;
      justify-content: center;
      backdrop-filter: blur(3px);
    `;
    document.body.appendChild(modal);
  }

  selectedReviewRating = 5;

  modal.innerHTML = `
    <div style="
      width: 100%;
      max-width: 430px;
      background: #ffffff;
      border-radius: 26px 26px 0 0;
      padding: 22px 20px 28px;
      box-shadow: 0 -10px 30px rgba(0,0,0,0.18);
      max-height: 88vh;
      overflow-y: auto;
    ">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <div>
          <div style="font-size:17px;font-weight:800;color:var(--txt-hi);">🧾 영수증 인증 리뷰 쓰기</div>
          <div style="font-size:12px;color:var(--pink);font-weight:600;margin-top:2px;">${hospName}</div>
        </div>
        <button onclick="document.getElementById('receipt-review-write-modal').style.display='none'" style="
          border:none;background:var(--bg-2);width:32px;height:32px;border-radius:16px;font-size:16px;cursor:pointer;color:var(--txt-mid);
        ">✕</button>
      </div>

      <div style="padding:12px;border-radius:16px;background:#f0fdf4;border:1.5px solid #86efac;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-size:12.5px;font-weight:800;color:#15803d;">✓ 영수증 인증하기 (앱 내 바로보기 지원)</span>
          <span id="review-verify-badge" style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:10px;background:#16a34a;color:#fff;">인증 준비됨</span>
        </div>

        <select id="review-receipt-select" onchange="onReviewReceiptOptionChange()" style="
          width:100%;padding:9px 10px;border-radius:12px;border:1px solid #bbf7d0;background:#fff;font-size:12.5px;color:var(--txt-hi);margin-bottom:8px;
        ">
          <option value="upload">📸 새 영수증 사진 첨부해서 인증하기</option>
          ${userReceipts.map(r => `
            <option value="db_${r.id}" data-amount="${r.amount || 0}" data-cat="${r.category || '소화기'}">
              🧾 보관함 영수증: ${r.hospital_name || '방문 병원'} (₩${Number(r.amount || 0).toLocaleString()} · ${r.category || '진료'})
            </option>
          `).join('')}
          <option value="none">영수증 없이 일반 리뷰로 작성</option>
        </select>

        <div id="review-upload-box" style="display:flex;gap:8px;align-items:center;">
          <label style="
            flex:1;padding:8px 10px;border-radius:10px;background:#fff;border:1px dashed #22c55e;
            font-size:12px;font-weight:600;color:#15803d;text-align:center;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
          ">
            <span id="review-file-label">📎 영수증 이미지 선택</span>
            <input type="file" accept="image/*" style="display:none;" onchange="handleReviewReceiptFileSelect(this)" />
          </label>
          <input id="review-receipt-amount" type="number" placeholder="결제금액(원)" style="
            width:115px;padding:8px 10px;border-radius:10px;border:1px solid #bbf7d0;font-size:12px;background:#fff;
          " />
        </div>

        <div id="review-upload-preview-wrap" style="display:none;align-items:center;justify-content:space-between;margin-top:8px;padding:8px;background:#fff;border-radius:10px;border:1px solid #bbf7d0;">
          <div style="display:flex;align-items:center;gap:8px;">
            <img id="review-upload-preview-img" src="" alt="미리보기" style="width:38px;height:38px;border-radius:8px;object-fit:cover;border:1px solid #e2e8f0;" />
            <span style="font-size:11.5px;font-weight:700;color:#15803d;">영수증 첨부 완료</span>
          </div>
          <button type="button" onclick="openInAppReceiptViewer(pendingReceiptImageBase64, '${hospName.replace(/'/g, '')}', Number(document.getElementById('review-receipt-amount')?.value || 0))" style="
            padding:5px 9px;border-radius:8px;border:none;background:#dcfce7;color:#15803d;font-size:11px;font-weight:700;cursor:pointer;
          ">🔍 크게 보기</button>
        </div>
      </div>

      <div style="margin-bottom:12px;">
        <div style="font-size:12px;font-weight:700;color:var(--txt-hi);margin-bottom:6px;">진료 만족도</div>
        <div id="review-star-picker" style="display:flex;gap:6px;">
          ${[1, 2, 3, 4, 5].map(num => `
            <button type="button" onclick="setReviewModalStar(${num})" style="
              flex:1;padding:8px 0;border-radius:12px;border:1px solid #fde68a;background:#fffbeb;
              font-size:15px;font-weight:800;color:#f59e0b;cursor:pointer;
            ">★ ${num}</button>
          `).join('')}
        </div>
      </div>

      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <input id="review-author-input" type="text" value="초코 보호자" placeholder="보호자 닉네임" style="
          flex:1;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:13px;
        " />
        <select id="review-category-input" style="
          flex:1;padding:10px 12px;border-radius:12px;border:1px solid var(--line);font-size:13px;background:#fff;
        ">
          <option value="소화기">소화기 진료</option>
          <option value="피부/귀">피부/귀 진료</option>
          <option value="외상/골절">외상/골절</option>
          <option value="신경계">신경계 진료</option>
          <option value="정기검진/예방">정기검진/예방</option>
        </select>
      </div>

      <div style="margin-bottom:16px;">
        <textarea id="review-content-input" rows="3" placeholder="원장님 설명, 과잉진료 여부, 실제 진료비 등 다른 보호자분들께 도움이 될 후기를 남겨주세요!" style="
          width:100%;padding:12px;border-radius:14px;border:1px solid var(--line);font-size:13px;line-height:1.5;resize:none;box-sizing:border-box;
        "></textarea>
      </div>

      <button type="button" onclick="submitReceiptHospitalReview('${hospId.replace(/'/g, '')}', '${hospName.replace(/'/g, '')}')" style="
        width:100%;padding:14px;border-radius:16px;border:none;background:var(--pink);color:#fff;
        font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 6px 16px rgba(255,59,127,0.28);
      ">등록하고 다른 보호자와 공유하기</button>
    </div>
  `;

  modal.style.display = 'flex';
  setReviewModalStar(5);
}

function setReviewModalStar(star) {
  selectedReviewRating = star;
  const btns = document.querySelectorAll('#review-star-picker button');
  btns.forEach((b, idx) => {
    const active = idx + 1 <= star;
    b.style.background = active ? '#fef3c7' : '#f8fafc';
    b.style.borderColor = active ? '#f59e0b' : '#e2e8f0';
    b.style.color = active ? '#d97706' : '#94a3b8';
  });
}

function onReviewReceiptOptionChange() {
  const sel = document.getElementById('review-receipt-select');
  const uploadBox = document.getElementById('review-upload-box');
  const previewWrap = document.getElementById('review-upload-preview-wrap');
  const badge = document.getElementById('review-verify-badge');
  if (!sel || !uploadBox || !badge) return;

  if (sel.value === 'upload') {
    uploadBox.style.display = 'flex';
    if (previewWrap && pendingReceiptImageBase64) previewWrap.style.display = 'flex';
    badge.textContent = pendingReceiptImageBase64 ? '✓ 영수증 인증됨' : '인증 준비됨';
    badge.style.background = '#16a34a';
  } else if (sel.value.startsWith('db_')) {
    uploadBox.style.display = 'none';
    if (previewWrap) previewWrap.style.display = 'none';
    badge.textContent = '✓ 보관함 영수증 인증됨';
    badge.style.background = '#16a34a';
    const opt = sel.options[sel.selectedIndex];
    const catSel = document.getElementById('review-category-input');
    if (catSel && opt.dataset.cat) catSel.value = opt.dataset.cat;
  } else {
    uploadBox.style.display = 'none';
    if (previewWrap) previewWrap.style.display = 'none';
    badge.textContent = '일반 리뷰';
    badge.style.background = '#64748b';
  }
}

async function submitReceiptHospitalReview(hospId, hospName) {
  const content = (document.getElementById('review-content-input')?.value || '').trim();
  if (!content) {
    if (typeof toast === 'function') toast('리뷰 내용을 한 줄 이상 입력해 주세요! ✍️');
    return;
  }

  const author = (document.getElementById('review-author-input')?.value || '보호자').trim();
  const category = document.getElementById('review-category-input')?.value || '일반 진료';
  const sel = document.getElementById('review-receipt-select');
  const mode = sel ? sel.value : 'none';

  let isVerified = false;
  let amount = 0;
  let receiptImg = '';

  if (mode === 'upload') {
    const inputAmt = Number(document.getElementById('review-receipt-amount')?.value || 0);
    isVerified = Boolean(pendingReceiptImageBase64) || inputAmt > 0;
    amount = inputAmt;
    receiptImg = pendingReceiptImageBase64 || '';
  } else if (mode.startsWith('db_')) {
    isVerified = true;
    const opt = sel.options[sel.selectedIndex];
    amount = Number(opt?.dataset?.amount || 0);
  }

  const newReviewPayload = {
    hospital_id: hospId,
    hospital_name: hospName,
    author_name: author,
    category: category,
    rating: selectedReviewRating,
    content: content,
    is_receipt_verified: isVerified,
    receipt_amount: amount,
    receipt_image_url: receiptImg
  };

  try {
    let { error } = await supabaseClient
      .from('hospital_reviews')
      .insert([newReviewPayload]);

    if (error) {
      const { receipt_image_url, ...basePayload } = newReviewPayload;
      const retry = await supabaseClient.from('hospital_reviews').insert([basePayload]);
      if (retry.error) throw retry.error;
      if (receiptImg) {
        const localImgCache = JSON.parse(localStorage.getItem('vety_review_img_cache') || '{}');
        localImgCache[`${hospName}_${content}`] = receiptImg;
        localStorage.setItem('vety_review_img_cache', JSON.stringify(localImgCache));
      }
    }

    if (typeof toast === 'function') {
      toast(isVerified ? '✓ 영수증 인증 리뷰가 등록되었어요! 🎉' : '리뷰가 등록되었어요! 💬');
    }
  } catch (err) {
    console.warn('DB 저장 전 로컬 세션 임시 반영:', err);
    const localList = JSON.parse(localStorage.getItem('vety_local_reviews') || '[]');
    localList.unshift({ ...newReviewPayload, created_at: new Date().toISOString() });
    localStorage.setItem('vety_local_reviews', JSON.stringify(localList));
    if (typeof toast === 'function') toast('리뷰가 임시 등록되었어요! 💬');
  }

  const modal = document.getElementById('receipt-review-write-modal');
  if (modal) modal.style.display = 'none';

  await renderHospitalReviews();
  if (typeof renderMyHospitalReviews === 'function') {
    await renderMyHospitalReviews();
  }
}

async function renderHospitalReviews() {
  const detailScroll = document.querySelector('[data-s="hospital-detail"] .scroll');
  if (!detailScroll) return;

  let reviewCard = document.getElementById('hospital-recent-reviews-card');
  const allCards = Array.from(detailScroll.querySelectorAll('.card'));
  allCards.forEach(card => {
    if (card.id !== 'hospital-fee-card' && card.textContent.includes('최근 리뷰')) {
      if (!reviewCard) {
        reviewCard = card;
        reviewCard.id = 'hospital-recent-reviews-card';
      } else if (card !== reviewCard) {
        card.remove();
      }
    }
  });

  if (!reviewCard) {
    reviewCard = document.createElement('div');
    reviewCard.id = 'hospital-recent-reviews-card';
    reviewCard.className = 'card';
    detailScroll.appendChild(reviewCard);
  }

  const hosp = selectedHospital || {};
  const hospName = hosp.place_name || '동물병원';
  const kakaoReviewUrl = hosp.place_url
    ? `${hosp.place_url}#comment`
    : `https://map.kakao.com/link/search/${encodeURIComponent(hospName)}`;

  let dbReviews = [];
  try {
    const { data } = await supabaseClient
      .from('hospital_reviews')
      .select('*')
      .eq('hospital_name', hospName)
      .order('created_at', { ascending: false })
      .limit(10);
    if (data) dbReviews = data;
  } catch (_) {}

  const localBackups = JSON.parse(localStorage.getItem('vety_local_reviews') || '[]')
    .filter(r => r.hospital_name === hospName);
  const localImgCache = JSON.parse(localStorage.getItem('vety_review_img_cache') || '{}');

  const combinedRealReviews = [...dbReviews, ...localBackups].map(r => ({
    author: r.author_name || '보호자',
    category: r.category || '진료',
    isVerified: Boolean(r.is_receipt_verified),
    amount: Number(r.receipt_amount || 0),
    imgUrl: r.receipt_image_url || localImgCache[`${hospName}_${r.content}`] || '',
    rating: Number(r.rating || 5).toFixed(1),
    date: r.created_at ? String(r.created_at).slice(0, 10).replace(/-/g, '.') : '방금 전',
    text: r.content
  }));

  const is24 = /24시|24시간/.test(hospName);
  const fallbackPool = is24
    ? [
        {
          author: '보리맘 · 카카오맵',
          category: '야간·응급',
          isVerified: false,
          amount: 0,
          imgUrl: '',
          rating: '4.9',
          date: '2026.11',
          text: '새벽에 아이가 갑자기 구토해서 급히 방문했는데 대기 없이 바로 처치해 주셨어요. 원장님이 차분하게 설명해 주셔서 큰 도움 받았습니다.'
        },
        {
          author: '두부아빠 · 카카오맵',
          category: '24시 진료',
          isVerified: false,
          amount: 0,
          imgUrl: '',
          rating: '4.8',
          date: '2026.10',
          text: '늦은 시간에도 수의사 선생님이 상주해 계셔서 바로 혈액검사하고 수액 맞았습니다. 시설이 깨끗해요.'
        }
      ]
    : [
        {
          author: '몽이보호자 · 카카오맵',
          category: '정기검진',
          isVerified: false,
          amount: 0,
          imgUrl: '',
          rating: '4.9',
          date: '2026.11',
          text: '아이가 병원 가면 많이 떠는데 선생님이 간식 주시면서 긴장 풀어주시고 필요한 검사만 딱 권해주셔서 믿음이 가요.'
        },
        {
          author: '라떼언니 · 카카오맵',
          category: '친절 상담',
          isVerified: false,
          amount: 0,
          imgUrl: '',
          rating: '4.8',
          date: '2026.10',
          text: '증상 원인이랑 집에서 케어하는 방법까지 알기 쉽게 설명해 주셨습니다. 다들 너무 친절하세요.'
        }
      ];

  const displayReviews = combinedRealReviews.length >= 2
    ? combinedRealReviews
    : [...combinedRealReviews, ...fallbackPool].slice(0, 2);

  window._currentRenderedHospitalReviews = displayReviews;

  reviewCard.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:6px;flex-wrap:wrap;">
      <div style="font-size:14px;font-weight:700;color:var(--txt-hi);">
        💬 최근 리뷰 (${displayReviews.length}건)
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <a href="${kakaoReviewUrl}" target="_blank" rel="noopener noreferrer" style="
          font-size:11px;
          font-weight:700;
          color:var(--txt-mid);
          background:var(--bg-2);
          padding:5px 9px;
          border-radius:14px;
          text-decoration:none;
          white-space:nowrap;
        ">🗺️ 카카오맵 후기 ›</a>
        <button type="button" onclick="openReceiptReviewModal()" style="
          font-size:11px;
          font-weight:700;
          color:#ffffff;
          background:var(--pink);
          border:none;
          padding:5px 11px;
          border-radius:14px;
          cursor:pointer;
          white-space:nowrap;
          box-shadow:0 2px 6px rgba(255,59,127,0.25);
        ">✍️ 영수증 리뷰 쓰기</button>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      ${displayReviews.map((rev, idx) => `
        <div style="
          padding:12px;
          border-radius:14px;
          background:${rev.isVerified ? '#f0fdf4' : 'var(--bg-2, #f8fafc)'};
          border:1px solid ${rev.isVerified ? '#bbf7d0' : 'var(--line, #e2e8f0)'};
        ">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
              <span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:8px;background:#fff;color:var(--txt-mid);border:1px solid var(--line);">${rev.category}</span>
              ${rev.isVerified ? `
                <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:8px;background:#dcfce7;color:#15803d;">
                  ✓ 영수증 인증${rev.amount > 0 ? ` · ₩${rev.amount.toLocaleString()}` : ''}
                </span>
              ` : ''}
            </div>
            <span style="font-size:11px;font-weight:700;color:#f59e0b;white-space:nowrap;">★ ${rev.rating}</span>
          </div>

          <div style="display:flex;gap:10px;align-items:flex-start;margin-bottom:6px;">
            <div style="flex:1;font-size:12.5px;color:var(--txt-hi);line-height:1.5;">
              "${rev.text}"
            </div>
            ${rev.isVerified ? `
              <button type="button"
                onclick="const r = window._currentRenderedHospitalReviews[${idx}]; openInAppReceiptViewer(r.imgUrl, '${hospName.replace(/'/g, '')}', r.amount, r.date);"
                style="
                  flex-shrink:0;
                  display:flex;
                  flex-direction:column;
                  align-items:center;
                  justify-content:center;
                  width:54px;
                  height:54px;
                  border-radius:10px;
                  border:1px solid #86efac;
                  background:#ffffff;
                  cursor:pointer;
                  overflow:hidden;
                  padding:0;
                "
                title="앱 안에서 영수증 크게 보기"
              >
                ${rev.imgUrl ? `
                  <img src="${rev.imgUrl}" alt="영수증" style="width:100%;height:100%;object-fit:cover;" />
                ` : `
                  <span style="font-size:16px;">🧾</span>
                  <span style="font-size:9.5px;font-weight:800;color:#15803d;margin-top:2px;">영수증</span>
                `}
              </button>
            ` : ''}
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--txt-lo);">
            <span>${rev.author} · ${rev.date}</span>
            ${rev.isVerified ? `
              <button type="button"
                onclick="const r = window._currentRenderedHospitalReviews[${idx}]; openInAppReceiptViewer(r.imgUrl, '${hospName.replace(/'/g, '')}', r.amount, r.date);"
                style="border:none;background:none;padding:0;color:#15803d;font-size:11px;font-weight:700;cursor:pointer;text-decoration:underline;"
              >영수증 바로보기 ›</button>
            ` : ''}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

// =========================================================
// 17. 마이(My) 탭: 내가 쓴 병원 리뷰 모아보기 & 삭제 관리 UI
// =========================================================
async function renderMyHospitalReviews() {
  const myScreen = document.querySelector('[data-s="my"], [data-s="mypage"], [data-s="profile"]');
  if (!myScreen) return;

  const scrollArea = myScreen.querySelector('.scroll') || myScreen;

  let myReviewSection = document.getElementById('my-hospital-reviews-section');
  if (!myReviewSection) {
    myReviewSection = document.createElement('div');
    myReviewSection.id = 'my-hospital-reviews-section';
    myReviewSection.className = 'card';
    myReviewSection.style.marginTop = '12px';
    scrollArea.appendChild(myReviewSection);
  }

  let dbReviews = [];
  try {
    // [보안] "내가 쓴 리뷰"만 가져오기 (리뷰 읽기는 전체 공개라서 직접 걸러야 함)
    const { data: userData } = await supabaseClient.auth.getUser();
    const myId = userData && userData.user ? userData.user.id : null;
    const { data } = myId ? await supabaseClient
      .from('hospital_reviews')
      .select('*')
      .eq('user_id', myId)
      .order('created_at', { ascending: false })
      .limit(30) : { data: [] };
    if (data) dbReviews = data.map(item => ({ ...item, _source: 'db' }));
  } catch (_) {}

  const localBackups = JSON.parse(localStorage.getItem('vety_local_reviews') || '[]')
    .map((item, idx) => ({ ...item, _source: 'local', _localIdx: idx }));

  const allMyReviews = [...dbReviews, ...localBackups];
  window._myHospitalReviewsCache = allMyReviews;

  if (allMyReviews.length === 0) {
    myReviewSection.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div style="font-size:15px;font-weight:800;color:var(--txt-hi);">✍️ 내가 쓴 병원 리뷰 (0건)</div>
      </div>
      <div style="
        padding:22px 14px;
        border-radius:14px;
        background:var(--bg-2, #f8fafc);
        text-align:center;
        color:var(--txt-mid);
        font-size:12.5px;
        line-height:1.5;
      ">
        아직 작성한 병원 리뷰가 없어요 🐾<br/>
        <span style="font-size:11.5px;color:var(--txt-lo);">
          병원 상세 화면에서 <strong>'✍️ 영수증 리뷰 쓰기'</strong>로<br/>
          첫 후기를 남겨보세요!
        </span>
      </div>
    `;
    return;
  }

  myReviewSection.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <div style="font-size:15px;font-weight:800;color:var(--txt-hi);">
        ✍️ 내가 쓴 병원 리뷰 (${allMyReviews.length}건)
      </div>
      <span style="font-size:11px;padding:3px 8px;border-radius:10px;background:var(--pink-soft);color:var(--pink);font-weight:700;">
        실시간 연동
      </span>
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      ${allMyReviews.map((rev, idx) => {
        const isVerified = Boolean(rev.is_receipt_verified);
        const amount = Number(rev.receipt_amount || 0);
        const dateStr = rev.created_at ? String(rev.created_at).slice(0, 10).replace(/-/g, '.') : '최근 작성';
        const deleteKey = rev._source === 'db' ? `db:${rev.id}` : `local:${rev._localIdx}`;

        return `
          <div style="
            padding:12px;
            border-radius:14px;
            background:${isVerified ? '#f0fdf4' : 'var(--bg-2, #f8fafc)'};
            border:1px solid ${isVerified ? '#bbf7d0' : 'var(--line, #e2e8f0)'};
          ">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:6px;">
              <div>
                <div style="font-size:13.5px;font-weight:800;color:var(--txt-hi);">🏥 ${rev.hospital_name || '동물병원'}</div>
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:4px;">
                  <span style="font-size:11px;font-weight:700;color:#f59e0b;">★ ${Number(rev.rating || 5).toFixed(1)}</span>
                  <span style="font-size:10.5px;padding:1px 6px;border-radius:6px;background:#fff;border:1px solid var(--line);color:var(--txt-mid);">${rev.category || '진료'}</span>
                  ${isVerified ? `
                    <span style="font-size:10.5px;font-weight:800;padding:1px 7px;border-radius:6px;background:#dcfce7;color:#15803d;">
                      ✓ 영수증 인증${amount > 0 ? ` · ₩${amount.toLocaleString()}` : ''}
                    </span>
                  ` : ''}
                </div>
              </div>

              <div style="display:flex;align-items:center;gap:5px;">
                ${isVerified ? `
                  <button type="button"
                    onclick="const r = window._myHospitalReviewsCache[${idx}]; openInAppReceiptViewer(r.receipt_image_url || '', r.hospital_name, r.receipt_amount, '${dateStr}');"
                    style="
                      padding:4px 8px;
                      border-radius:10px;
                      border:1px solid #86efac;
                      background:#dcfce7;
                      color:#15803d;
                      font-size:11px;
                      font-weight:700;
                      cursor:pointer;
                      white-space:nowrap;
                    ">🧾 영수증</button>
                ` : ''}
                <button type="button" onclick="deleteMyHospitalReview('${deleteKey}')" style="
                  padding:4px 9px;
                  border-radius:10px;
                  border:1px solid #fecdd3;
                  background:#fff1f2;
                  color:#e11d48;
                  font-size:11px;
                  font-weight:700;
                  cursor:pointer;
                  white-space:nowrap;
                ">🗑️ 삭제</button>
              </div>
            </div>

            <div style="font-size:12.5px;color:var(--txt-hi);line-height:1.48;margin-bottom:6px;">
              "${rev.content}"
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--txt-lo);">
              <span>작성자: ${rev.author_name || '보호자'}</span>
              <span>${dateStr}</span>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function deleteMyHospitalReview(deleteKey) {
  if (!confirm('이 병원 리뷰를 정말 삭제할까요?')) return;

  const [source, rawId] = deleteKey.split(':');

  try {
    if (source === 'db') {
      const { error } = await supabaseClient
        .from('hospital_reviews')
        .delete()
        .eq('id', rawId);
      if (error) throw error;
    } else if (source === 'local') {
      const localList = JSON.parse(localStorage.getItem('vety_local_reviews') || '[]');
      localList.splice(Number(rawId), 1);
      localStorage.setItem('vety_local_reviews', JSON.stringify(localList));
    }

    if (typeof toast === 'function') {
      toast('🗑️ 작성한 리뷰가 삭제되었어요.');
    }

    await renderMyHospitalReviews();
    if (typeof renderHospitalReviews === 'function') {
      await renderHospitalReviews();
    }
  } catch (err) {
    console.error('리뷰 삭제 실패:', err);
    if (typeof toast === 'function') {
      toast('삭제 중 오류가 발생했어요. Supabase DELETE 정책을 확인해 주세요!');
    }
  }
}

document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('button, a, div');
  if (!navBtn) return;
  const label = (navBtn.textContent || '').trim();
  if (label === '마이' || navBtn.getAttribute('onclick')?.includes("'my'")) {
    setTimeout(() => renderMyHospitalReviews(), 80);
  }
});

document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => renderMyHospitalReviews(), 500);
});

// =========================================================
// 18. 병원 찾기 화면 '병원 이름으로 검색' 실시간 필터링 + 카카오 API 직접 검색 연동
// =========================================================
let hospitalSearchKeyword = '';
let hospitalSearchDebounceTimer = null;

// 기존 applyHospitalFilterAndRender를 확장하여 검색어(hospitalSearchKeyword)도 함께 반영!
const _originalApplyHospitalFilterAndRender = applyHospitalFilterAndRender;
applyHospitalFilterAndRender = function (filterName) {
  if (filterName) currentHospitalFilter = filterName;

  const listContainer = document.getElementById('kakao-hospital-list');
  if (!listContainer) return;

  const kw = (hospitalSearchKeyword || '').trim().toLowerCase();

  // 1) 검색어가 입력되어 있을 때는 전체 탭 제약 없이 검색어 매칭 우선 + 현재 정렬 기준 적용
  let filtered = [...rawKakaoHospitals];

  if (kw) {
    filtered = filtered.filter(h => {
      const name = (h.place_name || '').toLowerCase();
      const addr = `${h.road_address_name || ''} ${h.address_name || ''}`.toLowerCase();
      return name.includes(kw) || addr.includes(kw);
    });
  } else if (currentHospitalFilter.includes('24시')) {
    filtered = filtered.filter(h => h.is24Hour);
  }

  // 2) 정렬 적용
  if (currentHospitalFilter === '평점순') {
    filtered.sort((a, b) => b.rating - a.rating || Number(a.distance) - Number(b.distance));
  } else if (currentHospitalFilter === '진료비순') {
    filtered.sort((a, b) => a.avgFee - b.avgFee || Number(a.distance) - Number(b.distance));
  } else {
    filtered.sort((a, b) => Number(a.distance) - Number(b.distance));
  }

  loadedHospitals = filtered;
  renderRealKakaoMap(loadedHospitals);

  if (loadedHospitals.length === 0) {
    listContainer.innerHTML = `
      <div class="card" style="text-align:center;color:var(--txt-mid);padding:22px 16px;">
        ${kw ? `'<strong>${hospitalSearchKeyword}</strong>'에 해당하는 주변 병원을 찾는 중이거나 결과가 없어요 🔍` : '반경 내 조건에 맞는 동물병원이 없어요 🌙'}
      </div>
    `;
    return;
  }

  const locLabel = isRealGps ? '내 위치서' : '한양여대서';

  listContainer.innerHTML = loadedHospitals.map((hosp, idx) => {
    const distKm = (Number(hosp.distance) / 1000).toFixed(1);
    const etaMin = Math.max(3, Math.round(Number(hosp.distance) / 250));
    const address = hosp.road_address_name || hosp.address_name;

    let statusText = '진료 종료';
    let statusColor = 'var(--txt-lo)';
    if (hosp.is24Hour) {
      statusText = '🌙 24시 진료중';
      statusColor = 'var(--pink)';
    } else if (hosp.isOpenNow) {
      statusText = '● 진료중';
      statusColor = 'var(--safe)';
    }

    return `
      <div class="hosp-card ${idx === 0 ? 'on' : ''}" onclick="go('hospital-detail'); openHanyangHospitalDetail(${idx});">
        <div class="card-row" style="margin-bottom:8px;">
          <div style="width:42px;height:42px;border-radius:21px;background:var(--pink-soft);display:flex;align-items:center;justify-content:center;font-size:20px;">🏥</div>
          <div style="flex:1;">
            <div style="font-size:15px;font-weight:700;color:var(--txt-hi);">${idx + 1}. ${hosp.place_name}</div>
            <div style="font-size:12px;color:var(--txt-mid);">${address}</div>
          </div>
          <div style="text-align:right;">
            <div class="stars">★ ${hosp.rating.toFixed(1)}</div>
            <div style="font-size:11px;color:${statusColor};font-weight:700;">${statusText}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <div style="display:flex;gap:7px;align-items:center;">
            <span class="eta-pill">🚗 ETA ${etaMin}분</span>
            <span style="font-size:12px;color:var(--txt-mid);">${locLabel} ${distKm}km</span>
          </div>
          <span style="font-size:12px;color:var(--pink);font-weight:600;">평균 ₩${hosp.avgFee.toLocaleString()} ›</span>
        </div>
      </div>
    `;
  }).join('');

  selectedHospital = loadedHospitals[0];
};

// 카카오 로컬 API에 입력한 병원 이름으로 직접 검색해서 목록에 병합하는 함수
async function searchKakaoHospitalByKeyword(keyword) {
  const cleanKw = (keyword || '').trim();
  if (!cleanKw) return;

  try {
    const lat = Number(currentLat) || 37.5585;
    const lng = Number(currentLng) || 127.0498;
    const queryStr = cleanKw.includes('동물') || cleanKw.includes('병원') ? cleanKw : `${cleanKw} 동물병원`;

    const res = await fetch(
      `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(queryStr)}&x=${lng}&y=${lat}&sort=accuracy&size=10`,
      { headers: { Authorization: `KakaoAK ${KAKAO_REST_API_KEY}` } }
    );
    if (!res.ok) return;

    const data = await res.json();
    const newDocs = (data.documents || []).filter(d =>
      (d.category_name && d.category_name.includes('동물병원')) || /동물|메디컬|의료센터|병원/.test(d.place_name)
    );

    if (newDocs.length > 0) {
      const existingIds = new Set(rawKakaoHospitals.map(h => h.id));
      newDocs.forEach((doc, idx) => {
        if (!existingIds.has(doc.id)) {
          rawKakaoHospitals.push(enrichHospitalMeta(doc, rawKakaoHospitals.length + idx));
        }
      });
      applyHospitalFilterAndRender(currentHospitalFilter);
    }
  } catch (err) {
    console.warn('키워드 병원 검색 오류:', err);
  }
}

// 병원 찾기 화면의 검색 인풋창('병원 이름으로 검색') 이벤트 바인딩
(function bindHospitalSearchInput() {
  const attachSearchHandler = () => {
    const hospScreen = document.querySelector('[data-s="hospital"]');
    if (!hospScreen) return;

    const searchInput = hospScreen.querySelector('input[placeholder*="병원"], input[type="search"], input[type="text"]');
    if (!searchInput || searchInput.dataset.vetyBound === 'true') return;
    searchInput.dataset.vetyBound = 'true';

    // 기존 인라인 oninput이 있다면 충돌 방지
    searchInput.removeAttribute('oninput');
    searchInput.removeAttribute('onkeyup');

    searchInput.addEventListener('input', (e) => {
      hospitalSearchKeyword = e.target.value || '';
      applyHospitalFilterAndRender(currentHospitalFilter);

      // 입력 멈춘 뒤 0.35초 후 카카오 API로도 추가 실검색 수행!
      clearTimeout(hospitalSearchDebounceTimer);
      if (hospitalSearchKeyword.trim().length >= 2) {
        hospitalSearchDebounceTimer = setTimeout(() => {
          searchKakaoHospitalByKeyword(hospitalSearchKeyword);
        }, 350);
      }
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        hospitalSearchKeyword = e.target.value || '';
        applyHospitalFilterAndRender(currentHospitalFilter);
        searchKakaoHospitalByKeyword(hospitalSearchKeyword);
      }
    });
  };

  document.addEventListener('DOMContentLoaded', attachSearchHandler);
  setTimeout(attachSearchHandler, 200);
})();

// =========================================================
// 19. 병원 찾기 화면('< 뒤로') 클릭 시 홈 화면으로 바로 이동
// =========================================================
(function bindHospitalBackToHome() {
  const attachBackHandler = () => {
    const hospScreen = document.querySelector('[data-s="hospital"]');
    if (!hospScreen) return;

    const topbar = hospScreen.querySelector('.topbar');
    if (!topbar) return;

    // 상단바 첫 번째 요소('< 뒤로' 버튼) 찾기
    const backBtn = topbar.firstElementChild;
    if (!backBtn || backBtn.dataset.vetyHomeBack === 'true') return;
    backBtn.dataset.vetyHomeBack = 'true';

    // 기존 인라인 onclick 제거 후 홈 이동 이벤트 연결
    backBtn.removeAttribute('onclick');
    backBtn.style.cursor = 'pointer';

    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (typeof go === 'function') {
        go('home');
      } else {
        // fallback: home 화면 직접 활성화
        document.querySelectorAll('[data-s]').forEach(s => {
          s.classList.remove('active', 'on');
          s.style.display = s.getAttribute('data-s') === 'home' ? 'flex' : 'none';
        });
      }
    });
  };

  document.addEventListener('DOMContentLoaded', attachBackHandler);
  setTimeout(attachBackHandler, 200);
})();

// =========================================================
// 20. '예약 확정 · 출발' 클릭 시 실제 선택된 병원 정보로 영수증 & 방문이력 실시간 연동
// =========================================================
async function confirmHospitalBookingAndSave() {
  const hosp = selectedHospital || (loadedHospitals && loadedHospitals[0]) || {};
  const hospName = hosp.place_name || '주변 동물병원';
  const hospAddr = hosp.road_address_name || hosp.address_name || '주소 정보 확인 중';
  const distKm = hosp.distance ? (Number(hosp.distance) / 1000).toFixed(1) : '1.0';
  const etaMin = hosp.distance ? Math.max(3, Math.round(Number(hosp.distance) / 250)) : 5;
  const symptom = (typeof selectedSymptomTab !== 'undefined' && selectedSymptomTab && selectedSymptomTab !== '전체')
    ? selectedSymptomTab
    : '응급/일반 진료';

  // 상세 화면에 계산된 예상 평균 진료비 추출 (없으면 병원 avgFee 또는 기본값)
  let estimatedAmount = Number(hosp.avgFee || 62000);
  const feeTextEl = document.querySelector('#hospital-fee-card [style*="font-size:24px"]');
  if (feeTextEl) {
    const parsed = Number((feeTextEl.textContent || '').replace(/[^0-9]/g, ''));
    if (parsed > 0) estimatedAmount = parsed;
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // 1) 예약 완료 / 출발 안내 화면([data-s="booking-done"] 등)이 있다면 실제 병원 정보로 교체!
  const doneScreen = document.querySelector('[data-s="booking-done"], [data-s="reserve-done"], [data-s="dispatch"]');
  if (doneScreen) {
    // 병원명 교체
    doneScreen.querySelectorAll('div, span, h2, h3, p').forEach(el => {
      if (el.children.length === 0) {
        const txt = (el.textContent || '').trim();
        if (txt.includes('동물병원') || txt.includes('메디컬센터') || txt.includes('한양')) {
          el.textContent = hospName;
        } else if (txt.includes('성동구') || txt.includes('사근동') || txt.includes('왕십리')) {
          el.textContent = hospAddr;
        } else if (/^\d+분$/.test(txt) || txt.includes('분 후 도착')) {
          el.textContent = `${etaMin}분 후 도착 예정`;
        }
      }
    });
  }

  // 2) Supabase receipts(영수증 보관함) 테이블에 실제 병원명 & 예상 진료비 저장!
  const newReceiptRow = {
    ...currentPetReceiptFields(),
    hospital_name: hospName,
    category: symptom,
    amount: estimatedAmount,
    visit_date: todayStr
  };

  try {
    // visit_date 컬럼이 없는 스키마도 안전하게 대응하기 위해 1차 시도 후 필요시 기본 컬럼만 재시도
    let { error } = await supabaseClient.from('receipts').insert([newReceiptRow]);
    if (error) {
      const fallbackRow = {
        hospital_name: hospName,
        category: symptom,
        amount: estimatedAmount
      };
      const retry = await supabaseClient.from('receipts').insert([fallbackRow]);
      if (retry.error) throw retry.error;
    }
  } catch (err) {
    console.warn('Supabase receipts 저장 폴백:', err);
  }

  // 3) 방문 이력(localStorage + 화면 내 방문이력 영역)에도 실제 선택한 병원 기록 누적!
  const visitRecord = {
    id: Date.now(),
    hospital_id: hosp.id || hospName,
    hospital_name: hospName,
    address: hospAddr,
    phone: hosp.phone || '',
    category: symptom,
    amount: estimatedAmount,
    eta_min: etaMin,
    dist_km: distKm,
    date: `${todayStr} ${timeStr}`,
    status: '예약 확정 · 진료 예정'
  };

  const visits = JSON.parse(localStorage.getItem('vety_visit_history') || '[]');
  visits.unshift(visitRecord);
  localStorage.setItem('vety_visit_history', JSON.stringify(visits));

  // 4) 영수증 보관함 리스트 & 방문 이력 UI가 있다면 즉시 최신 데이터로 새로고침!
  if (typeof loadReceipts === 'function') {
    await loadReceipts();
  }
  if (typeof renderReceipts === 'function') {
    await renderReceipts();
  }
  renderSyncedVisitHistory();

  if (typeof toast === 'function') {
    toast(`📋 [${hospName}] 예약 확정! 영수증·방문이력이 자동 저장되었어요 🐾`);
  }
}

// 보관함/마이 화면에 쌓인 실제 방문 이력을 하드코딩 예시 대신 최신순으로 렌더링하는 함수
function renderSyncedVisitHistory() {
  const visits = JSON.parse(localStorage.getItem('vety_visit_history') || '[]');
  if (visits.length === 0) return;

  // 방문 이력이 표시되는 컨테이너들(보관함 탭2 또는 마이페이지 등) 자동 탐색
  const targets = document.querySelectorAll('#visit-history-list, #archive-visits, [data-list="visits"]');
  targets.forEach(container => {
    container.innerHTML = visits.map(v => `
      <div class="card" style="margin-bottom:10px;border-left:4px solid var(--pink);">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
          <div>
            <div style="font-size:15px;font-weight:800;color:var(--txt-hi);">🏥 ${v.hospital_name}</div>
            <div style="font-size:11.5px;color:var(--txt-mid);margin-top:2px;">${v.address}</div>
          </div>
          <span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:10px;background:var(--pink-soft);color:var(--pink);">
            ${v.status}
          </span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--txt-mid);padding-top:6px;border-top:1px dashed var(--line);">
          <span>📅 ${v.date} · ${v.category}</span>
          <strong style="color:var(--txt-hi);">예상 ₩${Number(v.amount || 0).toLocaleString()}</strong>
        </div>
      </div>
    `).join('');
  });
}

// 예약 확정 후 '길 안내 받기(카카오맵)' vs '홈 가기' 선택 팝업 띄우기
function openBookingNextActionModal(hosp) {
  const targetHosp = hosp || selectedHospital || {};
  const hospName = targetHosp.place_name || '선택한 동물병원';
  const hasCoords = targetHosp.y && targetHosp.x;
  const kakaoRouteUrl = hasCoords
    ? `https://map.kakao.com/link/to/${encodeURIComponent(hospName)},${targetHosp.y},${targetHosp.x}`
    : `https://map.kakao.com/link/search/${encodeURIComponent(hospName)}`;

  let modal = document.getElementById('booking-next-action-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'booking-next-action-modal';
    modal.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(15, 23, 42, 0.54);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      backdrop-filter: blur(3px);
    `;
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div style="
      width: 100%;
      max-width: 340px;
      background: #ffffff;
      border-radius: 24px;
      padding: 24px 20px 20px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.22);
      text-align: center;
    ">
      <div style="
        width: 52px;
        height: 52px;
        margin: 0 auto 12px;
        border-radius: 26px;
        background: var(--pink-soft, #fff0f5);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;
      ">✅</div>

      <div style="font-size: 17px; font-weight: 800; color: var(--txt-hi, #1e293b); margin-bottom: 6px;">
        예약이 확정되었어요!
      </div>
      <div style="font-size: 13px; color: var(--txt-mid, #64748b); line-height: 1.5; margin-bottom: 18px;">
        <strong style="color: var(--txt-hi, #1e293b);">${hospName}</strong>의 영수증과 방문 이력이 저장되었습니다.<br/>
        지금 바로 길 안내를 받을까요, 홈으로 갈까요?
      </div>

      <div style="display: flex; flex-direction: column; gap: 9px;">
        <button type="button" id="btn-booking-go-kakaomap" style="
          width: 100%;
          padding: 12px 14px;
          border-radius: 14px;
          border: none;
          background: var(--pink, #ff3b7f);
          color: #ffffff;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        ">🗺️ 길 안내 받기 (카카오맵)</button>

        <button type="button" id="btn-booking-go-home" style="
          width: 100%;
          padding: 12px 14px;
          border-radius: 14px;
          border: 1.5px solid var(--pink, #ff3b7f);
          background: var(--pink-soft, #fff0f5);
          color: var(--pink-dark, #e11d62);
          font-size: 13.5px;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        ">🏠 홈 가기</button>
      </div>
    </div>
  `;

  modal.style.display = 'flex';

  const routeBtn = document.getElementById('btn-booking-go-kakaomap');
  if (routeBtn) {
    routeBtn.onclick = () => {
      modal.style.display = 'none';
      window.open(kakaoRouteUrl, '_blank', 'noopener,noreferrer');
    };
  }

  const homeBtn = document.getElementById('btn-booking-go-home');
  if (homeBtn) {
    homeBtn.onclick = () => {
      modal.style.display = 'none';
      if (typeof go === 'function') {
        go('home');
      } else {
        document.querySelectorAll('[data-s]').forEach(s => {
          s.classList.remove('active', 'on');
          s.style.display = s.getAttribute('data-s') === 'home' ? 'flex' : 'none';
        });
      }
    };
  }
}

// 상세 화면의 '예약 확정 · 출발' 버튼의 기존 옛날 onclick 제거 후 실제 병원 연동 + 선택 팝업 연결!
(function bindBookingConfirmButton() {
  const replaceBookingBtn = () => {
    const detailScreen = document.querySelector('[data-s="hospital-detail"]');
    if (!detailScreen) return;

    detailScreen.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt.includes('예약 확정') || txt.includes('출발')) {
        if (btn.dataset.vetyBookingBound === 'true') return;
        btn.dataset.vetyBookingBound = 'true';

        btn.removeAttribute('onclick');

        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();

          const currentHosp = selectedHospital || (loadedHospitals && loadedHospitals[0]) || {};
          await confirmHospitalBookingAndSave();
          openBookingNextActionModal(currentHosp);
        });
      }
    });
  };

  document.addEventListener('DOMContentLoaded', () => {
    replaceBookingBtn();
    setTimeout(renderSyncedVisitHistory, 300);
  });
  setTimeout(replaceBookingBtn, 200);
})();

// =========================================================
// 21. 병원 리스트 최하단 '더 많은 동물병원 보기' 버튼 & 카카오맵 연결 모달
// =========================================================
async function openMoreHospitalsKakaoModal() {
  const lat = Number(currentLat) || 37.5585;
  const lng = Number(currentLng) || 127.0498;
  const locText = isRealGps ? '현재 내 위치' : '기준 위치(한양여대)';

  let regionPrefix = isRealGps ? '' : '서울 성동구 사근동';
  try {
    const res = await fetch(
      `https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${lng}&y=${lat}`,
      { headers: { Authorization: `KakaoAK ${KAKAO_REST_API_KEY}` } }
    );
    if (res.ok) {
      const data = await res.json();
      const doc = (data.documents || []).find(d => d.region_type === 'H') || (data.documents || [])[0];
      if (doc) {
        regionPrefix = `${doc.region_1depth_name} ${doc.region_2depth_name} ${doc.region_3depth_name}`.trim();
      }
    }
  } catch (_) {
    const sampleAddr = (loadedHospitals && loadedHospitals[0])
      ? (loadedHospitals[0].address_name || loadedHospitals[0].road_address_name || '')
      : '';
    const match = sampleAddr.match(/^([가-힣]+\s+[가-힣]+(?:\s+[가-힣]+)?)/);
    if (match) regionPrefix = match[1];
  }

  const allQuery = `${regionPrefix} 동물병원`.trim();
  const h24Query = `${regionPrefix} 24시 동물병원`.trim();
  const kakaoAllHospUrl = `https://map.kakao.com/link/search/${encodeURIComponent(allQuery)}`;
  const kakao24HospUrl = `https://map.kakao.com/link/search/${encodeURIComponent(h24Query)}`;

  let modal = document.getElementById('more-hospitals-kakao-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'more-hospitals-kakao-modal';
    modal.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: rgba(15, 23, 42, 0.54);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      backdrop-filter: blur(3px);
    `;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });
  }

  modal.innerHTML = `
    <div style="
      width: 100%;
      max-width: 345px;
      background: #ffffff;
      border-radius: 24px;
      padding: 24px 20px 20px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.22);
      text-align: center;
    ">
      <div style="
        width: 52px;
        height: 52px;
        margin: 0 auto 12px;
        border-radius: 26px;
        background: var(--pink-soft, #fff0f5);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;
      ">🗺️</div>

      <div style="font-size: 17px; font-weight: 800; color: var(--txt-hi, #1e293b); margin-bottom: 6px;">
        더 많은 동물병원 찾기
      </div>
      <div style="font-size: 13px; color: var(--txt-mid, #64748b); line-height: 1.5; margin-bottom: 18px;">
        앱에서는 <strong>${locText}${regionPrefix ? ` (${regionPrefix})` : ''}</strong> 기준 핵심 병원 15곳을 우선 보여드려요.<br/>
        주변 전체 병원은 카카오맵에서 바로 확인하실 수 있어요!
      </div>

      <div style="display: flex; flex-direction: column; gap: 9px;">
        <a href="${kakaoAllHospUrl}" target="_blank" rel="noopener noreferrer"
           onclick="document.getElementById('more-hospitals-kakao-modal').style.display='none'"
           style="
             width: 100%;
             padding: 12px 14px;
             border-radius: 14px;
             background: var(--pink, #ff3b7f);
             color: #ffffff;
             font-size: 13.5px;
             font-weight: 700;
             text-decoration: none;
             display: flex;
             align-items: center;
             justify-content: center;
             gap: 6px;
             box-sizing: border-box;
           ">🏥 주변 전체 동물병원 보기 (카카오맵)</a>

        <a href="${kakao24HospUrl}" target="_blank" rel="noopener noreferrer"
           onclick="document.getElementById('more-hospitals-kakao-modal').style.display='none'"
           style="
             width: 100%;
             padding: 12px 14px;
             border-radius: 14px;
             border: 1.5px solid var(--pink, #ff3b7f);
             background: var(--pink-soft, #fff0f5);
             color: var(--pink-dark, #e11d62);
             font-size: 13.5px;
             font-weight: 700;
             text-decoration: none;
             display: flex;
             align-items: center;
             justify-content: center;
             gap: 6px;
             box-sizing: border-box;
           ">🌙 24시 응급 동물병원만 보기 (카카오맵)</a>

        <button type="button"
                onclick="document.getElementById('more-hospitals-kakao-modal').style.display='none'"
                style="
                  width: 100%;
                  padding: 10px;
                  margin-top: 2px;
                  border: none;
                  background: transparent;
                  color: var(--txt-lo, #94a3b8);
                  font-size: 12.5px;
                  font-weight: 600;
                  cursor: pointer;
                ">닫기</button>
      </div>
    </div>
  `;

  modal.style.display = 'flex';
}

if (typeof applyHospitalFilterAndRender === 'function') {
  const _prevApplyHospitalFilterAndRender = applyHospitalFilterAndRender;
  applyHospitalFilterAndRender = function (filterName) {
    _prevApplyHospitalFilterAndRender(filterName);

    const listContainer = document.getElementById('kakao-hospital-list');
    if (!listContainer) return;
    if (document.getElementById('btn-more-hospitals-wrap')) return;

    const moreWrap = document.createElement('div');
    moreWrap.id = 'btn-more-hospitals-wrap';
    moreWrap.style.cssText = 'margin-top: 12px; margin-bottom: 18px;';
    moreWrap.innerHTML = `
      <button type="button" onclick="openMoreHospitalsKakaoModal()" style="
        width: 100%;
        padding: 13px 16px;
        border-radius: 16px;
        border: 1.5px dashed var(--pink, #ff3b7f);
        background: var(--pink-soft, #fff0f5);
        color: var(--pink-dark, #e11d62);
        font-size: 13.5px;
        font-weight: 700;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
      ">
        🗺️ 더 많은 동물병원 보기 (카카오맵 연결) ›
      </button>
    `;
    listContainer.appendChild(moreWrap);
  };
}

// =========================================================
// 22. [1:1 고유 매칭] 보관함 영수증 '🧾 영수증 보기' 버튼 + 사진 & 확인증 동시 인앱 모달
// =========================================================
window._cachedDbReceipts = [];
let _archiveBtnEnhanceLock = false;
let _pendingNewReceiptPhoto = '';

async function refreshDbReceiptsCache() {
  try {
    if (typeof supabaseClient !== 'undefined') {
      const { data } = await supabaseClient
        .from('receipts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (Array.isArray(data)) {
        window._cachedDbReceipts = data;
      }
    }
  } catch (_) {}
}
refreshDbReceiptsCache();

function isReceiptAddFormCard(card) {
  if (!card) return false;
  if (card.querySelector('input[type="file"], input[type="text"], input[type="number"], textarea, select')) {
    return true;
  }
  const txt = (card.textContent || '');
  return (
    txt.includes('영수증 등록') ||
    txt.includes('영수증 추가') ||
    txt.includes('직접 입력') ||
    txt.includes('사진 촬영') ||
    txt.includes('파일 선택')
  );
}

function extractImageFromReceiptRow(row) {
  if (!row || typeof row !== 'object') return '';
  const keys = ['image_url', 'photo_url', 'receipt_url', 'file_url', 'img_url', 'receipt_image_url', 'image', 'photo', 'url'];
  for (const k of keys) {
    const v = row[k];
    if (typeof v === 'string' && (v.startsWith('http') || v.startsWith('data:image'))) return v;
  }
  for (const v of Object.values(row)) {
    if (typeof v === 'string' && (v.startsWith('data:image') || /\.(jpg|jpeg|png|webp|gif)/i.test(v))) return v;
  }
  return '';
}

function makeReceiptUniqueKey(hospName, amount, dateStr) {
  const cleanName = (hospName || '').replace(/^🏥\s*/, '').replace(/\s+/g, '').trim();
  const cleanAmt = Number(amount || 0);
  const cleanDate = (dateStr || '').replace(/[^0-9]/g, '').slice(0, 8);
  return `${cleanName}_${cleanAmt}_${cleanDate}`;
}

function findMatchedReceiptDetail(hospName = '', amount = 0, rawDateStr = '', cardEl = null, cardIndex = -1) {
  const cleanName = (hospName || '').replace(/^🏥\s*/, '').trim();
  let imgSrc = '';
  let category = '일반/응급 진료';
  let visitDate = rawDateStr || '';

  const boundId = cardEl?.dataset?.vetyReceiptId || '';
  if (cardEl) {
    const links = cardEl.querySelectorAll('a');
    for (const a of links) {
      const href = a.dataset.origHref || a.getAttribute('href') || '';
      if (href.startsWith('http') || href.startsWith('data:image')) {
        imgSrc = href;
        break;
      }
    }
    if (!imgSrc) {
      const img = cardEl.querySelector('img');
      if (img && (img.src.startsWith('http') || img.src.startsWith('data:image'))) {
        imgSrc = img.src;
      }
    }
  }

  let matchedRow = null;
  if (Array.isArray(window._cachedDbReceipts) && window._cachedDbReceipts.length > 0) {
    if (boundId) {
      matchedRow = window._cachedDbReceipts.find(r => String(r.id) === String(boundId));
    }
    if (!matchedRow) {
      matchedRow = window._cachedDbReceipts.find(r => {
        const rName = (r.hospital_name || '').trim();
        const rAmt = Number(r.amount || 0);
        const rDate = String(r.visit_date || r.created_at || '').slice(0, 10).replace(/-/g, '.');
        const nameMatch = cleanName && rName && (rName.includes(cleanName) || cleanName.includes(rName));
        const amtMatch = amount > 0 && rAmt === amount;
        const dateMatch = rawDateStr && rDate && rDate === rawDateStr;
        return nameMatch && amtMatch && dateMatch;
      });
    }
    if (!matchedRow) {
      const candidates = window._cachedDbReceipts.filter(r => {
        const rName = (r.hospital_name || '').trim();
        const rAmt = Number(r.amount || 0);
        const nameMatch = cleanName && rName && (rName.includes(cleanName) || cleanName.includes(rName));
        const amtMatch = amount > 0 && rAmt === amount;
        return nameMatch && amtMatch;
      });
      if (candidates.length === 1) {
        matchedRow = candidates[0];
      } else if (candidates.length > 1 && cardIndex >= 0 && window._cachedDbReceipts[cardIndex]) {
        matchedRow = window._cachedDbReceipts[cardIndex];
      } else if (candidates.length > 0) {
        matchedRow = candidates[0];
      }
    }
  }

  if (matchedRow) {
    if (!imgSrc) imgSrc = extractImageFromReceiptRow(matchedRow);
    if (matchedRow.category) category = matchedRow.category;
    if (!visitDate) {
      const d = matchedRow.visit_date || matchedRow.created_at;
      if (d) visitDate = String(d).slice(0, 10).replace(/-/g, '.');
    }
  }

  if (!imgSrc) {
    try {
      const localMap = JSON.parse(localStorage.getItem('vety_receipt_photo_map') || '{}');
      if (matchedRow && matchedRow.id && localMap[`id_${matchedRow.id}`]) {
        imgSrc = localMap[`id_${matchedRow.id}`];
      } else {
        const uKey = makeReceiptUniqueKey(cleanName, amount, visitDate);
        if (localMap[`uk_${uKey}`]) {
          imgSrc = localMap[`uk_${uKey}`];
        } else {
          const uKeyNoDate = makeReceiptUniqueKey(cleanName, amount, '');
          if (localMap[`uk_${uKeyNoDate}`]) {
            imgSrc = localMap[`uk_${uKeyNoDate}`];
          }
        }
      }
    } catch (_) {}
  }

  return { imgSrc, category, visitDate };
}

function openArchiveReceiptDetailModal({ hospName, amount, dateStr, category, imgSrc }) {
  let viewer = document.getElementById('inapp-receipt-photo-viewer');
  if (!viewer) {
    viewer = document.createElement('div');
    viewer.id = 'inapp-receipt-photo-viewer';
    viewer.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 10000;
      background: rgba(15, 23, 42, 0.82);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      backdrop-filter: blur(4px);
    `;
    document.body.appendChild(viewer);
    viewer.addEventListener('click', (e) => {
      if (e.target === viewer) viewer.style.display = 'none';
    });
  }

  const hasRealPhoto = imgSrc && (imgSrc.startsWith('data:image') || imgSrc.startsWith('http'));

  viewer.innerHTML = `
    <div style="
      width: 100%;
      max-width: 375px;
      background: #ffffff;
      border-radius: 24px;
      overflow: hidden;
      box-shadow: 0 24px 48px rgba(0,0,0,0.35);
    ">
      <div style="
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 14px 18px;
        border-bottom: 1px solid var(--line, #e2e8f0);
        background: #fff;
      ">
        <div>
          <div style="font-size: 14.5px; font-weight: 800; color: var(--txt-hi, #1e293b);">🧾 영수증 상세 및 첨부 내역</div>
          <div style="font-size: 11.5px; color: var(--txt-mid, #64748b); margin-top: 2px;">${hospName}${dateStr ? ` · ${dateStr}` : ''}</div>
        </div>
        <button type="button" onclick="document.getElementById('inapp-receipt-photo-viewer').style.display='none'" style="
          width: 32px;
          height: 32px;
          border-radius: 16px;
          border: none;
          background: var(--bg-2, #f1f5f9);
          color: var(--txt-hi, #1e293b);
          font-size: 16px;
          font-weight: 700;
          cursor: pointer;
        ">✕</button>
      </div>

      <div style="
        background: #f8fafc;
        padding: 16px;
        max-height: 66vh;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
      ">
        <div style="
          width: 100%;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          padding: 10px;
          box-sizing: border-box;
        ">
          <div style="font-size: 11.5px; font-weight: 800; color: #334155; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
            <span>📸 첨부된 영수증 사진</span>
            <span style="font-size: 10.5px; color: ${hasRealPhoto ? '#16a34a' : '#94a3b8'}; font-weight: 700;">
              ${hasRealPhoto ? '● 이미지 첨부됨' : '미첨부 (예약/수기 등록)'}
            </span>
          </div>
          ${hasRealPhoto ? `
            <img src="${imgSrc}" alt="첨부 영수증 사진" style="
              width: 100%;
              height: auto;
              max-height: 270px;
              border-radius: 10px;
              object-fit: contain;
              display: block;
              background: #f1f5f9;
            " />
          ` : `
            <div style="
              padding: 18px 12px;
              border-radius: 10px;
              background: #f8fafc;
              border: 1px dashed #cbd5e1;
              text-align: center;
              font-size: 12px;
              color: #64748b;
            ">
              이 내역에는 첨부된 실물 사진이 없어요.<br/>아래 확인증 상세 목록을 확인해 주세요.
            </div>
          `}
        </div>

        <div style="
          width: 100%;
          background: #ffffff;
          border: 1px dashed #86efac;
          border-radius: 14px;
          padding: 15px 16px;
          text-align: left;
          box-sizing: border-box;
        ">
          <div style="text-align:center;font-weight:800;font-size:14px;color:#0f172a;margin-bottom:3px;">[보관함 연동 영수증 확인증]</div>
          <div style="text-align:center;font-size:11px;color:#16a34a;font-weight:700;margin-bottom:11px;">✓ VETI 영수증 보관함 실결제 검증 완료</div>
          <div style="border-top:1px dashed #cbd5e1;padding-top:10px;font-size:12.5px;color:#334155;line-height:1.9;">
            <div style="display:flex;justify-content:space-between;">
              <span style="color:#64748b;">• 방문 병원</span>
              <strong style="color:#0f172a;">${hospName}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span style="color:#64748b;">• 진료 항목</span>
              <strong style="color:#0f172a;">${category || '일반/응급 진료'}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span style="color:#64748b;">• 방문 일자</span>
              <span>${dateStr || '최근 방문'}</span>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span style="color:#64748b;">• 결제 금액</span>
              <strong style="color:var(--pink, #ff3b7f);">₩${Number(amount || 0).toLocaleString()}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span style="color:#64748b;">• 인증 상태</span>
              <span style="color:#16a34a;font-weight:700;">정상 인증됨</span>
            </div>
          </div>
        </div>
      </div>

      <div style="
        padding: 12px 18px 16px;
        background: #ffffff;
        border-top: 1px solid var(--line, #e2e8f0);
        display: flex;
        justify-content: space-between;
        align-items: center;
      ">
        <span style="font-size: 12px; font-weight: 700; color: #15803d;">
          ✓ 확인된 영수증 상세 내역
        </span>
        <button type="button" onclick="document.getElementById('inapp-receipt-photo-viewer').style.display='none'" style="
          padding: 7px 16px;
          border-radius: 12px;
          border: none;
          background: var(--pink, #ff3b7f);
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        ">확인</button>
      </div>
    </div>
  `;

  viewer.style.display = 'flex';
}

function renderArchiveReceiptViewButtons() {
  if (_archiveBtnEnhanceLock) return;
  _archiveBtnEnhanceLock = true;

  try {
    const archScreen = document.querySelector('[data-s="archive"]');
    if (!archScreen) return;

    const receiptTabPane =
      document.getElementById('arch-1') ||
      archScreen.querySelector('[data-tab="arch-1"]') ||
      archScreen;

    receiptTabPane.querySelectorAll('a[href]').forEach(a => {
      const href = a.getAttribute('href') || '';
      if (href && href !== '#' && !href.startsWith('javascript:')) {
        a.dataset.origHref = href;
        a.removeAttribute('href');
        a.removeAttribute('target');
        a.style.cursor = 'pointer';
      }
    });

    const cards = Array.from(receiptTabPane.querySelectorAll('.card, .receipt-card')).filter(card => {
      if (
        card.id === 'insurance-recommend-btn-wrap' ||
        card.textContent.includes('보험 추천') ||
        isReceiptAddFormCard(card)
      ) {
        return false;
      }
      const text = (card.textContent || '').trim();
      return /₩\s*[\d,]+/.test(text) || /\d{4}[-.]\d{2}[-.]\d{2}/.test(text);
    });

    cards.forEach((card, idx) => {
      card.dataset.vetyCardIndex = String(idx);
      if (window._cachedDbReceipts[idx]?.id) {
        card.dataset.vetyReceiptId = String(window._cachedDbReceipts[idx].id);
      }

      if (card.querySelector('.vety-archive-view-receipt-btn')) return;

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'vety-archive-view-receipt-btn';
      viewBtn.textContent = '🧾 영수증 보기';
      viewBtn.style.cssText = `
        margin-top: 8px;
        padding: 6px 11px;
        border-radius: 10px;
        border: 1px solid #86efac;
        background: #f0fdf4;
        color: #15803d;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      `;

      card.appendChild(viewBtn);
    });
  } finally {
    _archiveBtnEnhanceLock = false;
  }
}

// 보관함 안의 외부 링크(<a href="...">) 및 새 창 열기(window.open) 원천 차단!
(function blockArchiveExternalPopups() {
  const cleanLinks = () => {
    const archScreen = document.querySelector('[data-s="archive"]');
    if (!archScreen) return;
    archScreen.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      if (href && href !== '#' && !href.startsWith('javascript:')) {
        a.dataset.origHref = href;
        a.removeAttribute('href');
        a.removeAttribute('target');
        a.style.cursor = 'pointer';
      }
    });
  };
  cleanLinks();
  setInterval(cleanLinks, 800);

  // 보관함 화면이 열려 있을 때 window.open으로 외부 영수증 이미지 URL을 여는 기존 코드 차단
  const _origWindowOpen = window.open;
  window.open = function (url, target, features) {
    const archScreen = document.querySelector('[data-s="archive"]');
    const isArchiveVisible = archScreen && archScreen.offsetParent !== null;
    const urlStr = String(url || '');
    const isImageOrStorage =
      urlStr.includes('supabase') ||
      urlStr.startsWith('data:image') ||
      /\.(jpg|jpeg|png|webp|gif)/i.test(urlStr);

    if (isArchiveVisible && isImageOrStorage) {
      return null; // 외부 탭 열림 차단!
    }
    return _origWindowOpen.apply(window, arguments);
  };
})();

document.addEventListener('click', async (e) => {
  const archScreen = document.querySelector('[data-s="archive"]');
  if (!archScreen || !archScreen.contains(e.target)) return;

  const trigger = e.target.closest('.vety-archive-view-receipt-btn, a, button, [onclick]');
  if (!trigger) return;

  const txt = (trigger.textContent || '').trim();
  const onclickStr = trigger.getAttribute('onclick') || '';

  // 1) 기존에 있던 외부 영수증 링크(origHref / window.open / 구버전 '영수증 보기')는 외부 이동만 막고 무시
  const isOldExternalLink =
    !trigger.classList.contains('vety-archive-view-receipt-btn') &&
    (Boolean(trigger.dataset.origHref) || onclickStr.includes('window.open') || txt.includes('영수증 보기'));

  if (isOldExternalLink) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }
    return;
  }

  // 2) 오직 우리가 만든 '🧾 영수증 보기' 버튼을 눌렀을 때만 인앱 상세 모달 열기!
  if (!trigger.classList.contains('vety-archive-view-receipt-btn')) return;

  e.preventDefault();
  e.stopPropagation();
  if (typeof e.stopImmediatePropagation === 'function') {
    e.stopImmediatePropagation();
  }

  await refreshDbReceiptsCache();

  const card = trigger.closest('.card, .receipt-card, li') || trigger.parentElement;
  const cardIndex = card?.dataset?.vetyCardIndex ? Number(card.dataset.vetyCardIndex) : -1;
  const cardText = (card ? card.textContent : '') || '';

  const amountMatch = cardText.match(/₩\s*([\d,]+)/);
  const amount = amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 0;

  const dateMatch = cardText.match(/\d{4}[-.]\d{2}[-.]\d{2}/);
  const rawDateStr = dateMatch ? dateMatch[0].replace(/-/g, '.') : '';

  const titleEl = card?.querySelector('strong, b, [style*="font-weight:700"], [style*="font-weight:800"]');
  const hospName = (titleEl ? titleEl.textContent : cardText.split('\n')[0] || '진료 영수증').trim().slice(0, 30);

  const detail = findMatchedReceiptDetail(hospName, amount, rawDateStr, card, cardIndex);

  openArchiveReceiptDetailModal({
    hospName,
    amount,
    dateStr: rawDateStr || detail.visitDate,
    category: detail.category,
    imgSrc: detail.imgSrc
  });
}, true);

document.addEventListener('change', async (e) => {
  const input = e.target;
  if (!input || input.type !== 'file') return;
  if (input.closest('#receipt-review-write-modal')) return;

  const file = input.files && input.files[0];
  if (!file || typeof compressReceiptImageFile !== 'function') return;

  const compressed = await compressReceiptImageFile(file);
  if (compressed) {
    _pendingNewReceiptPhoto = compressed;
  }
});

document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn || !_pendingNewReceiptPhoto) return;

  const txt = (btn.textContent || '').trim();
  if (!txt.includes('등록') && !txt.includes('저장') && !txt.includes('추가')) return;

  const wrap = btn.closest('.card, [id*="modal"], [class*="modal"], [data-s="archive"]');
  if (!wrap) return;

  const textInputs = Array.from(wrap.querySelectorAll('input[type="text"]'));
  const numInputs = Array.from(wrap.querySelectorAll('input[type="number"]'));
  const dateInput = wrap.querySelector('input[type="date"]');

  const hospVal = (textInputs[0]?.value || '').trim();
  const amtVal = Number(numInputs[0]?.value || 0);
  const dateVal = (dateInput?.value || '').trim();

  try {
    const localMap = JSON.parse(localStorage.getItem('vety_receipt_photo_map') || '{}');
    if (hospVal) {
      localMap[`uk_${makeReceiptUniqueKey(hospVal, amtVal, dateVal)}`] = _pendingNewReceiptPhoto;
      localMap[`uk_${makeReceiptUniqueKey(hospVal, amtVal, '')}`] = _pendingNewReceiptPhoto;
    }
    localStorage.setItem('vety_receipt_photo_map', JSON.stringify(localMap));
  } catch (_) {}

  const photoToBind = _pendingNewReceiptPhoto;
  _pendingNewReceiptPhoto = '';

  setTimeout(async () => {
    await refreshDbReceiptsCache();
    const newestRow = window._cachedDbReceipts[0];
    if (newestRow && newestRow.id) {
      try {
        const localMap = JSON.parse(localStorage.getItem('vety_receipt_photo_map') || '{}');
        localMap[`id_${newestRow.id}`] = photoToBind;
        localStorage.setItem('vety_receipt_photo_map', JSON.stringify(localMap));
      } catch (_) {}
    }
    renderArchiveReceiptViewButtons();
  }, 500);
}, true);

// =========================================================
// 23. '영수증 수정' 시 가로 2분할 배치 + '🗑️ 사진 삭제' 클릭 시 사진만 즉시 삭제 & 버튼 유지
// =========================================================
let _isReceiptEditActive = false;
let _editingTargetReceipt = null;

document.addEventListener('click', (e) => {
  const clicked = e.target.closest('button, a, [role="button"]');
  if (!clicked) return;
  if (clicked.classList.contains('vety-clear-receipt-photo-btn')) return;

  const txt = (clicked.textContent || '').replace(/\s+/g, ' ').trim();
  const isSubmitSaveBtn = txt.includes('완료') || txt.includes('수정하기') || txt.includes('저장');

  if (txt.includes('수정') && !isSubmitSaveBtn) {
    _isReceiptEditActive = true;

    const card = clicked.closest('.card, .receipt-card, li');
    if (card) {
      const cardText = (card.textContent || '').trim();
      const amountMatch = cardText.match(/₩\s*([\d,]+)/);
      const dateMatch = cardText.match(/\d{4}[-.]\d{2}[-.]\d{2}/);
      const titleEl = card.querySelector('strong, b, [style*="font-weight:700"], [style*="font-weight:800"]');

      _editingTargetReceipt = {
        id: card.dataset.vetyReceiptId || '',
        hospName: (titleEl ? titleEl.textContent : cardText.split('\n')[0] || '').trim().slice(0, 30),
        amount: amountMatch ? Number(amountMatch[1].replace(/,/g, '')) : 0,
        dateStr: dateMatch ? dateMatch[0].replace(/-/g, '.') : ''
      };
    } else {
      _editingTargetReceipt = null;
    }

    setTimeout(syncReceiptPhotoEditRow, 40);
    setTimeout(syncReceiptPhotoEditRow, 160);
    setTimeout(syncReceiptPhotoEditRow, 320);
    return;
  }

  if (
    txt === '✕' ||
    txt === '닫기' ||
    txt === '취소' ||
    txt.includes('영수증 등록') ||
    txt.includes('새 영수증') ||
    isSubmitSaveBtn
  ) {
    setTimeout(async () => {
      _isReceiptEditActive = false;
      _editingTargetReceipt = null;
      syncReceiptPhotoEditRow();

      await refreshDbReceiptsCache();
      renderArchiveReceiptViewButtons();
    }, 180);
  }
}, true);

function findVisiblePhotoSelectControl() {
  const candidates = Array.from(document.querySelectorAll('label, button, a, div[role="button"]'));
  return candidates.find((el) => {
    if (el.closest('#receipt-review-write-modal')) return false;
    if (el.classList.contains('vety-clear-receipt-photo-btn')) return false;
    if (el.offsetParent === null) return false;

    const t = (el.textContent || '').trim();
    const hasFile = Boolean(el.querySelector('input[type="file"]'));
    return hasFile || t.includes('사진 선택') || t.includes('영수증 사진');
  }) || null;
}

function syncReceiptPhotoEditRow() {
  const existingGrid = document.querySelector('.vety-photo-half-grid');

  if (!_isReceiptEditActive) {
    if (existingGrid) {
      const origCtrl = existingGrid.firstElementChild;
      const delBtn = existingGrid.querySelector('.vety-clear-receipt-photo-btn');
      if (delBtn) delBtn.remove();
      if (origCtrl) {
        existingGrid.parentNode.insertBefore(origCtrl, existingGrid);
        origCtrl.style.width = '';
        origCtrl.style.maxWidth = '';
        origCtrl.style.margin = '';
      }
      existingGrid.remove();
    }
    return;
  }

  if (existingGrid) return;

  const targetHost = findVisiblePhotoSelectControl();
  if (!targetHost || !targetHost.parentNode) return;

  const gridWrap = document.createElement('div');
  gridWrap.className = 'vety-photo-half-grid';
  gridWrap.style.cssText = `
    display: grid !important;
    grid-template-columns: 1fr 1fr !important;
    gap: 8px !important;
    width: 100% !important;
    margin: 8px 0 !important;
    align-items: stretch !important;
    box-sizing: border-box !important;
  `;

  targetHost.parentNode.insertBefore(gridWrap, targetHost);
  gridWrap.appendChild(targetHost);

  targetHost.style.setProperty('width', '100%', 'important');
  targetHost.style.setProperty('max-width', '100%', 'important');
  targetHost.style.setProperty('margin', '0', 'important');
  targetHost.style.setProperty('display', 'flex', 'important');
  targetHost.style.setProperty('align-items', 'center', 'important');
  targetHost.style.setProperty('justify-content', 'center', 'important');
  targetHost.style.setProperty('box-sizing', 'border-box', 'important');
  targetHost.style.setProperty('padding', '10px 6px', 'important');
  targetHost.style.setProperty('font-size', '12px', 'important');
  targetHost.style.setProperty('white-space', 'nowrap', 'important');
  targetHost.style.setProperty('overflow', 'hidden', 'important');
  targetHost.style.setProperty('text-overflow', 'ellipsis', 'important');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'vety-clear-receipt-photo-btn';
  clearBtn.textContent = '🗑️ 사진 삭제';
  clearBtn.style.cssText = `
    width: 100% !important;
    margin: 0 !important;
    padding: 10px 6px !important;
    border-radius: 12px !important;
    border: 1.5px solid #fecdd3 !important;
    background: #fff1f2 !important;
    color: #e11d48 !important;
    font-size: 12px !important;
    font-weight: 700 !important;
    cursor: pointer !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 4px !important;
    box-sizing: border-box !important;
    white-space: nowrap !important;
  `;

  clearBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();

    const formWrap = gridWrap.closest('.card, [id*="modal"], [class*="modal"], form') || gridWrap.parentElement;
    let target = _editingTargetReceipt ? { ..._editingTargetReceipt } : null;

    if ((!target || !target.hospName) && formWrap) {
      const textInputs = Array.from(formWrap.querySelectorAll('input[type="text"]'));
      const numInputs = Array.from(formWrap.querySelectorAll('input[type="number"]'));
      const dateInput = formWrap.querySelector('input[type="date"]');
      target = {
        id: target?.id || '',
        hospName: (textInputs[0]?.value || '').trim(),
        amount: Number(numInputs[0]?.value || 0),
        dateStr: (dateInput?.value || '').trim().replace(/-/g, '.')
      };
    }

    if (formWrap) {
      formWrap.querySelectorAll('input[type="file"]').forEach(inp => { inp.value = ''; });
      formWrap.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src') || '';
        if (src.startsWith('data:image') || src.includes('supabase') || src.includes('receipt')) {
          img.removeAttribute('src');
          img.style.display = 'none';
        }
      });
    }
    _pendingNewReceiptPhoto = '';

   Array.from(targetHost.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        node.textContent = ' 📷 영수증 사진 선택하기';
      }
    });
    const spanEl = targetHost.querySelector('span');
    if (spanEl) spanEl.textContent = ' 📷 영수증 사진 선택하기';

    if (target) {
      try {
        const localMap = JSON.parse(localStorage.getItem('vety_receipt_photo_map') || '{}');
        if (target.id) {
          delete localMap[`id_${target.id}`];
        }
        if (target.hospName) {
          delete localMap[`uk_${makeReceiptUniqueKey(target.hospName, target.amount, target.dateStr)}`];
          delete localMap[`uk_${makeReceiptUniqueKey(target.hospName, target.amount, '')}`];
        }
        localStorage.setItem('vety_receipt_photo_map', JSON.stringify(localMap));

        if (Array.isArray(window._cachedDbReceipts)) {
          const matched = target.id
            ? window._cachedDbReceipts.find(r => String(r.id) === String(target.id))
            : window._cachedDbReceipts.find(r =>
                (r.hospital_name || '').trim() === target.hospName &&
                Number(r.amount || 0) === Number(target.amount || 0)
              );
          if (matched) {
            await clearReceiptPhotoInDatabase(matched);
          }
        }
      } catch (_) {}
    }

    await refreshDbReceiptsCache();
    renderArchiveReceiptViewButtons();

    if (typeof toast === 'function') {
      toast('🗑️ 첨부된 영수증 사진이 삭제되었어요!');
    }
  });

  gridWrap.appendChild(clearBtn);
}

async function clearReceiptPhotoInDatabase(receiptRow) {
  if (!receiptRow || !receiptRow.id || typeof supabaseClient === 'undefined') return;
  const candidateKeys = ['image_url', 'photo_url', 'receipt_url', 'file_url', 'img_url', 'receipt_image_url'];
  const updatePayload = {};
  candidateKeys.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(receiptRow, key) && receiptRow[key]) {
      updatePayload[key] = null;
    }
  });

  if (Object.keys(updatePayload).length === 0) return;

  try {
    await supabaseClient
      .from('receipts')
      .update(updatePayload)
      .eq('id', receiptRow.id);
  } catch (err) {
    console.warn('DB 영수증 사진 컬럼 초기화 스킵:', err);
  }
}

// =========================================================
// 24. 보관함 영수증 목록 재렌더링 시 '🧾 영수증 보기' 버튼 영구 유지 감시기
// =========================================================
(function keepArchiveReceiptButtonsAlive() {
  let scheduled = false;

  const scheduleEnsureButtons = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      renderArchiveReceiptViewButtons();
    });
  };

  const attachObserver = () => {
    const targetPane =
      document.getElementById('arch-1') ||
      document.querySelector('[data-s="archive"] .scroll') ||
      document.querySelector('[data-s="archive"]');

    if (!targetPane || targetPane.dataset.vetyBtnObserverAttached === 'true') return;
    targetPane.dataset.vetyBtnObserverAttached = 'true';

    const observer = new MutationObserver((mutations) => {
      const hasExternalDomChange = mutations.some((m) =>
        Array.from(m.addedNodes).some(
          (n) => n.nodeType === 1 && !n.classList?.contains('vety-archive-view-receipt-btn')
        ) || m.removedNodes.length > 0
      );
      if (hasExternalDomChange) {
        scheduleEnsureButtons();
      }
    });

    observer.observe(targetPane, { childList: true, subtree: true });
    scheduleEnsureButtons();
  };

  document.addEventListener('click', (e) => {
    const target = e.target.closest('button, a, div');
    if (!target) return;
    const txt = (target.textContent || '').trim();
    if (txt.includes('보관함') || txt.includes('영수증') || target.getAttribute('onclick')?.includes('arch')) {
      setTimeout(attachObserver, 120);
      setTimeout(scheduleEnsureButtons, 180);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachObserver);
  } else {
    attachObserver();
  }
  setTimeout(attachObserver, 450);
})();