export type PracticeSkill = "reading" | "writing" | "listening" | "speaking";

export type PracticeCorrection = {
  prompt: string;
  actual: string;
  expected: string;
  detail?: string | null;
  example?: string;
  audioSample?: string;
};

export type PracticeFeedback = { skill: PracticeSkill; corrections: PracticeCorrection[] };

export function normalizePracticeText(value: string) {
  return value.normalize("NFKC").replace(/[\s\p{P}]/gu, "").toLowerCase();
}

const plainPinyin = (value: string) => value.toLowerCase().normalize("NFD")
  .replace(/u\u0308/g, "v").replace(/\p{M}/gu, "").replace(/[1-5]/g, "");

// Match equal tokens in order, allowing substitutions, omissions and insertions.
function alignTokens(expected: string[], actual: string[]) {
  const costs = Array.from({ length: expected.length + 1 }, (_, row) =>
    Array.from({ length: actual.length + 1 }, (_, col) => row === 0 ? col : col === 0 ? row : 0));
  for (let row = 1; row <= expected.length; row++) {
    for (let col = 1; col <= actual.length; col++) {
      costs[row][col] = Math.min(costs[row - 1][col] + 1, costs[row][col - 1] + 1,
        costs[row - 1][col - 1] + Number(expected[row - 1] !== actual[col - 1]));
    }
  }
  const pairs: { index: number | null; actual: string; wrong: boolean }[] = [];
  let row = expected.length;
  let col = actual.length;
  while (row || col) {
    if (row && col && expected[row - 1] === actual[col - 1]) {
      pairs.push({ index: --row, actual: actual[--col], wrong: false });
    } else if (row && col && costs[row][col] === costs[row - 1][col - 1] + 1) {
      pairs.push({ index: --row, actual: actual[--col], wrong: true });
    } else if (row && costs[row][col] === costs[row - 1][col] + 1) {
      pairs.push({ index: --row, actual: "", wrong: true });
    } else {
      pairs.push({ index: null, actual: actual[--col], wrong: true });
    }
  }
  return pairs.reverse();
}

export function assessReading(hanzi: string, pinyin: string, transcript: string) {
  const characters = Array.from(hanzi).filter(normalizePracticeText);
  const syllables = plainPinyin(pinyin).match(/[a-z]+/g) ?? [];
  const recognized = plainPinyin(transcript).match(/[a-z]+/g) ?? [];
  if (recognized.length && /^[a-z\s'-]+$/i.test(plainPinyin(transcript)) && syllables.join("") === recognized.join("")) {
    return { pairs: characters.map((_, index) => ({ index, actual: characters[index], wrong: false })), score: 100 };
  }
  const isPinyin = /^[a-z\s'-]+$/i.test(plainPinyin(transcript).trim()) && syllables.length === characters.length;
  let pairs;
  if (isPinyin && recognized.length === 1 && syllables.length > 1) {
    // Align letters first so joined pinyin (puhao) can preserve the matched syllable (hao).
    const indexes = syllables.flatMap((syllable, index) => Array.from(syllable, () => index));
    const groups = syllables.map(() => "");
    let group = 0;
    for (const pair of alignTokens(Array.from(syllables.join("")), Array.from(recognized[0]))) {
      if (pair.index !== null) group = indexes[pair.index];
      groups[group] += pair.actual;
    }
    pairs = groups.map((actual, index) => ({ index, actual, wrong: actual !== syllables[index] }));
  } else {
    pairs = isPinyin ? alignTokens(syllables, recognized)
      : alignTokens(characters, Array.from(normalizePracticeText(transcript)));
  }
  const matched = pairs.filter((pair) => !pair.wrong).length;
  return { pairs, score: Math.round(matched * 100 / Math.max(1, pairs.length)) };
}
