-- =========================================================
-- VETi 반려동물 사진 저장 설정 (담당: 이다혜)
-- pets_table.sql을 먼저 실행한 뒤, 이 파일을 SQL Editor에서 Run
-- =========================================================

-- 1. pets 표에 사진 주소 칸 추가
alter table public.pets add column photo_url text;

-- 2. 사진을 담을 저장 통(bucket) 만들기
insert into storage.buckets (id, name, public)
values ('pet-photos', 'pet-photos', true);

-- 3. 규칙: 각자 "내 번호" 폴더에만 사진을 올리고 고치고 지울 수 있음
create policy "내 폴더에만 사진 올리기" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pet-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "내 사진만 수정" on storage.objects
  for update to authenticated
  using (bucket_id = 'pet-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "내 사진만 삭제" on storage.objects
  for delete to authenticated
  using (bucket_id = 'pet-photos' and (storage.foldername(name))[1] = auth.uid()::text);
