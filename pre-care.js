// =========================================================
// VETi 진료 전(pre-care) 기능 · 담당: 이다혜
// 동료의 post-care.js(진료 후 기능)와 짝을 이루는 파일
// supabaseClient는 post-care.js에서 이미 만들어 두었기 때문에
// 여기서는 새로 만들지 않고 그대로 가져다 씁니다.
// =========================================================


// ---------------------------------------------------------
// 1. 카카오 로그인
// ---------------------------------------------------------
async function loginWithKakao() {
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: 'kakao',
    options: {
      // 로그인이 끝나고 돌아올 주소 = 지금 열려 있는 이 페이지
      redirectTo: window.location.origin + window.location.pathname
    }
  });

  if (error) {
    console.error('카카오 로그인 실패:', error);
    toast('로그인 중 오류가 났어요 😢');
  }
}


// 로그인이 실패해서 돌아오면 주소에 error가 붙어 와요. 이유를 화면에 보여 주고 주소를 정리해요.
(function showLoginErrorFromUrl() {
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const err = q.get('error') || h.get('error');
  if (!err) return;
  const desc = q.get('error_description') || h.get('error_description') || '';
  const code = q.get('error_code') || h.get('error_code') || '';
  console.error('[login] 로그인 실패로 돌아옴', { err, code, desc });
  window.history.replaceState(null, '', window.location.pathname);
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:16px;right:16px;top:calc(env(safe-area-inset-top,0px) + 16px);z-index:10000;background:#fff;border-radius:16px;padding:14px 16px;box-shadow:0 8px 24px rgba(0,0,0,0.18);font-size:14px;line-height:1.5;max-width:400px;margin:0 auto;';
  box.innerHTML = '<b>카카오 로그인이 끝나지 않았어요</b><div style="color:#666;font-size:13px;margin-top:4px;word-break:break-all;"></div><button style="margin-top:10px;border:none;background:#F2F4F6;border-radius:10px;padding:8px 12px;font-weight:700;">닫기</button>';
  box.querySelector('div').textContent = `이유: ${err}${code ? ' (' + code + ')' : ''} ${desc}`;
  box.querySelector('button').onclick = () => box.remove();
  const show = () => document.body.appendChild(box);
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();


// ---------------------------------------------------------
// 2. 로그아웃
// ---------------------------------------------------------
async function logout() {
  await supabaseClient.auth.signOut();
  toast('로그아웃했어요 👋');
  go('login');
}


// ---------------------------------------------------------
// 3. 지금 로그인한 사용자 번호 꺼내기 (동료와의 연결 지점)
// ---------------------------------------------------------
async function getCurrentUserId() {
  const { data } = await supabaseClient.auth.getUser();
  return data.user ? data.user.id : null;
}


// ---------------------------------------------------------
// 4. 아직 준비 중인 로그인 (Apple, 전화번호)
// ---------------------------------------------------------
function showComingSoon(method) {
  toast(`${method} 로그인은 준비 중이에요. 카카오로 로그인해 주세요 🐾`);
}


// ---------------------------------------------------------
// 5. 로그인한 사람의 카카오 정보로 마이페이지 채우기
// ---------------------------------------------------------
function fillMyProfile(user) {
  const info = user.user_metadata || {};
  // 프로필 수정에서 저장한 이름(nickname)이 있으면 그걸 먼저 씀
  const name = info.nickname || info.full_name || info.name || info.preferred_username || info.user_name || '보호자';
  const email = user.email || info.email || '이메일 정보 없음';
  const photo = info.avatar_url || info.picture || '';

  const nameEl = document.getElementById('my-name');
  const emailEl = document.getElementById('my-email');
  if (nameEl) nameEl.textContent = name;
  if (emailEl) emailEl.textContent = email;

  const editName = document.getElementById('edit-name');
  const editEmail = document.getElementById('edit-email');
  if (editName) editName.value = name;
  if (editEmail) {
    editEmail.value = email;
    editEmail.readOnly = true;   // 이메일은 카카오 계정 것이라 여기서 못 바꿈
    editEmail.style.opacity = '0.6';
  }

  const editPhone = document.getElementById('edit-phone');
  const editAddr = document.getElementById('edit-addr');
  if (editPhone) { editPhone.value = info.phone || ''; editPhone.placeholder = '010-0000-0000'; }
  if (editAddr) { editAddr.value = info.address || ''; editAddr.placeholder = '예: 서울 성동구 사근동'; }

  if (photo) {
    ['my-avatar', 'edit-avatar'].forEach(id => {
      const box = document.getElementById(id);
      if (box) {
        box.innerHTML = `<img src="${photo}" alt="프로필" style="width:100%;height:100%;object-fit:cover;">`;
      }
    });
  }
}


// ---------------------------------------------------------
// 6. 반려동물 (pets 테이블)
//    Supabase의 RLS 설정 덕분에 "내가 등록한 아이"만 불러와집니다.
// ---------------------------------------------------------
let myPets = [];        // 내 반려동물 목록
let currentPet = null;  // 지금 선택된 반려동물 (동료도 이 값을 쓰면 됨)
let editingPetId = null; // null이면 새로 등록, 숫자면 그 아이 정보 수정 중

// 다른 파일(post-care.js)에서 선택된 아이를 꺼내 갈 때 쓰는 함수
function getSelectedPet() {
  return currentPet;
}

// 화면에 글자를 넣을 때 특수문자를 안전하게 바꿔주는 도우미
function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// 종에 맞는 이모지 고르기
function petEmoji(species) {
  if (species === '강아지') return '🐶';
  if (species === '고양이') return '🐱';
  return '🐾';
}

// 사진이 있으면 사진, 없으면 이모지를 보여주는 도우미
function petAvatarHtml(pet) {
  if (pet && pet.photo_url) {
    return `<img src="${escapeHtml(pet.photo_url)}" alt="${escapeHtml(pet.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">`;
  }
  return petEmoji(pet ? pet.species : '');
}

// 6-1. 내 반려동물 목록 불러오기
async function loadMyPets() {
  const { data, error } = await supabaseClient
    .from('pets')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    console.error('반려동물 불러오기 실패:', error);
    return [];
  }

  myPets = data || [];

  // 선택된 아이가 없으면 첫 번째 아이를 선택
  if (!currentPet || !myPets.some(p => p.id === currentPet.id)) {
    currentPet = myPets[0] || null;
  }

  renderPetList();
  return myPets;
}

// 6-2. 홈 화면 "내 반려동물" 줄 그리기
function renderPetList() {
  const box = document.getElementById('pet-list');
  if (!box) return;

  const petCards = myPets.map(pet => `
    <div class="pet-card ${currentPet && currentPet.id === pet.id ? 'selected' : ''}" onclick="choosePet(${pet.id})">
      <div class="pet-avatar" style="overflow:hidden;">${petAvatarHtml(pet)}</div>
      <span class="pet-label">${escapeHtml(pet.name)}</span>
    </div>
  `).join('');

  const addCard = `
    <div class="pet-card" onclick="openPetForm(null)" style="border-style:dashed;min-width:72px;">
      <div class="pet-avatar" style="background:transparent;font-size:22px;color:var(--txt-lo);">+</div>
      <span class="pet-label" style="color:var(--txt-lo);">추가</span>
    </div>
  `;

  box.innerHTML = petCards + addCard;
  renderCurrentPet();
}

// 6-3. 홈 화면 "선택된 반려동물 정보" 카드 그리기
function renderCurrentPet() {
  const emojiEl = document.getElementById('pet-emoji-display');
  const nameEl = document.getElementById('pet-name-display');
  const breedEl = document.getElementById('pet-breed-display');
  const detailEl = document.getElementById('pet-detail-display');
  if (!nameEl) return;

  if (!currentPet) {
    if (emojiEl) emojiEl.innerHTML = '🐾';
    nameEl.textContent = '반려동물을 등록해 주세요';
    if (breedEl) breedEl.hidden = true;
    if (detailEl) detailEl.textContent = '눌러서 우리 아이를 등록해요';
    return;
  }

  if (emojiEl) {
    emojiEl.style.overflow = 'hidden';
    emojiEl.innerHTML = petAvatarHtml(currentPet);
  }
  nameEl.textContent = currentPet.name;

  if (breedEl) {
    breedEl.textContent = currentPet.breed || currentPet.species || '';
    breedEl.hidden = !breedEl.textContent;
  }

  const details = [];
  if (currentPet.age_years !== null && currentPet.age_years !== undefined) details.push(`${currentPet.age_years}세`);
  if (currentPet.weight_kg !== null && currentPet.weight_kg !== undefined) details.push(`${currentPet.weight_kg}kg`);
  if (currentPet.disease) details.push(currentPet.disease);
  if (detailEl) detailEl.textContent = details.join(' · ') || '상세 정보 없음';
}

// 6-4. 반려동물 카드 눌렀을 때 선택 바꾸기
function choosePet(petId) {
  currentPet = myPets.find(p => p.id === petId) || null;
  renderPetList();
  if (currentPet) toast(`${currentPet.name}을(를) 선택했어요 🐾`);
}

// 6-5. 반려동물 등록 화면에서 "저장하기" 눌렀을 때
async function savePet() {
  const name = document.getElementById('pet-name-input').value.trim();
  const species = document.getElementById('pet-species-input').value;
  const breed = document.getElementById('pet-breed-input').value.trim();
  const age = document.getElementById('pet-age-input').value;
  const weight = document.getElementById('pet-weight-input').value;
  const disease = document.getElementById('pet-disease-input').value.trim();

  if (!name || !species) {
    toast('이름과 종은 꼭 입력해 주세요 🐾');
    return;
  }

  // 사진을 골랐다면 먼저 Storage에 올리고 주소를 받아옵니다
  let photoUrl = null;
  if (selectedPetPhoto) {
    toast('사진을 올리는 중이에요... ⏳');
    photoUrl = await uploadPetPhoto(selectedPetPhoto);
    if (!photoUrl) return; // 업로드 실패하면 등록 중단
  }

  const petRow = {
    name: name,
    species: species,
    breed: breed || null,
    age_years: age === '' ? null : Number(age),
    weight_kg: weight === '' ? null : Number(weight),
    disease: disease || null
  };

  let result;
  const isEdit = editingPetId !== null;
  const oldPet = isEdit ? myPets.find(p => p.id === editingPetId) : null;

  if (isEdit) {
    // 수정: 새 사진을 골랐을 때만 사진 주소를 바꿈
    if (photoUrl) petRow.photo_url = photoUrl;
    result = await supabaseClient
      .from('pets')
      .update(petRow)
      .eq('id', editingPetId)
      .select()
      .single();
  } else {
    // 등록: user_id는 Supabase가 로그인한 사람 번호로 자동으로 채워줍니다
    petRow.photo_url = photoUrl;
    result = await supabaseClient
      .from('pets')
      .insert([petRow])
      .select()
      .single();
  }

  const { data, error } = result;
  if (error) {
    console.error(isEdit ? '반려동물 수정 실패:' : '반려동물 등록 실패:', error);
    toast(isEdit ? '수정 중 오류가 났어요 😢' : '등록 중 오류가 났어요 😢');
    return;
  }

  // 사진을 바꿨으면 예전 사진은 저장소에서 지움 (실패해도 진행)
  if (isEdit && photoUrl && oldPet && oldPet.photo_url) {
    await removePetPhotoFile(oldPet.photo_url);
  }

  clearPetForm();

  currentPet = data;
  await loadMyPets();
  toast(isEdit ? `${data.name} 정보를 수정했어요 ✨` : `${data.name} 등록 완료! 🐾`);
  go('home');
}

// 6-5-1. 입력칸 비우고 "새로 등록" 상태로 되돌리기
function clearPetForm() {
  ['pet-name-input', 'pet-species-input', 'pet-breed-input', 'pet-age-input', 'pet-weight-input', 'pet-disease-input']
    .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  resetPetPhotoPreview();
  editingPetId = null;
}

// 6-5-2. 반려동물 화면 열기: pet을 주면 "수정", null이면 "새로 등록"
function openPetForm(pet) {
  clearPetForm();

  const screen = document.querySelector('[data-s="profile-add"]');
  const title = screen ? screen.querySelector('.topbar-title') : null;
  const saveBtn = screen ? screen.querySelector('button[onclick="savePet()"]') : null;

  // 삭제 버튼은 처음 한 번만 만들어 저장 버튼 아래에 붙임
  let delBtn = document.getElementById('pet-delete-btn');
  if (!delBtn && saveBtn) {
    delBtn = document.createElement('button');
    delBtn.id = 'pet-delete-btn';
    delBtn.className = 'btn btn-outline';
    delBtn.style.cssText = 'margin-top:8px;color:var(--danger);border-color:rgba(255,59,92,0.25);';
    delBtn.textContent = '이 아이 삭제하기';
    delBtn.onclick = deletePet;
    saveBtn.insertAdjacentElement('afterend', delBtn);
  }

  if (pet) {
    editingPetId = pet.id;
    document.getElementById('pet-name-input').value = pet.name || '';
    document.getElementById('pet-species-input').value = pet.species || '';
    document.getElementById('pet-breed-input').value = pet.breed || '';
    document.getElementById('pet-age-input').value = pet.age_years ?? '';
    document.getElementById('pet-weight-input').value = pet.weight_kg ?? '';
    document.getElementById('pet-disease-input').value = pet.disease || '';
    const preview = document.getElementById('pet-photo-preview');
    if (preview && pet.photo_url) {
      preview.innerHTML = `<img src="${escapeHtml(pet.photo_url)}" alt="${escapeHtml(pet.name)}" style="width:100%;height:100%;object-fit:cover;">`;
    }
    if (title) title.textContent = '반려동물 정보 수정';
    if (saveBtn) saveBtn.textContent = '수정 완료';
    if (delBtn) delBtn.hidden = false;
  } else {
    if (title) title.textContent = '반려동물 등록';
    if (saveBtn) saveBtn.textContent = '저장하기';
    if (delBtn) delBtn.hidden = true;
  }

  go('profile-add');
}

// 6-5-3. 반려동물 삭제 (이 아이의 영수증은 남고 연결만 끊김)
async function deletePet() {
  if (editingPetId === null) return;
  const pet = myPets.find(p => p.id === editingPetId);
  const petName = pet ? pet.name : '이 아이';
  if (!confirm(`${petName}의 정보를 삭제할까요? 되돌릴 수 없어요.`)) return;

  const { error } = await supabaseClient
    .from('pets')
    .delete()
    .eq('id', editingPetId);

  if (error) {
    console.error('반려동물 삭제 실패:', error);
    toast('삭제 중 오류가 났어요 😢');
    return;
  }

  if (pet && pet.photo_url) await removePetPhotoFile(pet.photo_url);

  clearPetForm();
  currentPet = null;
  await loadMyPets();
  toast(`${petName} 정보를 삭제했어요`);

  if (myPets.length === 0) {
    openPetForm(null);
  } else {
    go('home');
  }
}

// 6-5-4. 사진 주소에서 저장소 경로를 뽑아 파일 지우기 (실패해도 앱은 계속 진행)
async function removePetPhotoFile(photoUrl) {
  const marker = '/pet-photos/';
  const idx = String(photoUrl).indexOf(marker);
  if (idx === -1) return;
  const path = decodeURIComponent(photoUrl.slice(idx + marker.length).split('?')[0]);
  const { error } = await supabaseClient.storage.from('pet-photos').remove([path]);
  if (error) console.warn('예전 사진 삭제 건너뜀:', error);
}


// ---------------------------------------------------------
// 6-6. 반려동물 사진: 접근 동의 → 사진 고르기 → 미리보기 → 업로드
// ---------------------------------------------------------
let selectedPetPhoto = null;   // 사용자가 고른 사진 파일

// "사진 추가"를 누르면 먼저 동의를 묻습니다 (한 번 동의하면 다음부터는 바로 열림)
function askPhotoPermission() {
  if (localStorage.getItem('veti_photo_consent') === 'yes') {
    openPhotoPicker();
    return;
  }

  const modal = document.createElement('div');
  modal.id = 'photo-consent-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.48);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px;';
  modal.innerHTML = `
    <div style="background:#fff;width:100%;max-width:330px;border-radius:22px;padding:22px 20px;box-shadow:0 12px 32px rgba(0,0,0,0.18);">
      <div style="font-size:16px;font-weight:800;color:var(--txt-hi);margin-bottom:8px;">📷 사진 접근 허용</div>
      <div style="font-size:12.5px;color:var(--txt-mid);line-height:1.6;margin-bottom:16px;">
        반려동물 프로필 사진을 등록하기 위해 사진에 접근하려고 해요.<br>
        직접 고른 사진 한 장만 사용하며, 다른 사진은 보지 않아요.
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        <button onclick="handlePhotoConsent(true)" style="padding:12px;border-radius:14px;border:none;background:var(--pink);color:#fff;font-size:13px;font-weight:700;cursor:pointer;">허용하고 사진 고르기</button>
        <button onclick="handlePhotoConsent(false)" style="padding:10px;border-radius:14px;border:1px solid var(--line);background:#fff;color:var(--txt-mid);font-size:12px;font-weight:600;cursor:pointer;">허용 안 함</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
}

function handlePhotoConsent(agreed) {
  const modal = document.getElementById('photo-consent-modal');
  if (modal) modal.remove();

  if (!agreed) {
    toast('사진 없이도 등록할 수 있어요 🐾');
    return;
  }
  localStorage.setItem('veti_photo_consent', 'yes');
  openPhotoPicker();
}

// 기기의 사진 선택 창 열기 (여기서부터는 휴대폰/브라우저가 직접 처리)
function openPhotoPicker() {
  const input = document.getElementById('pet-photo-input');
  if (input) input.click();
}

// 사진을 고르면 동그라미 안에 미리보기
function previewPetPhoto(event) {
  // 동료 코드(영수증 사진 처리)가 이 사진을 가져가지 않도록 여기서 멈춤
  event.stopPropagation();

  const file = event.target.files && event.target.files[0];
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    toast('5MB 이하 사진만 올릴 수 있어요');
    event.target.value = '';
    return;
  }

  selectedPetPhoto = file;
  const preview = document.getElementById('pet-photo-preview');
  if (preview) {
    preview.innerHTML = `<img src="${URL.createObjectURL(file)}" alt="미리보기" style="width:100%;height:100%;object-fit:cover;">`;
  }
}

function resetPetPhotoPreview() {
  selectedPetPhoto = null;
  const input = document.getElementById('pet-photo-input');
  if (input) input.value = '';
  const preview = document.getElementById('pet-photo-preview');
  if (preview) preview.innerHTML = '🐾';
}

// Supabase Storage의 pet-photos 통에 "내 번호/시간.확장자" 이름으로 올리기
async function uploadPetPhoto(file) {
  const userId = await getCurrentUserId();
  if (!userId) {
    toast('로그인이 필요해요');
    return null;
  }

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${userId}/${Date.now()}.${ext}`;

  const { error } = await supabaseClient.storage
    .from('pet-photos')
    .upload(path, file);

  if (error) {
    console.error('사진 업로드 실패:', error);
    toast('사진 업로드 중 오류가 났어요 😢');
    return null;
  }

  const { data } = supabaseClient.storage.from('pet-photos').getPublicUrl(path);
  return data.publicUrl;
}


// ---------------------------------------------------------
// 7. 로그인 직후 할 일
//    반려동물이 하나도 없는 신규 유저 → 등록 화면으로
//    이미 등록한 유저 → 홈으로
// ---------------------------------------------------------
async function afterLogin(user) {
  fillMyProfile(user);
  const pets = await loadMyPets();

  // 로그인한 사람의 영수증으로 보관함 다시 불러오기 (post-care.js 함수)
  if (typeof loadReceipts === 'function') loadReceipts();
  if (typeof refreshDbReceiptsCache === 'function') refreshDbReceiptsCache();

  if (pets.length === 0) {
    openPetForm(null);
    toast('반가워요! 먼저 우리 아이를 등록해 주세요 🐾');
  } else {
    go('home');
  }
}


// ---------------------------------------------------------
// 8. 로그인 상태 감시
//    페이지가 열릴 때, 그리고 로그인·로그아웃할 때마다 자동 실행
// ---------------------------------------------------------
let loginHandled = false;

supabaseClient.auth.onAuthStateChange((event, session) => {
  if (session && session.user && !loginHandled) {
    loginHandled = true;
    // 이 감시 함수 안에서 바로 Supabase를 다시 부르면 멈출 수 있어서
    // 아주 잠깐 뒤에 실행되도록 setTimeout을 씁니다
    setTimeout(() => afterLogin(session.user), 0);
  }

  if (event === 'SIGNED_OUT') {
    loginHandled = false;
    myPets = [];
    currentPet = null;
    renderPetList();
  }
});


// ---------------------------------------------------------
// 9. 프로필 저장 (마이페이지 → 프로필 수정 → 저장)
//    이름·전화번호·주소를 로그인 계정 정보(user_metadata)에 저장합니다.
//    index.html의 데모용 saveProfile()을 이 함수가 대신합니다 (이 파일이 나중에 불러와지므로).
// ---------------------------------------------------------
async function saveProfile() {
  const name = (document.getElementById('edit-name')?.value || '').trim();
  const phone = (document.getElementById('edit-phone')?.value || '').trim();
  const address = (document.getElementById('edit-addr')?.value || '').trim();

  if (!name) {
    toast('이름을 입력해 주세요');
    return;
  }

  const { data, error } = await supabaseClient.auth.updateUser({
    data: { nickname: name, phone: phone, address: address }
  });

  if (error) {
    console.error('프로필 저장 실패:', error);
    toast('저장 중 오류가 났어요 😢');
    return;
  }

  fillMyProfile(data.user);
  toast('프로필이 저장되었어요 ✅');
  setTimeout(() => go('mypage'), 1200);
}


// ---------------------------------------------------------
// 10. 화면 버튼 연결 (index.html은 그대로 두고 여기서 연결만 바꿈)
//     · 홈의 "선택된 반려동물" 카드 → 그 아이 수정 화면
//     · 마이페이지 "반려동물 관리" → 선택된 아이 수정 (없으면 등록)
// ---------------------------------------------------------
(function wirePetButtons() {
  const openCurrentPet = () => openPetForm(currentPet || null);

  const nameDisplay = document.getElementById('pet-name-display');
  const homeCard = nameDisplay ? nameDisplay.closest('.card') : null;
  if (homeCard) homeCard.onclick = openCurrentPet;

  document.querySelectorAll('[data-s="mypage"] .menu-row').forEach(row => {
    if (row.textContent.includes('반려동물 관리')) row.onclick = openPetManager;
  });
})();


// ---------------------------------------------------------
// 11. 반려동물 관리 목록 (마이페이지 → 반려동물 관리)
//     등록된 아이 전체를 보여주고, 누르면 수정 화면 / + 누르면 새로 등록
// ---------------------------------------------------------
function openPetManager() {
  closePetManager();
  const rows = myPets.map(pet => `
    <div onclick="closePetManager();openPetForm(myPets.find(p => p.id === ${pet.id}))"
         style="display:flex;align-items:center;gap:12px;padding:12px 4px;border-bottom:1px solid var(--line);cursor:pointer;">
      <div class="pet-avatar" style="overflow:hidden;width:44px;height:44px;flex-shrink:0;">${petAvatarHtml(pet)}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:15px;font-weight:700;color:var(--txt-hi);">${escapeHtml(pet.name)}
          ${currentPet && currentPet.id === pet.id ? '<span style="font-size:11px;color:var(--pink);margin-left:4px;">선택됨</span>' : ''}</div>
        <div style="font-size:12px;color:var(--txt-mid);">${escapeHtml([pet.breed || pet.species, pet.age_years != null ? pet.age_years + '세' : '', pet.weight_kg != null ? pet.weight_kg + 'kg' : ''].filter(Boolean).join(' · '))}</div>
      </div>
      <span style="font-size:13px;color:var(--txt-lo);">수정 ›</span>
    </div>
  `).join('');

  const modal = document.createElement('div');
  modal.id = 'pet-manager-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.48);display:flex;align-items:flex-end;justify-content:center;z-index:9999;';
  modal.onclick = (e) => { if (e.target === modal) closePetManager(); };
  modal.innerHTML = `
    <div style="background:#fff;width:100%;max-width:430px;max-height:75vh;overflow:auto;border-radius:22px 22px 0 0;padding:20px 20px 28px;">
      <div style="display:flex;align-items:center;margin-bottom:8px;">
        <div style="flex:1;font-size:17px;font-weight:800;color:var(--txt-hi);">🐾 반려동물 관리</div>
        <div onclick="closePetManager()" style="font-size:22px;color:var(--txt-lo);cursor:pointer;">×</div>
      </div>
      ${rows || '<div style="padding:20px 0;text-align:center;color:var(--txt-mid);font-size:14px;">아직 등록된 아이가 없어요</div>'}
      <button class="btn btn-pink" style="margin-top:16px;" onclick="closePetManager();openPetForm(null)">+ 새 아이 등록</button>
    </div>
  `;
  document.body.appendChild(modal);
}

function closePetManager() {
  const modal = document.getElementById('pet-manager-modal');
  if (modal) modal.remove();
}
