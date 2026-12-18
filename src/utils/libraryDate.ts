const ARTICLE_MONTHS: Record<string, number> = {
  jan: 1, january: 1, มค: 1, มกราคม: 1,
  feb: 2, february: 2, กพ: 2, กุมภาพันธ์: 2,
  mar: 3, march: 3, มีค: 3, มีนาคม: 3,
  apr: 4, april: 4, เมย: 4, เมษายน: 4,
  may: 5, พค: 5, พฤษภาคม: 5,
  jun: 6, june: 6, มิย: 6, มิถุนายน: 6,
  jul: 7, july: 7, กค: 7, กรกฎาคม: 7,
  aug: 8, august: 8, สค: 8, สิงหาคม: 8,
  sep: 9, september: 9, กย: 9, กันยายน: 9,
  oct: 10, october: 10, ตค: 10, ตุลาคม: 10,
  nov: 11, november: 11, พย: 11, พฤศจิกายน: 11,
  dec: 12, december: 12, ธค: 12, ธันวาคม: 12,
};

function toGregorianYear(year: number): number {
  return year >= 2400 ? year - 543 : year;
}

export function formatLibraryDate(value: string): string {
  return value.replace(/\b\d{4}\b/g, (year) => {
    const numericYear = Number(year);
    return String(toGregorianYear(numericYear));
  });
}

export function getLibraryDateTimestamp(value: unknown): number {
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    const date = value.toDate();
    return date instanceof Date ? date.getTime() : 0;
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value !== "string") return 0;

  const normalized = value.trim().replace(/,/g, " ").replace(/\s+/g, " ");
  const iso = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return Date.UTC(toGregorianYear(Number(iso[1])), Number(iso[2]) - 1, Number(iso[3]));

  const dmy = normalized.match(/(\d{1,2})\s+([^\s]+)\s+(\d{4})/u);
  const mdy = normalized.match(/([^\s]+)\s+(\d{1,2})\s+(\d{4})/u);
  const match = dmy || mdy;
  if (match) {
    const day = Number(dmy ? match[1] : match[2]);
    const monthName = (dmy ? match[2] : match[1]).replace(/\./g, "").toLocaleLowerCase("th-TH");
    const month = ARTICLE_MONTHS[monthName];
    const year = toGregorianYear(Number(match[3]));
    if (month && day >= 1 && day <= 31) return Date.UTC(year, month - 1, day);
  }

  const slash = normalized.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slash) return Date.UTC(toGregorianYear(Number(slash[3])), Number(slash[2]) - 1, Number(slash[1]));

  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}
