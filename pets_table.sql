-- =========================================================
-- VETi 반려동물 테이블 (담당: 이다혜)
-- Supabase → SQL Editor에 통째로 붙여넣고 Run
-- =========================================================

-- 1. pets 테이블 만들기
create table public.pets (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid()
              references auth.users (id) on delete cascade,  -- 주인(로그인한 사람) 번호
  name        text not null,          -- 이름
  species     text not null,          -- 종: 강아지 / 고양이 / 기타
  breed       text,                   -- 품종
  age_years   integer,                -- 나이(세)
  weight_kg   numeric(5, 2),          -- 체중(kg)
  disease     text,                   -- 기저질환
  created_at  timestamptz not null default now()
);

-- 2. RLS(행 단위 보안) 켜기 → 이걸 켜면 규칙에 맞는 줄만 보임
alter table public.pets enable row level security;

-- 3. 규칙: 주인 번호가 로그인한 사람과 같을 때만 보기/등록/수정/삭제 가능
create policy "내 반려동물만 보기" on public.pets
  for select to authenticated using (auth.uid() = user_id);

create policy "내 반려동물만 등록" on public.pets
  for insert to authenticated with check (auth.uid() = user_id);

create policy "내 반려동물만 수정" on public.pets
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "내 반려동물만 삭제" on public.pets
  for delete to authenticated using (auth.uid() = user_id);

-- 4. 로그인한 사용자에게 pets 표 사용 권한 주기 (403 오류 해결)
grant select, insert, update, delete on public.pets to authenticated;
grant usage on sequence public.pets_id_seq to authenticated;
