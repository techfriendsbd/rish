const equivalents = [
  ["smartphone", "smartphones", "cellphone", "cell phone", "mobile", "mobile phone", "মোবাইল", "স্মার্টফোন", "ফোন"],
  ["laptop", "laptops", "notebook computer", "ল্যাপটপ"],
  ["headphones", "headphone", "headset", "হেডফোন", "হেডসেট"],
  ["tv", "television", "টিভি", "টেলিভিশন"],
  ["refrigerator", "fridge", "ফ্রিজ", "রেফ্রিজারেটর"]
];

function words(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[\u200c\u200d]/g, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function oneEdit(a: string, b: string) {
  if (a.length > b.length) [a, b] = [b, a];
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function phraseIn(text: string, phrase: string) {
  return ` ${text} `.includes(` ${phrase} `);
}

export function buildMatcher(query: string, autocomplete = false) {
  const tokens = words(query);
  const phrase = tokens.join(" ");
  // Expand complete synonym phrases inside longer searches, preserving the other terms.
  const patterns = [tokens];
  for (const group of equivalents) {
    for (const term of group) {
      if (!phraseIn(phrase, term)) continue;
      for (const replacement of group) {
        if (term !== replacement) patterns.push(words(` ${phrase} `.replace(` ${term} `, ` ${replacement} `)));
      }
    }
  }
  return (title: string, fields: string[]) => {
    if (!query) return 1;
    if (!tokens.length) return 0;
    const titleTokens = words(title);
    const titlePhrase = titleTokens.join(" ");
    const fieldTokens = new Set(fields.flatMap(words));
    const titleWords = new Set(titleTokens);
    const otherWords = [...fieldTokens];
    let best = 0;
    for (const [index, pattern] of patterns.entries()) {
      let score = 0;
      for (const [position, token] of pattern.entries()) {
        const prefix = token.length >= 2 && (!autocomplete || position === pattern.length - 1);
        const termScore = titleWords.has(token) ? 12 : fieldTokens.has(token) ? 9 :
          prefix && titleTokens.some(word => word.startsWith(token)) ? 7 :
          prefix && otherWords.some(word => word.startsWith(token)) ? 5 :
          token.length >= 4 && titleTokens.some(word => oneEdit(word, token)) ? 4 :
          token.length >= 4 && otherWords.some(word => oneEdit(word, token)) ? 2 : 0;
        if (!termScore) { score = 0; break; }
        score += termScore;
      }
      if (!score) continue;
      const exact = titlePhrase === phrase ? 40 : phraseIn(titlePhrase, phrase) ? 20 : 0;
      best = Math.max(best, score / pattern.length + exact - (index ? 1 : 0));
    }
    return best;
  };
}
