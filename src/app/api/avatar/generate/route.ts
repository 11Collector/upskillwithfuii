import { NextResponse } from "next/server";
import { verifyAuthToken, isAuthError } from "@/lib/auth-middleware";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(req: Request) {
  const authResult = await verifyAuthToken(req);
  if (isAuthError(authResult)) return authResult;

  const rateLimit = checkRateLimit(`avatar-generate:${authResult.uid}`, 2, 60 * 60 * 1000);
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: "ทดลองสร้างได้ 2 ครั้งต่อชั่วโมง ลองใหม่อีกครั้งภายหลังนะครับ" }, { status: 429 });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "ยังไม่ได้เชื่อมต่อ AI สร้างภาพในเครื่องนี้ ต้องตั้งค่า OPENAI_API_KEY ก่อน" }, { status: 503 });
  }

  try {
    const formData = await req.formData();
    const photo = formData.get("photo");
    if (!(photo instanceof File)) {
      return NextResponse.json({ error: "กรุณาเลือกรูปภาพก่อนครับ" }, { status: 400 });
    }
    if (!ACCEPTED_TYPES.has(photo.type)) {
      return NextResponse.json({ error: "รองรับไฟล์ JPG, PNG หรือ WebP เท่านั้น" }, { status: 400 });
    }
    if (photo.size === 0 || photo.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "รูปต้องมีขนาดไม่เกิน 5 MB" }, { status: 400 });
    }

    const upstreamData = new FormData();
    upstreamData.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst");
    upstreamData.append("image[]", photo, photo.name);
    upstreamData.append("prompt", "Use the supplied portrait as the identity reference. Create one full-body pixel-art game avatar of the same person, preserving recognizable facial features, hairstyle, glasses if present, skin tone, body shape, and gender presentation. Match a polished modern indie-game pixel-art style with clean crisp pixel edges and a friendly confident expression. Dress the character in a simple base Rookie outfit inspired by the app: a plain white top, gray trousers, sneakers, and a small dark crossbody bag. Adapt the outfit naturally to the person's gender presentation and overall appearance; keep it modest and everyday, with no logos, no text, no special costume, and no accessories that obscure the face. Center the complete character with comfortable transparent padding around the head, hands, and shoes. Transparent background. One character only.");
    upstreamData.append("size", "1024x1536");
    upstreamData.append("quality", "medium");
    upstreamData.append("output_format", "png");
    upstreamData.append("background", "transparent");

    const response = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: upstreamData,
      signal: AbortSignal.timeout(110_000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const providerCode = typeof result?.error?.code === "string" ? result.error.code : "";
      const providerType = typeof result?.error?.type === "string" ? result.error.type : "";
      console.warn("[avatar] Image generation request rejected", response.status, providerCode || providerType || "unknown");
      if (response.status === 429) {
        const detail = providerCode || providerType;
        const isTemporaryRateLimit = detail === "rate_limit_exceeded";
        const isQuotaLimit = [
          "insufficient_quota",
          "credit_balance_exhausted",
          "organization_usage_limit_exceeded",
          "organization_spend_limit_exceeded",
          "project_spend_limit_exceeded",
        ].includes(detail);
        const message = isTemporaryRateLimit
          ? "ถึงขีดจำกัดการเรียก API ชั่วคราว รอสักครู่แล้วค่อยลองใหม่ครับ"
          : isQuotaLimit
            ? "เครดิตหรือวงเงิน API ไม่พอ ตรวจ Billing และ Limits ของ OpenAI API ก่อนลองใหม่ครับ"
            : "OpenAI จำกัดการเรียก API (429) ตรวจ Billing, Limits หรือรอสักครู่ก่อนลองใหม่ครับ";
        return NextResponse.json({ error: message, code: /^[a-z0-9_]+$/.test(detail) ? detail : undefined }, { status: 429 });
      }
      return NextResponse.json({ error: "ระบบสร้างภาพตอบกลับไม่สำเร็จ ลองใหม่อีกครั้งภายหลังนะครับ" }, { status: 502 });
    }

    const image = result?.data?.[0]?.b64_json;
    if (typeof image !== "string" || !image) {
      return NextResponse.json({ error: "ระบบไม่ได้ส่งภาพอวาตาร์กลับมา ลองใหม่อีกครั้งนะครับ" }, { status: 502 });
    }
    return NextResponse.json({ image });
  } catch (error) {
    console.error("[avatar] Image generation request failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "เชื่อมต่อระบบสร้างภาพไม่สำเร็จ ลองใหม่อีกครั้งนะครับ" }, { status: 502 });
  }
}
