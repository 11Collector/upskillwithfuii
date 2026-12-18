import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { verifyAuthToken, isAuthError } from "@/lib/auth-middleware";
import { hasLifetimeEbookAccess } from "@/lib/pro-access";

export async function GET(req: Request) {
  const authResult = await verifyAuthToken(req);
  if (isAuthError(authResult)) return authResult;
  try {
    const userDoc = await adminDb.collection("users").doc(authResult.uid).get();
    const userData = userDoc.data();
    const isLifetime = hasLifetimeEbookAccess(userData);
    return NextResponse.json({
      hasAccess: userData?.ebookPurchased === true || isLifetime,
      accessType: isLifetime ? "lifetime" : userData?.ebookPurchased === true ? "purchase" : null,
    });
  } catch (error) {
    console.error("E-book access lookup failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "ตรวจสอบสิทธิ์ไม่สำเร็จ" }, { status: 500 });
  }
}
