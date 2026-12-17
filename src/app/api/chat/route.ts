import { NextResponse, type NextRequest } from "next/server";
import { answerChat } from "@/lib/agent";
import { parseChatInput, RateLimiter } from "@/lib/chat";
import { llmConfigured, LlmUnavailableError } from "@/lib/deepseek";

export const dynamic = "force-dynamic";

// Each chat message costs two model calls, so limit how often one visitor can ask.
const limiter = new RateLimiter(20, 10 * 60 * 1000);

function clientKey(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  if (!llmConfigured()) {
    console.error("[api/chat] DEEPSEEK_API_KEY is not set");
    return NextResponse.json({ error: "Trợ lý chưa được cấu hình. Vui lòng thử lại sau." }, { status: 503 });
  }
  if (!limiter.allow(clientKey(req))) {
    return NextResponse.json({ error: "Bạn hỏi hơi nhanh, đợi vài phút rồi thử lại nhé." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  }
  const input = parseChatInput(body);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });

  try {
    return NextResponse.json(await answerChat(input.messages, input.center));
  } catch (err) {
    console.error("[api/chat]", err);
    const message =
      err instanceof LlmUnavailableError || (err instanceof Error && err.name === "TimeoutError")
        ? "Trợ lý đang bận hoặc mất kết nối. Bạn thử lại sau ít phút nhé."
        : "Có lỗi khi tìm quán. Bạn thử lại nhé.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
