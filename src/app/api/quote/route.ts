import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAuthToken, isAuthError } from '@/lib/auth-middleware';
import { checkRateLimit } from '@/lib/rate-limit';
import { logAiCall } from '@/lib/ai-logger';
import { adminDb } from '@/lib/firebase-admin';
import { hasEbookProBonus } from '@/lib/pro-access';

const QuoteSchema = z.object({
  prompt: z.string().min(1).max(100000),
  type: z.string().optional(),
});

export async function POST(req: Request) {
  const authResult = await verifyAuthToken(req);
  const uid = isAuthError(authResult)
    ? (req.headers.get("x-forwarded-for") ?? "guest")
    : authResult.uid;

  const body = await req.json().catch(() => null);
  const parsed = QuoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const { prompt, type } = parsed.data;

  const isSecondBrainScan = type?.startsWith("second_brain_scan") ?? false;
  if (isSecondBrainScan && isAuthError(authResult)) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนใช้ AI Brain Scan" }, { status: 401 });
  }
  const rl = checkRateLimit(`quote:${uid}`, isSecondBrainScan ? 60 : 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } });
  }

  // Check Daily Quota for Free Tier (authenticated users only)
  let pendingQuotaUpdate: { userRef: any; todayKey: string; currentCount: number } | null = null;
  const isExemptFromDailyLimit = ['wheel', 'second_brain', 'second_brain_scan'].some((allowedType) =>
    type === allowedType || (allowedType === 'second_brain_scan' && isSecondBrainScan)
  );
  if (!isAuthError(authResult) && !isExemptFromDailyLimit) {
    const userRef = adminDb.collection("users").doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};

    const subscriptionStatus = userData.subscriptionStatus || userData.subscription_status || "";
    const subscriptionTier = userData.subscriptionTier || userData.subscription_tier || "";
    const isProMember =
      userData.role === "premium" ||
      subscriptionTier === "pro" ||
      ["active", "trialing"].includes(subscriptionStatus) ||
      Boolean(userData.isLifetimeMember) ||
      hasEbookProBonus(userData);

    if (!isProMember) {
      const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
      const currentDay = userData.quoteDailyDate || "";
      const currentCount = currentDay === todayKey ? Number(userData.quoteDailyCount || 0) : 0;

      if (currentCount >= 1) {
        return NextResponse.json({ error: "คุณใช้โควตาสร้างคำคมฟรีครบ 1 ครั้งในวันนี้แล้ว อัปเกรดเป็น PRO เพื่อสุ่มสร้างได้ไม่จำกัดครับ" }, { status: 403 });
      }

      pendingQuotaUpdate = { userRef, todayKey, currentCount };
    }
  }

  try {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.DEEPSEEK_API_KEY}`
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
        ...(isSecondBrainScan ? { response_format: { type: "json_object" } } : {}),
        messages: [
          // ปรับ System ให้เป็นที่ปรึกษาที่ฉลาดและอบอุ่น ตามสไตล์ที่คุณฟุ้ยต้องการ
          { 
            role: "system", 
            content: type === "second_brain_scan_summarize"
              ? "คุณคือ AI ผู้ช่วยสรุปโน้ตเพื่อเตรียมสแกนสมอง ผู้ใช้ส่งรายการ segments ของโน้ต โดยแต่ละรายการมี id, part, title, category และ text\n\nสรุปใจความของแต่ละ segment อย่างแม่นยำและสั้น ไม่เติมข้อมูลที่ไม่มี ห้ามใส่เครื่องหมายอัญประกาศคู่ใน summary หรือ keywords ให้คง id และ part ตามต้นฉบับทุกตัว และเลือก keywords 3-6 คำที่สื่อแนวคิดหลัก\n\nตอบเป็น JSON Object เท่านั้น รูปแบบ: {\"summaries\":[{\"id\":\"id ต้นฉบับ\",\"part\":0,\"summary\":\"ใจความสำคัญ\",\"keywords\":[\"คำสำคัญ\"]}]} ต้องตอบกลับให้ครบทุก segment ที่ได้รับ"
              : isSecondBrainScan
              ? "คุณคือ AI ผู้ช่วยสแกนระบบความคิด ทำหน้าที่วิเคราะห์ความเชื่อมโยงเชิงแนวคิดซ่อนเร้นระหว่างหัวข้อและเนื้อหาของโน้ตต่างๆ\n\nตอบกลับในรูปแบบ JSON Object เท่านั้น มีโครงสร้างดังนี้:\n{\n  \"connections\": [\n    {\n      \"source\": \"[ID ของโน้ต A]\",\n      \"target\": \"[ID ของโน้ต B]\",\n      \"score\": 85,\n      \"reason\": \"[คำอธิบายจุดเชื่อมโยงซ่อนเร้น 1 ประโยค ห้ามใช้เครื่องหมายอัญประกาศคู่ซ้ำในข้อความ]\"\n    }\n  ]\n}\nพิจารณาคู่โน้ตทั้งหมดที่ได้รับ เลือกเฉพาะความเชื่อมโยงเชิงแนวคิดที่มีนัยสำคัญจริง คะแนน 75-100 และคืนได้ไม่เกิน 40 คู่ที่มีคะแนนสูงสุด เพื่อให้ JSON สมบูรณ์ หากไม่พบความเชื่อมโยงให้ส่ง connections เป็น Array ว่าง ห้ามสร้างหรือแก้ไข id เอง"
              : type === "second_brain"
                ? "คุณคือ 'พี่ฟุ้ย' ที่ปรึกษาแนว Humble Expert (พี่ชายที่เก่งกว่าเล่าให้ฟัง) พูดจาเป็นกันเอง ตรงประเด็น ใช้ตรรกะความจริง (Reality Check) และให้คำแนะนำกับ Action Plan ที่สั้น กระชับ ตรงประเด็นมากๆ (ห้ามเขียนข้อความยาวเฟื้อย แต่ละข้อของ Action Plan ห้ามยาวเกิน 1 ประโยคสั้นๆ) และห้ามใช้คำลงท้ายแบบผู้หญิงหรืออ่อนหวาน เช่น 'คะ', 'ค่ะ', 'นะ', 'นะคะ' โดยเด็ดขาด"
                : "คุณคือที่ปรึกษาและ Life Coach ที่เชี่ยวชาญการวิเคราะห์ศักยภาพมนุษย์ พูดจาเป็นกันเอง อบอุ่น และให้คำแนะนำที่นำไปใช้ได้จริง"
          },
          { role: "user", content: prompt }
        ],
        stream: false,
        temperature: type ? 0.4 : 0.7,
        max_tokens: type === "wheel" ? 2500 : type === "second_brain_scan_summarize" ? 3000 : isSecondBrainScan ? 2500 : type === "second_brain" ? 1000 : 1200
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      return NextResponse.json({ error: errorData.error?.message || "DeepSeek API Error" }, { status: response.status });
    }

    const data = await response.json();
    const generatedQuote = data.choices[0]?.message?.content?.trim() || "";

    if (!generatedQuote) {
      return NextResponse.json({ error: "AI ส่งข้อมูลมาว่างเปล่า" }, { status: 500 });
    }

    if (pendingQuotaUpdate) {
      await pendingQuotaUpdate.userRef.set({
        quoteDailyDate: pendingQuotaUpdate.todayKey,
        quoteDailyCount: pendingQuotaUpdate.currentCount + 1
      }, { merge: true }).catch(() => {});
    }

    logAiCall(uid, "quote_generation").catch(() => {});

    return NextResponse.json({ quote: generatedQuote });

  } catch (error: any) {
    console.error("DeepSeek Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
