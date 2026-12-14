const STOP_WORDS = new Set([
  "และ", "หรือ", "ที่", "ของ", "กับ", "ใน", "เป็น", "ให้", "ได้", "มี", "ว่า", "แล้ว",
  "นี้", "นั้น", "ไหม", "มั้ย", "ครับ", "ค่ะ", "หน่อย", "ช่วย", "อะไร", "เรื่อง", "เกี่ยว",
  "ตอน", "จาก", "แต่", "ก็", "ยัง", "จะ", "มาก", "ที่สุด", "อย่าง", "แบบ", "ทำไม", "ยังไง",
]);

export const NOTE_SEARCH_INDEX_VERSION = 2;

function splitWords(value: string): string[] {
  const normalized = value.toLocaleLowerCase("th-TH").normalize("NFKC");

  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter("th", { granularity: "word" });
    return Array.from(segmenter.segment(normalized))
      .filter((part) => part.isWordLike)
      .map((part) => part.segment);
  }

  return normalized.split(/[^\p{L}\p{N}]+/u);
}

function usefulWords(value: string): string[] {
  return splitWords(value).filter((word) => word.length >= 2 && !STOP_WORDS.has(word));
}

export function buildNoteSearchTokens(title: string, category: string, content: string): string[] {
  const maxTokens = 500;
  const tokens = new Set<string>();

  for (const word of usefulWords(`${title} ${category}`)) {
    tokens.add(word);
  }
  for (const word of usefulWords(content)) {
    tokens.add(word);
    if (tokens.size >= maxTokens) break;
  }

  return Array.from(tokens).slice(0, maxTokens);
}

export function buildNoteQueryTokens(query: string): string[] {
  return Array.from(new Set(usefulWords(query))).slice(0, 30);
}

export function scoreNoteMatch(
  title: string,
  category: string,
  content: string,
  query: string,
  queryTokens: string[],
): number {
  const normalizedQuery = query.toLocaleLowerCase("th-TH").normalize("NFKC");
  const normalizedTitle = title.toLocaleLowerCase("th-TH").normalize("NFKC");
  const normalizedCategory = category.toLocaleLowerCase("th-TH").normalize("NFKC");
  const normalizedContent = content.toLocaleLowerCase("th-TH").normalize("NFKC");
  let score = 0;

  if (normalizedTitle.includes(normalizedQuery)) score += 20;

  for (const token of queryTokens) {
    if (normalizedTitle.includes(token)) score += 5;
    else if (normalizedCategory.includes(token)) score += 3;
    else if (normalizedContent.includes(token)) score += 1;
  }

  return score;
}
