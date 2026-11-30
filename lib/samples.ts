export type Sample = {
  label: string;
  url: string;
  why: string;
};

export const SAMPLES: Sample[] = [
  {
    label: "Ada Lovelace",
    url: "https://en.wikipedia.org/wiki/Ada_Lovelace",
    why: "Dense with dates and priority claims across linked articles.",
  },
  {
    label: "London",
    url: "https://en.wikipedia.org/wiki/London",
    why: "Cross-language population samples included in mock mode.",
  },
  {
    label: "Saturn",
    url: "https://en.wikipedia.org/wiki/Saturn",
    why: "Moons, rings, and big numbers that editions state differently.",
  },
  {
    label: "World War I",
    url: "https://en.wikipedia.org/wiki/World_War_I",
    why: "Casualty figures vary by source and language.",
  },
];
