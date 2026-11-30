/**
 * Cross-language mock samples. Each fixture fires only when both quotes are
 * still verbatim in the fetched editions; otherwise it returns null and no
 * card is invented.
 */

export type CrossFixture = {
  sourceLang: "en";
  sourceTitle: string;
  targetLang: string;
  quoteA: string;
  quoteB: string;
  quoteBTranslation: string;
  confidence: number;
  inconsistencyType: string;
};

const QUOTE_A = "Greater London had a population of 9.8 million in 2021.";

export const CROSS_FIXTURES: CrossFixture[] = [
  {
    sourceLang: "en",
    sourceTitle: "london",
    targetLang: "de",
    quoteA: QUOTE_A,
    quoteB: "Groß-London hatte 2021 eine Bevölkerung von 8,9 Millionen Einwohnern.",
    quoteBTranslation: "Greater London had a population of 8.9 million in 2021.",
    confidence: 0.68,
    inconsistencyType: "Numerical",
  },
  {
    sourceLang: "en",
    sourceTitle: "london",
    targetLang: "it",
    quoteA: QUOTE_A,
    quoteB: "La Grande Londra aveva nel 2021 una popolazione di 8,7 milioni di abitanti.",
    quoteBTranslation: "Greater London had a population of 8.7 million in 2021.",
    confidence: 0.66,
    inconsistencyType: "Numerical",
  },
  {
    sourceLang: "en",
    sourceTitle: "london",
    targetLang: "ja",
    quoteA: QUOTE_A,
    quoteB: "2021年時点のグレーター・ロンドンの人口は約880万人だった。",
    quoteBTranslation:
      "The population of Greater London in 2021 was about 8.8 million.",
    confidence: 0.67,
    inconsistencyType: "Numerical",
  },
  {
    sourceLang: "en",
    sourceTitle: "london",
    targetLang: "zh",
    quoteA: QUOTE_A,
    quoteB: "2021年，大伦敦的人口约为880万人。",
    quoteBTranslation:
      "The population of Greater London in 2021 was about 8.8 million.",
    confidence: 0.7,
    inconsistencyType: "Numerical",
  },
  {
    sourceLang: "en",
    sourceTitle: "london",
    targetLang: "ar",
    quoteA: QUOTE_A,
    quoteB: "بلغ عدد سكان لندن الكبرى 8.8 مليون نسمة في عام 2021.",
    quoteBTranslation:
      "The population of Greater London was about 8.8 million in 2021.",
    confidence: 0.66,
    inconsistencyType: "Numerical",
  },
];
