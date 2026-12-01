export type Topic =
  | "history"
  | "people"
  | "culture"
  | "science"
  | "geography"
  | "sports";

// Explicit calls for titles regexes cannot place well. Keyed by exact title.
const OVERRIDES: Record<string, Topic> = {
  Marines: "history",
  "1971 Aral smallpox incident": "geography",
  // Bare place names with no marker words.
  Maine: "geography",
  Mainz: "geography",
  Galway: "geography",
  Coimbatore: "geography",
  "Bilaspur, Chhattisgarh": "geography",
  Nishapur: "geography",
  "South Dakota": "geography",
  "Liberty Bell": "geography",
  // Claim-driven judgment calls (title alone misleads).
  Arctic: "geography",
  Quilting: "culture",
  "Eraldo Monzeglio": "sports",
  Teotig: "people",
  Niobium: "science",
  "Inner German border": "history",
  Foot: "science",
  Himiko: "history",
  "Christiaan Barnard": "people",
  "Ahlquist v. Cranston": "people",
  "Battle of the Dindar River": "history",
  "Nanbu clan": "history",
  "Acid Survivors Foundation": "culture",
  "Burnley Grammar School": "culture",
};

const SPORTS_RE =
  /basketball|football|soccer|fifa|olympi|champions cup|segunda|wimbledon|super bowl|world cup|grand prix|\bleague\b|tournament|championship|racehorse|thoroughbred|jockey|formula 1|heavyweight|knockout|wrestl|boxing|tennis|cricket|rugby|golf|hockey|baseball|marathon|triathlon|\bderby\b|footballer|pitcher|quarterback|striker|cricketer|gymnast|racing driver|sports car|stallion|stud\b|mare\b|gelding|paddock/i;

const SCIENCE_RE =
  /animal|species|mammal|bird\b|fish\b|insect|wasp|beetle|moth\b|bat\b|trout|salmon|fungi|disease|syndrome|chromosome|gene\b|genetic|genome|molecule|atom\b|element\b|planet|exoplanet|star\b|orbit|quantum|cell\b|virus|bacteria|vaccine|fossil|telescope|spacecraft|satellite|physics|chemistry|biology|anatomy|depressant|lactose|measur|metric|calibrat|aircraft|airship|aviation|rocket\b|solar|coronal|lunar|mars\b|venus|jupiter|eclipse|comet|asteroid|nebula|enzyme|protein|particle|reactor|climate|evolution|isotope|impairment|medical|clinic|patient|diagnos|genera|genus|taxa|taxon|subfamily|dinosaur|mammoth/i;

const GEO_RE =
  /river|lake|mountain|hill\b|valley|desert|island|region|county|province|district|arctic|antarctic|bay\b|peninsula|plateau|canyon|falls\b|harbour|harbor|tunnel|canal|archipelago|glacier|volcano|transit|railway|subway|airport|monument|memorial|landmark|statue|himalayas|andes|alps\b|republic of|saskatchewan/i;

const HISTORY_RE =
  /\bwar\b|battle|treaty|revolution|dynasty|empire|kingdom|pharaoh|ancient|medieval|century|colonial|independence|purge|massacre|mccarthy|cold war|samurai|shogun|battalion|regiment|artillery|fighter|bomber|admiral|crusade|viking|pope|tsar|sultan|shah\b|infanta|emperor|empress|\bv\.\s|apartheid|segregation|holocaust|napoleon|caesar|confederacy|history|historical|imperial/i;

const CULTURE_RE =
  /film|movie|song|album|band\b|novel|cuisine|food|dish\b|language|religion|church|mosque|temple|dance|yoga|quilt|brand\b|school|opera|theatre|theater|museum|festival|music|television|painting|sculpture|literature|poet|architect|company|trademark|corporation|manufacturer|gender|feminis|photograph|fashion/i;

const PERSON_CONTEXT_RE =
  /\bborn\b|\bdied\b|actor|actress|singer|author|novelist|writer\b|poet|king\b|queen\b|president|philosopher|scientist|composer|painter|biography|businessman|entrepreneur|founder|monarch/i;

const NAME_PARTICLES = new Set([
  "van", "von", "de", "di", "da", "la", "dos", "bin", "ibn",
  "al", "st", "st.", "del", "della", "y",
]);

function looksLikeName(title: string): boolean {
  const clean = title
    .replace(/\([^)]*\)/g, " ")
    .replace(/,[^,]*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return false;
  const tokens = clean.split(" ");
  if (tokens.length < 2) return false;
  return tokens.every(
    (t) =>
      /^[\p{Lu}][\p{L}.'’-]*$/u.test(t) ||
      /^[IVX]+$/.test(t) ||
      NAME_PARTICLES.has(t.toLowerCase())
  );
}

function isPerson(title: string, text: string): boolean {
  if (looksLikeName(title)) return true;
  return (
    /^[\p{Lu}][\p{L}'’-]*$/u.test(title.trim()) &&
    PERSON_CONTEXT_RE.test(`${title} ${text}`)
  );
}

/** Topic for gallery tabs. First match wins; leftovers read as culture. */
export function topicOf(title: string, text: string): Topic {
  const clean = title.trim();
  const override = OVERRIDES[clean];
  if (override !== undefined) return override;
  const hay = `${title}\n${text}`;
  if (SPORTS_RE.test(hay)) return "sports";
  if (SCIENCE_RE.test(hay)) return "science";
  if (GEO_RE.test(hay)) return "geography";
  if (HISTORY_RE.test(hay)) return "history";
  if (isPerson(title, hay)) return "people";
  if (CULTURE_RE.test(hay)) return "culture";
  return "culture";
}
