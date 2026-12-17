import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";

export async function GET() {
  try {
    const result = await adminDb
      .collection("users")
      .where("ebookStripeSessionId", ">=", "cs_live_")
      .where("ebookStripeSessionId", "<=", "cs_live_\uf8ff")
      .count()
      .get();

    return NextResponse.json(
      { count: result.data().count },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" } }
    );
  } catch (error) {
    console.error("E-book owner count lookup failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "ตรวจสอบยอดผู้ซื้อไม่สำเร็จ" }, { status: 503 });
  }
}
