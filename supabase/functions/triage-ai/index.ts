// =========================================================
// VETi AI 위험도 판정 Edge Function (담당: 이다혜)
// 앱(브라우저) → 이 함수 → Google Gemini(비전 모델) → 위험도 1(안정)~4(위급) + 근거 + 대처법
// API 키는 Supabase Secrets의 GEMINI_API_KEY에만 저장합니다 (브라우저에 절대 두지 않기).
// 모델을 바꾸고 싶으면 Secrets에 GEMINI_MODEL을 추가하세요 (기본: gemini-3.5-flash-lite).
// (예전 Claude 버전은 backup/triage-ai-claude.ts)
// =========================================================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_FRAMES = 8;

const SYSTEM_PROMPT = `너는 반려동물 응급 트리아지(위험도 분류)를 돕는 보조 도구야. 보호자가 병원에 가기 전에 얼마나 서둘러야 하는지 판단하는 것이 목적이고, 진단이나 처방을 하지는 않아.

입력으로 보호자가 체크한 부위별 문진 답, 증상 지속 시간, 반려동물 정보, 그리고 증상 영상에서 뽑은 장면 사진(있을 때)이 주어져.
사진에서는 자세(옆으로 누움, 웅크림, 머리 기울임), 호흡(입 벌림, 배의 큰 움직임), 잇몸·혀 색, 출혈·상처·부기, 다리 사용 여부, 경련으로 보이는 움직임을 살펴봐.

위험도 기준 (숫자가 클수록 위험):
4 = 위급: 지금 바로 응급실 (호흡 곤란, 경련, 의식 저하, 복부 팽만+헛구역질, 많은 출혈, 독성물질 섭취 등)
3 = 주의: 1~2시간 안에 병원 방문
2 = 관찰 필요: 오늘 안에 진료
1 = 안정: 집에서 관찰 가능

규칙:
- 확신이 없으면 더 위급한 쪽으로 판단해.
- 사진이 흐리거나 증상과 관련 없어 보이면 video_findings에 그렇게 쓰고, 문진 답을 기준으로 판단해.
- reasons와 actions는 보호자가 바로 이해할 수 있는 짧은 한국어 문장으로, 각각 2~4개.
- actions는 가정에서 안전하게 할 수 있는 응급 대처만 적고, 약 이름이나 용량은 쓰지 마.`;

// Gemini 응답 형식(JSON) 지정
const RESULT_SCHEMA = {
  type: "OBJECT",
  properties: {
    level: { type: "STRING", enum: ["1", "2", "3", "4"] },
    video_findings: { type: "STRING" },
    reasons: { type: "ARRAY", items: { type: "STRING" } },
    actions: { type: "ARRAY", items: { type: "STRING" } },
    confidence: { type: "STRING", enum: ["low", "medium", "high"] },
  },
  required: ["level", "video_findings", "reasons", "actions", "confidence"],
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST만 지원해요" }, 405);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "GEMINI_API_KEY가 설정되지 않았어요" }, 500);
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";

  let input: {
    symptoms?: { label: string; area: string }[];
    duration?: string;
    pet?: Record<string, unknown> | null;
    frames?: string[];
    ruleLevel?: number;
    task?: string;
    image?: string;
  };
  try {
    input = await req.json();
  } catch {
    return json({ error: "요청 형식이 잘못됐어요" }, 400);
  }

  // 영수증 OCR 요청이면 따로 처리
  if (input.task === "receipt") return await readReceipt(input.image || "", apiKey, model);

  // 장면 사진: "data:image/jpeg;base64,...." → base64 부분만
  const frames = (input.frames || []).slice(0, MAX_FRAMES)
    .map((f) => {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(f || "");
      return m ? { mime_type: m[1], data: m[2] } : null;
    })
    .filter((f): f is { mime_type: string; data: string } => f !== null);

  const pet = input.pet || {};
  const symptomText = (input.symptoms || []).length
    ? (input.symptoms || []).map((s) => `- [${s.area}] ${s.label}`).join("\n")
    : "- 체크한 증상 없음";

  const userText = `반려동물: ${pet.species ?? "알 수 없음"}${pet.breed ? ` (${pet.breed})` : ""}, 나이 ${pet.age_years ?? "?"}세, 체중 ${pet.weight_kg ?? "?"}kg, 기저질환: ${pet.disease || "없음"}
증상 지속 시간: ${input.duration || "알 수 없음"}
보호자가 체크한 문진:
${symptomText}
영상 장면: ${frames.length ? `${frames.length}장 (시간 순서)` : "없음"}

위 정보로 위험도를 판단해 줘.`;

  const payload = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{
      role: "user",
      parts: [
        ...frames.map((f) => ({ inline_data: { mime_type: f.mime_type, data: f.data } })),
        { text: userText },
      ],
    }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema: RESULT_SCHEMA,
    },
  };

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(payload),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      console.error("Gemini 오류", res.status, JSON.stringify(data));
      if (res.status === 429) return json({ error: "AI 무료 사용량을 넘었어요. 잠시 후 다시 시도해 주세요" }, 429);
      return json({ error: `AI 호출 오류 (${res.status})`, detail: data?.error?.message }, 502);
    }

    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    if (!text) {
      console.error("Gemini 빈 응답", JSON.stringify(data));
      return json({ error: "AI 응답이 비어 있어요", detail: data?.promptFeedback?.blockReason }, 502);
    }

    const result = JSON.parse(text);
    return json({
      level: Number(result.level),
      video_findings: result.video_findings,
      reasons: result.reasons,
      actions: result.actions,
      confidence: result.confidence,
      model,
      frames_used: frames.length,
    });
  } catch (err) {
    console.error("triage-ai 실패", err);
    return json({ error: "AI 판정 중 오류가 났어요" }, 500);
  }
});


