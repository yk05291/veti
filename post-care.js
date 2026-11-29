// 1. 메모장에 복사해 둔 수퍼베이스 접속 주소와 공개용 키 입력
const SUPABASE_URL = 'https://zpxwebzqrijukerkojqt.supabase.co';
const SUPABASE_ANON_KEY ='sb_publishable_fmdubSF-tUxew2JidCNZmA_Z67vateh';

// 2. 수퍼베이스 클라이언트 생성
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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

  // ③ '방문 이력' 탭(#arch-2)에는 방문 기록만 깔끔하게 그리기
  visitContainer.innerHTML = (!receipts || receipts.length === 0)
    ? `<div class="card" style="text-align:center;color:var(--txt-mid);">아직 병원 방문 이력이 없어요 🏥</div>`
    : receipts.map(item => `
        <div class="receipt-card" onclick="toast('${item.visit_date} ${item.hospital_name} 방문 기록')">
          <div class="card-row">
            <div style="width:40px;height:40px;border-radius:20px;background:var(--bg-3);display:flex;align-items:center;justify-content:center;font-size:18px;">🏥</div>
            <div style="flex:1;">
              <div style="font-size:15px;font-weight:600;color:var(--txt-hi);margin-bottom:2px;">${item.hospital_name}</div>
              <div style="font-size:12px;color:var(--txt-mid);">${item.visit_date.replaceAll('-', '.')} · ${item.pet_name} · ${item.category}</div>
            </div>
          </div>
        </div>
      `).join('');
}

// 4. 병원 예약 확정 시 영수증 자동 저장 함수
async function autoSaveReceipt(hospitalName, amount, category) {
  const today = new Date().toISOString().split('T')[0];

  const { error } = await supabaseClient
    .from('receipts')
    .insert([
      {
        pet_name: '초코',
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
    const fileName = `receipt_${Date.now()}.${fileExt}`;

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
        pet_name: '초코',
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