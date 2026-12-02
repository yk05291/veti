-- =========================================================
-- VETi AI 위험도 판정 기록 테이블 (담당: 이다혜)
-- Supabase → SQL Editor에 통째로 붙여넣고 Run
-- pets_table.sql을 먼저 실행해 둔 상태여야 합니다.
-- =========================================================

-- 1. triage 테이블 만들기
create table public.triage (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid()
              references auth.users (id) on delete cascade,   -- 판정한 사람
  pet_id      bigint references public.pets (id) on delete set null, -- 어떤 반려동물
  symptoms    text[] not null default '{}',   -- 선택한 증상 (예: {vomit,breathing})
  body_parts  text[] not null default '{}',   -- 증상 부위 (예: {전신,복부})
  duration    text,                           -- 증상 발생 시간
  level       smallint not null check (level between 1 and 4), -- 위험도 1(안정)~4(위급)
  reasons     text[] not null default '{}',   -- 판정 근거
  actions     text[] not null default '{}',   -- 즉시 대처법
  source      text not null default 'rule',   -- 'rule'(규칙) 또는 'ai'
  rule_level  smallint,                       -- 문진(규칙) 기준 단계
  ai_level    smallint,                       -- AI 판정 단계 (AI를 못 쓴 경우 비어 있음)
  video_findings text,                        -- AI가 영상에서 본 내용
  created_at  timestamptz not null default now()
);

-- 2. RLS 켜기
alter table public.triage enable row level security;

-- 3. 규칙: 내 판정 기록만 보기/등록/삭제
create policy "내 판정 기록만 보기" on public.triage
  for select to authenticated using (auth.uid() = user_id);

create policy "내 판정 기록만 등록" on public.triage
  for insert to authenticated with check (auth.uid() = user_id);

create policy "내 판정 기록만 삭제" on public.triage
  for delete to authenticated using (auth.uid() = user_id);

-- 4. 로그인한 사용자에게 권한 주기
grant select, insert, delete on public.triage to authenticated;
grant usage on sequence public.triage_id_seq to authenticated;