// =========================================================
// 영수증 OCR: 사진 → 병원명, 방문 날짜, 결제 금액, 진료 분야
// 앱에서 { task: "receipt", image: "data:image/jpeg;base64,..." } 로 부릅니다.
// =========================================================
const RECEIPT_SCHEMA = {
  type: "OBJECT",
  properties: {
    is_receipt: { type: "BOOLEAN" },
    hospital_name: { type: "STRING" },
    visit_date: { type: "STRING" },
    total_amount: { type: "INTEGER" },
    category: { type: "STRING", enum: ["소화기", "신경계", "외상/골절", "피부/귀", "기타 진료"] },
    items: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["is_receipt", "hospital_name", "visit_date", "total_amount", "category", "items"],
};

const RECEIPT_PROMPT = `동물병원 영수증 사진에서 정보를 읽어 JSON으로 돌려줘.
- is_receipt: 동물병원 영수증(또는 진료비 내역서)이면 true, 아니면 false
- hospital_name: 병원 이름 그대로 (모르면 빈 문자열)
- visit_date: 진료/결제 날짜를 YYYY-MM-DD 형식으로 (모르면 빈 문자열)
- total_amount: 최종 결제 금액(합계) 원 단위 정수 (모르면 0)
- category: 진료 항목을 보고 소화기 / 신경계 / 외상/골절 / 피부/귀 / 기타 진료 중 하나
- items: 주요 진료·처치 항목 이름 최대 5개
글자가 흐리면 추측하지 말고 비워 둬.`;

async function readReceipt(image: string, apiKey: string, model: string) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image);
  if (!m) return json({ error: "영수증 사진 형식이 잘못됐어요" }, 400);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inline_data: { mime_type: m[1], data: m[2] } }, { text: RECEIPT_PROMPT }] }],
          generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: RECEIPT_SCHEMA },
        }),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      console.error("Gemini 영수증 오류", res.status, JSON.stringify(data));
      return json({ error: `AI 호출 오류 (${res.status})`, detail: data?.error?.message }, res.status === 429 ? 429 : 502);
    }
    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    if (!text) return json({ error: "AI 응답이 비어 있어요" }, 502);
    return json(JSON.parse(text));
  } catch (err) {
    console.error("영수증 OCR 실패", err);
    return json({ error: "영수증 읽기 중 오류가 났어요" }, 500);
  }
}
