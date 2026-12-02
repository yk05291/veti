// =========================================================
// VETi AI 위험도 판정 Edge Function (담당: 이다혜)
// 앱(브라우저) → 이 함수 → Claude(비전 LLM) → 위험도 1(안정)~4(위급) + 근거 + 대처법
// API 키는 Supabase Secrets의 ANTHROPIC_API_KEY에만 저장합니다 (브라우저에 절대 두지 않기).
//
// 배포:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
//        supabase functions deploy triage-ai
// =========================================================
import Anthropic from "npm:@anthropic-ai/sdk";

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

const RESULT_SCHEMA = {
  type: "object",
  properties: {
    level: { type: "string", enum: ["1", "2", "3", "4"] },
    video_findings: { type: "string" },
    reasons: { type: "array", items: { type: "string" } },
    actions: { type: "array", items: { type: "string" } },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
  },
  required: ["level", "video_findings", "reasons", "actions", "confidence"],
  additionalProperties: false,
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

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "ANTHROPIC_API_KEY가 설정되지 않았어요" }, 500);

  let input: {
    symptoms?: { label: string; area: string }[];
    duration?: string;
    pet?: Record<string, unknown> | null;
    frames?: string[];
    ruleLevel?: number;
  };
  try {
    input = await req.json();
  } catch {
    return json({ error: "요청 형식이 잘못됐어요" }, 400);
  }

  // 장면 사진: "data:image/jpeg;base64,...." → base64 부분만
  const frames = (input.frames || []).slice(0, MAX_FRAMES)
    .map((f) => {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(f || "");
      return m ? { media_type: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] } : null;
    })
    .filter((f): f is { media_type: "image/jpeg" | "image/png" | "image/webp"; data: string } => f !== null);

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

  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...frames.map((f) => ({
      type: "image" as const,
      source: { type: "base64" as const, media_type: f.media_type, data: f.data },
    })),
    { type: "text", text: userText },
  ];

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM_PROMPT,
      output_config: {
        effort: "low", // 응급 상황이라 빠른 응답 우선
        format: { type: "json_schema", schema: RESULT_SCHEMA },
      },
      messages: [{ role: "user", content }],
    });

    if (response.stop_reason === "refusal") {
      return json({ error: "AI가 이 요청을 판정하지 못했어요" }, 502);
    }
    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") return json({ error: "AI 응답이 비어 있어요" }, 502);

    const result = JSON.parse(textBlock.text);
    return json({
      level: Number(result.level),
      video_findings: result.video_findings,
      reasons: result.reasons,
      actions: result.actions,
      confidence: result.confidence,
      model: response.model,
      frames_used: frames.length,
    });
  } catch (err) {
    console.error("triage-ai 실패", err);
    if (err instanceof Anthropic.RateLimitError) return json({ error: "AI 요청이 많아요. 잠시 후 다시 시도해 주세요" }, 429);
    if (err instanceof Anthropic.APIError) return json({ error: `AI 호출 오류 (${err.status})` }, 502);
    return json({ error: "AI 판정 중 오류가 났어요" }, 500);
  }
});
