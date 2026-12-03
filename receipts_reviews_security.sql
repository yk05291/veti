-- =========================================================
-- VETi 영수증 · 병원 리뷰 보안 설정 (담당: 이다혜)
-- pets_table.sql 을 먼저 실행한 뒤, 이 파일을 SQL Editor에 통째로 붙여넣고 Run
-- 여러 번 실행해도 안전하게 만들었어요.
--
-- 바뀌는 것
--  · receipts        : 주인 번호(user_id) + 어느 아이 영수증인지(pet_id) 칸 추가,
--                      내 영수증만 보기/등록/수정/삭제 가능
--  · hospital_reviews: 작성자 번호(user_id) 칸 추가,
--                      리뷰 읽기는 누구나 / 쓰기·수정·삭제는 내 리뷰만
--  · 예상 진료비 계산용 통계 함수 receipt_fee_stats()
--      → 다른 사람 영수증은 못 보지만, 병원명·진료 분류·금액만 익명으로 모아 볼 수 있음
--  · receipt-images 사진 통: 각자 "내 번호" 폴더에만 올리고 고치고 지울 수 있음
-- =========================================================


-- ---------------------------------------------------------
-- 1. receipts (영수증)
-- ---------------------------------------------------------
-- 1-1. 칸 추가: 새로 저장되는 영수증은 로그인한 사람 번호가 자동으로 들어감
alter table public.receipts
  add column if not exists user_id uuid default auth.uid()
      references auth.users (id) on delete cascade;

-- 1-2. 어느 반려동물 영수증인지 (반려동물을 지우면 영수증은 남고 연결만 끊김)
alter table public.receipts
  add column if not exists pet_id bigint
      references public.pets (id) on delete set null;

-- 1-3. RLS 켜기
alter table public.receipts enable row level security;

-- 1-4. 예전에 만들어 둔 규칙(예: "누구나 전부 허용")이 남아 있으면 보안이 뚫리므로 모두 지우고 새로 만듦
do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'receipts'
  loop
    execute format('drop policy %I on public.receipts', p.policyname);
  end loop;
end $$;

create policy "내 영수증만 보기" on public.receipts
  for select to authenticated using (auth.uid() = user_id);

create policy "내 영수증만 등록" on public.receipts
  for insert to authenticated with check (auth.uid() = user_id);

create policy "내 영수증만 수정" on public.receipts
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "내 영수증만 삭제" on public.receipts
  for delete to authenticated using (auth.uid() = user_id);


-- ---------------------------------------------------------
-- 2. hospital_reviews (병원 리뷰)
-- ---------------------------------------------------------
alter table public.hospital_reviews
  add column if not exists user_id uuid default auth.uid()
      references auth.users (id) on delete cascade;

alter table public.hospital_reviews enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
           where schemaname = 'public' and tablename = 'hospital_reviews'
  loop
    execute format('drop policy %I on public.hospital_reviews', p.policyname);
  end loop;
end $$;

-- 리뷰는 병원 상세 화면에서 모두가 봐야 하므로 읽기는 전체 공개
create policy "리뷰는 누구나 보기" on public.hospital_reviews
  for select to anon, authenticated using (true);

create policy "내 리뷰만 등록" on public.hospital_reviews
  for insert to authenticated with check (auth.uid() = user_id);

create policy "내 리뷰만 수정" on public.hospital_reviews
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "내 리뷰만 삭제" on public.hospital_reviews
  for delete to authenticated using (auth.uid() = user_id);


-- ---------------------------------------------------------
-- 3. 예상 진료비 통계 함수
--    병원 상세의 "예상 진료비" 카드가 모든 보호자의 영수증 금액을 참고하던 기능 유지용.
--    누가 냈는지·사진·날짜는 빼고 병원명, 진료 분류, 금액만 돌려줌.
-- ---------------------------------------------------------
create or replace function public.receipt_fee_stats()
returns table (hospital_name text, category text, amount numeric)
language sql
stable
security definer
set search_path = public
as $$
  select r.hospital_name::text, r.category::text, r.amount::numeric
  from public.receipts r
  where r.amount is not null;
$$;

grant execute on function public.receipt_fee_stats() to anon, authenticated;


-- ---------------------------------------------------------
-- 4. receipt-images 사진 통: "내 번호" 폴더에만 올리기/수정/삭제
--    (앞으로 올리는 영수증 사진은 post-care.js에서 "내 번호/파일명"으로 저장됨)
-- ---------------------------------------------------------
drop policy if exists "영수증 사진 내 폴더에만 올리기" on storage.objects;
drop policy if exists "영수증 사진 내 것만 수정" on storage.objects;
drop policy if exists "영수증 사진 내 것만 삭제" on storage.objects;

create policy "영수증 사진 내 폴더에만 올리기" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipt-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "영수증 사진 내 것만 수정" on storage.objects
  for update to authenticated
  using (bucket_id = 'receipt-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "영수증 사진 내 것만 삭제" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipt-images' and (storage.foldername(name))[1] = auth.uid()::text);


-- ---------------------------------------------------------
-- 5. (선택) 이미 저장돼 있던 영수증·리뷰를 내 계정으로 옮기기
--    위 설정 후, 예전 데이터는 주인 번호가 비어 있어서 보관함에 안 보이고 리뷰는 삭제가 안 돼요.
--    테스트 데이터라면 그냥 두거나 지워도 되고, 내 것으로 살리려면
--    Authentication → Users 에서 내 User UID를 복사해 아래 '여기에-내-UID' 자리에 넣고
--    앞의 "--" 를 지운 뒤 실행하세요.
-- ---------------------------------------------------------
-- update public.receipts         set user_id = '여기에-내-UID' where user_id is null;
-- update public.hospital_reviews set user_id = '여기에-내-UID' where user_id is null;


-- ---------------------------------------------------------
-- 6. (확인용) receipt-images 통에 예전에 만든 "누구나 올리기" 같은 규칙이 남아 있는지 보기
--    결과에 receipt-images 관련 규칙이 위 3개 말고 더 있으면 알려 주세요.
-- ---------------------------------------------------------
-- select policyname, cmd, roles, qual, with_check
-- from pg_policies where schemaname = 'storage' and tablename = 'objects';
