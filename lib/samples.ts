export type Sample = {
  label: string;
  url: string;
};

// London alone: it demonstrates the free cache hit. The other generic
// samples mostly find nothing, which is what the suspected row is for.
export const SAMPLES: Sample[] = [
  {
    label: "London",
    url: "https://en.wikipedia.org/wiki/London",
  },
];

export type HunchSample = {
  label: string;
  url: string;
  hunch: string;
};

/**
 * All 40 entries from docs/potential_contradictions.csv: articles suspected
 * of containing a real contradiction, each with the hunch that targets it.
 * Arthur Bunster stays first: a proven hit (born 1831 vs 1827).
 */
export const HUNCH_SAMPLES: HunchSample[] = [
  { label: "Arthur Bunster", url: "https://en.wikipedia.org/wiki/Arthur_Bunster", hunch: "birth year" },
  { label: "Cyclone Jal", url: "https://en.wikipedia.org/wiki/Cyclone_Jal", hunch: "Thailand death toll" },
  { label: "Act of Killing", url: "https://en.wikipedia.org/wiki/The_Act_of_Killing", hunch: "director's cut runtime" },
  { label: "Tarnów station bombing", url: "https://en.wikipedia.org/wiki/Tarn%C3%B3w_railway_station_bombing", hunch: "immediate death toll" },
  { label: "Wawer massacre", url: "https://en.wikipedia.org/wiki/Wawer_massacre", hunch: "number shot dead" },
  { label: "UMT Mandalay", url: "https://en.wikipedia.org/wiki/University_of_Medical_Technology%2C_Mandalay", hunch: "annual intake" },
  { label: "Wainganga River", url: "https://en.wikipedia.org/wiki/Wainganga_River", hunch: "river length" },
  { label: "Aquarius II", url: "https://en.wikipedia.org/wiki/Aquarius_II", hunch: "distance" },
  { label: "Castle Rock WA", url: "https://en.wikipedia.org/wiki/Castle_Rock%2C_Western_Australia", hunch: "summit elevation" },
  { label: "Howard de Walden", url: "https://en.wikipedia.org/wiki/Charles_Ellis%2C_6th_Baron_Howard_de_Walden", hunch: "succession year" },
  { label: "Chung-He Cheng", url: "https://en.wikipedia.org/wiki/Chung-He_Cheng", hunch: "tomb built year" },
  { label: "Sew Fast Sew Easy", url: "https://en.wikipedia.org/wiki/Sew_Fast_Sew_Easy", hunch: "founding year" },
  { label: "Gwalior Airport", url: "https://en.wikipedia.org/wiki/Gwalior_Airport", hunch: "opening year" },
  { label: "Elijah Ba'al Shem", url: "https://en.wikipedia.org/wiki/Elijah_Ba'al_Shem_of_Che%C5%82m", hunch: "birth year" },
  { label: "Eliza Ann Grier", url: "https://en.wikipedia.org/wiki/Eliza_Ann_Grier", hunch: "graduation year" },
  { label: "Susan Magarey", url: "https://en.wikipedia.org/wiki/Susan_Magarey", hunch: "divorce year" },
  { label: "Storyville", url: "https://en.wikipedia.org/wiki/Storyville_(TV_series)", hunch: "documentary years" },
  { label: "Dejazmach Jote Tulu", url: "https://en.wikipedia.org/wiki/Dejazmach_Jote_Tulu", hunch: "birth year" },
  { label: "Shwegugyi Temple", url: "https://en.wikipedia.org/wiki/Shwegugyi_Temple", hunch: "construction year" },
  { label: "Ruamrudee School", url: "https://en.wikipedia.org/wiki/Ruamrudee_International_School", hunch: "enrollment" },
  { label: "Ameeksha Dilchand", url: "https://en.wikipedia.org/wiki/Ameeksha_Dilchand", hunch: "Miss Mauritius year" },
  { label: "Bingo Stadium", url: "https://en.wikipedia.org/wiki/Bingo_Stadium", hunch: "opening year" },
  { label: "Anti-Bihari sentiment", url: "https://en.wikipedia.org/wiki/Anti-Bihari_sentiment", hunch: "per capita income" },
  { label: "Umberto di Giorgio", url: "https://en.wikipedia.org/wiki/Umberto_di_Giorgio", hunch: "promotion date" },
  { label: "Sydney Freeland", url: "https://en.wikipedia.org/wiki/Sydney_Freeland", hunch: "birth date" },
  { label: "Wanju County", url: "https://en.wikipedia.org/wiki/Wanju_County", hunch: "regnal year" },
  { label: "Amira Othman", url: "https://en.wikipedia.org/wiki/Amira_Othman", hunch: "competition placing" },
  { label: "Avenir Peka", url: "https://en.wikipedia.org/wiki/Avenir_Peka", hunch: "birth date" },
  { label: "Walter Reinhardt", url: "https://en.wikipedia.org/wiki/Walter_Reinhardt_Sombre", hunch: "birth year" },
  { label: "Io ti amo", url: "https://en.wikipedia.org/wiki/Io_ti_amo", hunch: "release year" },
  { label: "Mil Mi-10", url: "https://en.wikipedia.org/wiki/Mil_Mi-10", hunch: "crash date" },
  { label: "Marganit Tower", url: "https://en.wikipedia.org/wiki/Marganit_Tower", hunch: "completion year" },
  { label: "Tallest in N. Korea", url: "https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_North_Korea", hunch: "building height" },
  { label: "Pénjamo", url: "https://en.wikipedia.org/wiki/P%C3%A9njamo", hunch: "founding year" },
  { label: "Kaylartha Pagoda", url: "https://en.wikipedia.org/wiki/Kaylartha_Pagoda", hunch: "elevation prominence" },
  { label: "Muhammad III", url: "https://en.wikipedia.org/wiki/Muhammad_III_of_Alamut", hunch: "birth year" },
  { label: "Najm Hosain Syed", url: "https://en.wikipedia.org/wiki/Najm_Hosain_Syed", hunch: "birth year" },
  { label: "Josh Pais", url: "https://en.wikipedia.org/wiki/Josh_Pais", hunch: "birth year" },
  { label: "José Aramberri", url: "https://en.wikipedia.org/wiki/Jos%C3%A9_Silvestre_Aramberri", hunch: "birth year" },
  { label: "Judge of Logudoro", url: "https://en.wikipedia.org/wiki/Judge_of_Logudoro", hunch: "reign end year" },
];

/**
 * Five picks per page load: the proven hit first, then four drawn from the
 * rest, so every refresh surfaces different suspects. Runs client-side only.
 */
export function pickHunchSamples(n = 5): HunchSample[] {
  const [first, ...rest] = HUNCH_SAMPLES;
  const pool = [...rest];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return [first, ...pool.slice(0, n - 1)];
}
