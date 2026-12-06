import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (value && typeof value === "object" && "toDate" in value) {
    const toTimestampDate = (value as { toDate?: () => Date }).toDate;
    if (typeof toTimestampDate === "function") {
      const date = toTimestampDate();
      return date instanceof Date ? date : null;
    }
  }
  return null;
}

function addOneCalendarMonth(date: Date) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export async function grantEbookProMonth(userId: string, sessionId: string) {
  const userRef = adminDb.collection("users").doc(userId);
  const grantRef = userRef.collection("ebookProBonusGrants").doc(sessionId);

  return adminDb.runTransaction(async (transaction) => {
    const [userSnapshot, grantSnapshot] = await Promise.all([
      transaction.get(userRef),
      transaction.get(grantRef),
    ]);

    const userData = userSnapshot.data() || {};
    const bonusUntil = toDate(userData.ebookProBonusUntil);
    const currentPeriodEnd = toDate(userData.currentPeriodEnd);
    const now = new Date();

    if (grantSnapshot.exists) {
      return bonusUntil;
    }

    const startsAt = new Date(Math.max(
      now.getTime(),
      bonusUntil?.getTime() || 0,
      currentPeriodEnd?.getTime() || 0,
    ));
    const endsAt = addOneCalendarMonth(startsAt);

    transaction.set(userRef, {
      ebookPurchased: true,
      ...(userData.ebookPurchasedAt ? {} : { ebookPurchasedAt: FieldValue.serverTimestamp() }),
      ebookStripeSessionId: sessionId,
      ebookProBonusUntil: Timestamp.fromDate(endsAt),
    }, { merge: true });
    transaction.create(grantRef, {
      sessionId,
      startsAt: Timestamp.fromDate(startsAt),
      endsAt: Timestamp.fromDate(endsAt),
      createdAt: FieldValue.serverTimestamp(),
    });

    return endsAt;
  });
}
