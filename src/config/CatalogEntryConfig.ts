export type CatalogLocale = 'de' | 'en' | string;

export type LocalizedLabel = Record<string, string>;

export type CatalogLandingMedia = {
  mode: 'logo' | 'image' | 'video';
  url?: string;
  storageId?: number;
  position?: string;
  /** 'contain' fuer freigestellte Produktbilder auf dunkler Kachel, 'cover' fuer Fotos */
  fit?: 'cover' | 'contain';
};

export type CatalogSportConfig = {
  id: string;
  labels: LocalizedLabel;
  sportValues: string[];
  enabled: boolean;
  comingSoon?: boolean;
  /** Markenbezogene Mood-Shots; `banner` bleibt der Fallback für offene/unbekannte Marken. */
  bannersByBrand?: Record<string, CatalogLandingMedia>;
  banner?: CatalogLandingMedia;
};

export type CatalogCategoryConfig = {
  id: string;
  labels: LocalizedLabel;
  categories: string[];
  targetGroup: 'Erwachsene' | 'Jugendliche';
  banner?: CatalogLandingMedia;
  /** Markenbezogene Kategorie-Banner; `banner` bleibt der Fallback (media 120697). */
  bannersByBrand?: Record<string, CatalogLandingMedia>;
  /**
   * How the grid groups this category, depth by depth — the way the B2B
   * shop lays it out (series/line, then model, then colour). Keys are
   * product attribute keys. The pivot engine follows this before scoring;
   * a level that does not split the products (one value, or one per
   * product) is skipped. Omit to leave the choice to scoring.
   */
  grouping?: string[];
  /**
   * Ansicht, mit der die Kategorie auf jeder Ebene startet: 'pivot' =
   * Spalten, 'grouped' = Gruppenbilder, 'auto' = nach Produktmenge. Ohne
   * Angabe gilt GRID_VIEW_DEFAULT. Der Schalter im Kopf wechselt weiterhin.
   */
  defaultView?: GridView;
};

export type GridView = 'auto' | 'pivot' | 'grouped';
export const GRID_VIEWS: GridView[] = ['auto', 'pivot', 'grouped'];
/** Standard-Ansicht fuer alle Kategorien ohne eigene Angabe. */
export const GRID_VIEW_DEFAULT: GridView = 'auto';
/** Nur fuer diesen Browser, gesetzt im Dev-Overlay. */
export const GRID_VIEW_STORAGE_KEY = 'pf.defaultView';

/** Reihenfolge: ?view= in der Adresse, Dev-Overlay, Kategorie, Standard. */
export function resolveGridView(category?: Pick<CatalogCategoryConfig, 'defaultView'>, href?: string): GridView {
  const valid = (value: string | null | undefined): value is GridView => (GRID_VIEWS as string[]).includes(value ?? '');
  try {
    const requested = new URL(href ?? window.location.href).searchParams.get('view');
    if (valid(requested)) return requested;
    const stored = href ? null : window.localStorage.getItem(GRID_VIEW_STORAGE_KEY);
    if (valid(stored)) return stored;
  } catch { /* Tests ohne window, gesperrter Speicher */ }
  return category?.defaultView ?? GRID_VIEW_DEFAULT;
}

// Shared grouping orders (owner decision 2026-08-23, from the pivot-tree audit)
const HELMETS = ['product_line', 'design_group', 'color_base', 'color_name']; // 3SRS > design > base colour > colour
const GEAR = ['product_type', 'product_line', 'design_group', 'color_base', 'color_name']; // jersey/pants > ELEMENT > design > base colour > colour
const LINE_FIRST = ['product_line', 'design_group', 'color_base', 'color_name']; // gloves, boots, goggles
const PROTECTION = ['body_part', 'product_line', 'color_base', 'color_name']; // chest/knee > line > base colour > colour
const TYPE_COLOUR = ['product_type', 'color_base', 'color_name'];            // jackets, accessories
const RAIN = ['garment_type', 'design_group', 'color_base', 'color_name'];               // jacket/pants derived from the model name (garment_type)

export type CatalogEntrySelection = {
  sportId: string;
  /** null = Kategorie-Stufe wurde nicht als Gate durchlaufen (Flow-Variante) */
  categoryId: string | null;
};

/**
 * Geführter Einstiegs-Flow, generisch konfigurierbar (owner 2026-08-25):
 * Welche Taxonomie-Stufen werden als grafische Gates präsentiert, welche
 * fallen direkt in den Finder? Eine nicht gelistete Stufe wird übersprungen —
 * 'brand' übersprungen heißt: alle Marken laden, Marke wird In-App-Dimension.
 * Auswahl per URL (?flow=<id>), Default ist die erste Variante.
 */
export type CatalogGateId = 'brand' | 'sport' | 'category' | 'series';

export type CatalogFlowVariant = {
  id: string;
  gates: CatalogGateId[];
  description: string;
  /**
   * Smarte Gates (Default an): Jede Gate-Stufe zieht dieselbe Entscheidung
   * wie eine Pivot-Aktion im Canvas — eine Stufe ohne echte Wahl (nur eine
   * belegte Option) wird automatisch übersprungen, und faellt die
   * Produktmenge unter die Hero-Schwelle, geht es direkt in den Finder,
   * wo die Engine grouped/hero waehlt, statt eine Kachelwand mit
   * 'Nicht verfuegbar' zu zeigen (owner 2026-08-25).
   */
  smartGates?: boolean;
};

/**
 * Ab wie vielen Produkten lohnt das Kategorie-Gate noch? Gleiche Schwelle
 * wie GpanePivotService.HERO_THRESHOLD: darunter zeigt der Finder die
 * Produkte direkt (Overview/Hero) statt einer weiteren Auswahl-Ebene.
 */
export const SMART_GATE_HERO_THRESHOLD = 40;

export const CATALOG_FLOW_VARIANTS: CatalogFlowVariant[] = [
  { id: 'guided', gates: ['brand', 'sport', 'category', 'series'], description: 'Geführte Grafik-Gates: Marke, Sport, Kategorie, Serie (Default)' },
  { id: 'open', gates: ['sport', 'category', 'series'], description: 'Keine Marken-Vorauswahl — alle Marken, Marke als Pivot-Dimension' },
  { id: 'direct', gates: [], description: 'Sofort in den Finder mit dem gesamten Katalog' },
];

/**
 * Wie wird die Kategorie-Ebene praesentiert (owner 2026-08-26)?
 *  - 'gate'    : Kachel-Seite mit Kategorie-Bannern (heutiger Default)
 *  - 'pivot'   : kein Gate — der Finder startet mit den Kategorien als
 *                Pivot-Spalten (Histogramm)
 *  - 'grouped' : kein Gate — Poster-/Gruppen-Overview der Kategorien
 *  - 'auto'    : kein Gate — die Engine entscheidet (Hero-Schwelle)
 * Auswahl per URL (?catview=<id>; 'category' ist der Slug der gewaehlten
 * Kategorie), Default CATEGORY_PRESENTATION_DEFAULT. Einmal beim Boot
 * gelesen — die Gates schreiben die URL spaeter ohne diesen Param um.
 */
export type CategoryPresentation = 'gate' | 'pivot' | 'grouped' | 'auto';
export const CATEGORY_PRESENTATIONS: CategoryPresentation[] = ['gate', 'pivot', 'grouped', 'auto'];
export const CATEGORY_PRESENTATION_DEFAULT: CategoryPresentation = 'gate';

let bootCategoryPresentation: CategoryPresentation | null = null;

export function resolveCategoryPresentation(href?: string): CategoryPresentation {
  if (!href && bootCategoryPresentation) return bootCategoryPresentation;
  let result: CategoryPresentation = CATEGORY_PRESENTATION_DEFAULT;
  try {
    const url = new URL(href ?? window.location.href);
    const requested = url.searchParams.get('catview');
    if (requested && (CATEGORY_PRESENTATIONS as string[]).includes(requested)) {
      result = requested as CategoryPresentation;
    }
  } catch { /* SSR/tests ohne window */ }
  if (!href) bootCategoryPresentation = result;
  return result;
}

/**
 * Hero-Darstellung (owner 2026-08-29, Vorbild TimGuignard/swiper-carousel):
 * 'row' = bestehende Reihe (Default, unveraendert), 'reveal' = Parallaxe mit
 * Aufrichten und Bodenschatten. Auswahl per URL `?hero=reveal`.
 */
export type HeroVariant = 'row' | 'reveal';

export function resolveHeroVariant(href?: string): HeroVariant {
  try {
    const url = new URL(href ?? window.location.href);
    if (url.searchParams.get('hero') === 'reveal') return 'reveal';
  } catch { /* SSR/tests ohne window */ }
  return 'row';
}

export function resolveCatalogFlow(href?: string): CatalogFlowVariant {
  try {
    const url = new URL(href ?? window.location.href);
    const requested = url.searchParams.get('flow');
    const match = requested && CATALOG_FLOW_VARIANTS.find(variant => variant.id === requested);
    if (match) return match;
  } catch { /* SSR/tests ohne window */ }
  return CATALOG_FLOW_VARIANTS[0];
}

/**
 * Marks a Realtime mint as explicitly brand-open only when the active Finder
 * flow omits the brand gate and therefore has no selected brand authority.
 * Returning undefined keeps guided-flow request bodies wire-compatible.
 */
export function resolveBrandOpenMintFlag(
  brand: string | null,
  href?: string,
): true | undefined {
  return brand === null && !resolveCatalogFlow(href).gates.includes('brand')
    ? true
    : undefined;
}

export type CatalogEntryConfig = {
  year: number;
  landing: CatalogLandingMedia;
  sports: CatalogSportConfig[];
  categoriesBySport: Record<string, CatalogCategoryConfig[]>;
};

const label = (value: string): LocalizedLabel => ({ de: value, en: value });

/**
 * Media je Marken-Kachel im Brand-Gate (owner 2026-08-25, media 120623).
 * Schluessel = Facet-Name aus der API. Unbekannte Marken rendern ohne Bild.
 * O'Neal: Marketing-Actionshot (Media-KG); ONE/Kini: markante Helm-
 * Produktbilder, freigestellt auf der dunklen Kachel (fit: contain).
 */
export const BRAND_BANNERS: Record<string, CatalogLandingMedia> = {
  "O'Neal": { mode: 'image', storageId: 19018, fit: 'cover', position: 'center 25%' },
  // Seit dem GSG-Portal-Import (Issue #1334) liegen auch KINI/ONE-Mood-
  // Shots im KG — die Produkt-Helme waren nur Platzhalter (2026-08-25).
  'ONE Industries': { mode: 'image', storageId: 31795, fit: 'cover', position: 'center 35%' },
  'Kini Red Bull': { mode: 'image', storageId: 31318, fit: 'cover', position: 'center 30%' },
};

/**
 * Katalogumfang (Owner 2026-09-25/26):
 *  - 'default'  : Kollektion 2027 + Weiterlaeufer, nur relevante Produkte mit
 *                 Bild (bisheriger Stand, geschaetzt ueber Modelljahr/Marker)
 *  - 'workbook' : genau O'Neals Workbook fuer die Kollektion 2028 — dieselbe
 *                 Auswahl wie Fabians Excel-Liste, jede Nacht aus LIUS
 *                 abgeglichen (`?workbook=true` der API). Produkte ohne Foto
 *                 erscheinen mit dem Tag COMING SOON.
 * Seit 2026-10-02 laeuft der Finder NUR mit dem Katalog 2028 (Owner: "die
 * App soll nur mit Katalog 2028 laufen"). Den frueheren Schalter
 * `?catalog=2027` gibt es nicht mehr; ein alter Link mit `catalog=...`
 * landet ebenfalls im Katalog 2028.
 */
/**
 * Sprachmodell zum Vergleichen (Owner 2026-09-27): `?voicemodel=2.1` startet
 * den Sprachberater mit gpt-realtime-2.1, ohne Parameter bleibt das
 * Standardmodell des BFF. gpt-realtime-2.1 spricht zuerst (~0,5 s) und sucht
 * danach (~2,3 s); gpt-realtime sucht sofort (~0,4 s) und spricht erst mit dem
 * Ergebnis.
 */
export function resolveVoiceModel(href?: string): 'gpt-realtime' | 'gpt-realtime-2.1' | undefined {
  try {
    const value = new URL(href ?? window.location.href).searchParams.get('voicemodel');
    if (value === '2.1' || value === 'gpt-realtime-2.1') return 'gpt-realtime-2.1';
    if (value === '1' || value === 'gpt-realtime') return 'gpt-realtime';
  } catch { /* SSR/tests ohne window */ }
  return undefined;
}

export type CatalogScope = 'default' | 'workbook';

export function resolveCatalogScope(_href?: string): CatalogScope {
  return 'workbook';
}

/**
 * Produkte, die O'Neal in einer anderen Katalog-Kategorie fuehrt als LIUS
 * (Sonja Goldmann 2026-10-21). Der Name entscheidet, der Wert ersetzt die
 * LIUS-Kategorie ueberall im Finder.
 */
export const CATEGORY_OVERRIDES: Array<{ name: RegExp; category: string }> = [
  { name: /^3SRS Adventure Boot\b/i, category: 'Boots Adventure' },
  { name: /^CYCLONE Soft Shell Jacket\b/i, category: 'Rain Wear' },
  { name: /^EXT Enduro Pants\b/i, category: 'ADV Pants' },
];

export const CATALOG_ENTRY_CONFIG: CatalogEntryConfig = {
  year: resolveCatalogScope() === 'workbook' ? 2028 : 2027,
  // Alex' finale Medienwahl bleibt ein einzelner Config-Wechsel. Solange kein
  // freigegebenes GSG-Asset vorliegt, rendert die Landing das typografische
  // Gravity-Sports-Group-Logo und benötigt weder Platzhalterdatei noch URL.
  landing: { mode: 'logo' },
  sports: [
    {
      id: 'moto',
      labels: label('MOTO'),
      sportValues: ['MX'],
      enabled: true,
      banner: { mode: 'image', storageId: 17577 },
      bannersByBrand: {
        "O'Neal": { mode: 'image', storageId: 17577 },
        'Kini Red Bull': { mode: 'image', storageId: 30976, position: 'center 45%' },
        'ONE Industries': { mode: 'image', storageId: 31795, position: 'center 42%' },
      },
    },
    {
      id: 'mtb',
      labels: label('MTB'),
      sportValues: ['MTB'],
      // Owner 2026-09-27: MTB im gefuehrten Einstieg gesperrt, Kachel bleibt
      // sichtbar mit "Coming Soon". Die Workbook-Kollektion 2028 enthaelt keine
      // reinen Fahrrad-Artikel (lngA_ArtikelKundenArt 2).
      enabled: false,
      comingSoon: true,
      banner: { mode: 'image', storageId: 15344 },
      bannersByBrand: {
        "O'Neal": { mode: 'image', storageId: 15344 },
        'Kini Red Bull': { mode: 'image', storageId: 31537, position: 'center 42%' },
        // Das ONE-Portal liefert keine Area-Zuordnung; dieser zweite echte
        // ONE-Mood-Shot hält die Markenidentität auch am MTB-Einstieg stabil.
        'ONE Industries': { mode: 'image', storageId: 31802, position: 'center 44%' },
      },
    },
  ],
  categoriesBySport: {
    moto: [
      { id: 'mx-helmets', banner: { mode: 'image', storageId: 10435 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35383, position: 'center 48%' }, 'Kini Red Bull': { mode: 'image', storageId: 30827, position: 'center 42%' }, 'ONE Industries': { mode: 'image', storageId: 31910, position: 'center 30%' } }, labels: label('MX HELMETS'), categories: ['Helmets MX'], targetGroup: 'Erwachsene', grouping: HELMETS },
      { id: 'goggles', banner: { mode: 'image', storageId: 9970 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35384, position: 'center 73%' }, 'Kini Red Bull': { mode: 'image', storageId: 31474, position: 'center 45%' } }, labels: label('GOGGLES'), categories: ['Goggles'], targetGroup: 'Erwachsene', grouping: LINE_FIRST },
      { id: 'mx-gear', banner: { mode: 'image', storageId: 17772 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35385, position: 'center 45%' }, 'Kini Red Bull': { mode: 'image', storageId: 31136, position: 'center 62%' }, 'ONE Industries': { mode: 'image', storageId: 31968, position: 'center' } }, labels: label('MX GEAR'), categories: ['Jerseys Offroad', 'Pants MX'], targetGroup: 'Erwachsene', grouping: GEAR },
      { id: 'rainwear', banner: { mode: 'image', storageId: 16355 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35386, position: 'center 50%' } }, labels: label('RAINWEAR'), categories: ['Rain Wear'], targetGroup: 'Erwachsene', grouping: RAIN },
      { id: 'gloves', banner: { mode: 'image', storageId: 13798 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35387, position: 'center 50%' }, 'Kini Red Bull': { mode: 'image', storageId: 31256, position: 'center 45%' }, 'ONE Industries': { mode: 'image', storageId: 31952, position: 'center' } }, labels: label('GLOVES'), categories: ['Gloves'], targetGroup: 'Erwachsene', grouping: LINE_FIRST },
      // Stiefelpaare stehen in der Gruppenansicht auseinander und verwirren,
      // darum Spalten (owner 2026-12-15, media 141331)
      { id: 'boots', banner: { mode: 'image', storageId: 11767 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35388, position: 'center 38%' } }, labels: label('BOOTS'), categories: ['Boots MX'], targetGroup: 'Erwachsene', grouping: LINE_FIRST, defaultView: 'pivot' },
      { id: 'protection', banner: { mode: 'image', storageId: 10916 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35389, position: 'center 41%' }, 'Kini Red Bull': { mode: 'image', storageId: 31318, position: 'center 45%' } }, labels: label('PROTECTION'), categories: ['Protection MX', 'Protection MTB'], targetGroup: 'Erwachsene', grouping: PROTECTION },
      { id: 'street-adventure-helmets', banner: { mode: 'image', storageId: 18556 }, bannersByBrand: { 'Kini Red Bull': { mode: 'image', storageId: 30609, position: 'center 50%' } }, labels: label('STREET/ADVENTURE HELMETS'), categories: ['Helmets Street'], targetGroup: 'Erwachsene', grouping: HELMETS },
      { id: 'street-adventure-jackets-pants', banner: { mode: 'image', storageId: 18695 }, labels: label('STREET/ADVENTURE JACKETS & PANTS'), categories: ['Jackets', 'ADV Pants'], targetGroup: 'Erwachsene', grouping: TYPE_COLOUR },
      // Sonja Goldmann 2026-10-21: eigene Kategorie fuer Adventure-Stiefel
      { id: 'street-adventure-boots', banner: { mode: 'image', storageId: 11767 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35397, position: 'center 64%' } }, labels: label('STREET/ADVENTURE BOOTS'), categories: ['Boots Adventure'], targetGroup: 'Erwachsene', grouping: LINE_FIRST, defaultView: 'pivot' },
      { id: 'youth-helmets', banner: { mode: 'image', storageId: 17684 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35390, position: 'center 42%' } }, labels: label('YOUTH HELMETS'), categories: ['Helmets MX'], targetGroup: 'Jugendliche', grouping: HELMETS },
      { id: 'youth-gear', banner: { mode: 'image', storageId: 17967 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35391, position: 'center 35%' } }, labels: label('YOUTH GEAR'), categories: ['Jerseys Offroad', 'Pants MX'], targetGroup: 'Jugendliche', grouping: GEAR },
      { id: 'youth-goggles', banner: { mode: 'image', storageId: 17698 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35392, position: 'center 50%' } }, labels: label('YOUTH GOGGLES'), categories: ['Goggles'], targetGroup: 'Jugendliche', grouping: LINE_FIRST },
      { id: 'youth-gloves', banner: { mode: 'image', storageId: 17969 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35393, position: 'center 58%' } }, labels: label('YOUTH GLOVES'), categories: ['Gloves'], targetGroup: 'Jugendliche', grouping: LINE_FIRST },
      { id: 'youth-boots', banner: { mode: 'image', storageId: 17686 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35394, position: 'center 73%' } }, labels: label('YOUTH BOOTS'), categories: ['Boots MX'], targetGroup: 'Jugendliche', grouping: LINE_FIRST, defaultView: 'pivot' },
      { id: 'youth-protection', banner: { mode: 'image', storageId: 18009 }, bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35395, position: 'center 45%' } }, labels: label('YOUTH PROTECTION'), categories: ['Protection MX', 'Protection MTB'], targetGroup: 'Jugendliche', grouping: PROTECTION },
      {
        id: 'accessories-leisure',
        banner: { mode: 'image', storageId: 15480 },
        bannersByBrand: { "O'Neal": { mode: 'image', storageId: 35396, position: 'center 50%' }, 'Kini Red Bull': { mode: 'image', storageId: 30538, position: 'center 30%' } },
        labels: label('ACCESSORIES & LEISURE'),
        // Z-Merchandise: Race Tents, Aufkleber (owner 2026-10-21, media 131721)
        categories: ['Leisure Accessories', 'Casual Wear', 'Bags / Backpacks', 'Grips', 'Z-Merchandise', 'Merchandise-Displays'],
        targetGroup: 'Erwachsene',
        grouping: TYPE_COLOUR,
      },
    ],
    mtb: [
      { id: 'mtb-helmets', banner: { mode: 'image', storageId: 15962 }, bannersByBrand: { 'Kini Red Bull': { mode: 'image', storageId: 31461, position: 'center 40%' } }, labels: label('MTB HELMETS'), categories: ['Helmets MTB Full Face', 'Helme MTB Open Face'], targetGroup: 'Erwachsene', grouping: HELMETS },
      { id: 'mtb-gear', banner: { mode: 'image', storageId: 17053 }, labels: label('MTB GEAR'), categories: ['Jerseys MTB', 'Pants/ Shorts MTB'], targetGroup: 'Erwachsene', grouping: GEAR },
      { id: 'mtb-goggles', banner: { mode: 'image', storageId: 14971 }, labels: label('GOGGLES'), categories: ['Goggles'], targetGroup: 'Erwachsene', grouping: LINE_FIRST },
      { id: 'mtb-gloves', banner: { mode: 'image', storageId: 15847 }, labels: label('GLOVES'), categories: ['Gloves'], targetGroup: 'Erwachsene', grouping: LINE_FIRST },
      { id: 'mtb-shoes', banner: { mode: 'image', storageId: 15811 }, labels: label('SHOES'), categories: ['Shoes'], targetGroup: 'Erwachsene', grouping: LINE_FIRST },
      { id: 'mtb-protection', banner: { mode: 'image', storageId: 15316 }, labels: label('PROTECTION'), categories: ['Protection MTB', 'Protection MX'], targetGroup: 'Erwachsene', grouping: PROTECTION },
      { id: 'mtb-youth-helmets', banner: { mode: 'image', storageId: 17829 }, labels: label('YOUTH HELMETS'), categories: ['Helmets MTB Full Face', 'Helme MTB Open Face'], targetGroup: 'Jugendliche', grouping: HELMETS },
      { id: 'mtb-youth-gear', banner: { mode: 'image', storageId: 14432 }, labels: label('YOUTH GEAR'), categories: ['Jerseys MTB', 'Pants/ Shorts MTB'], targetGroup: 'Jugendliche', grouping: GEAR },
      {
        id: 'mtb-accessories-leisure',
        banner: { mode: 'image', storageId: 15480 },
        labels: label('ACCESSORIES & LEISURE'),
        categories: ['Leisure Accessories', 'Casual Wear', 'Bags / Backpacks', 'Grips'],
        targetGroup: 'Erwachsene',
        grouping: TYPE_COLOUR,
      },
    ],
  },
};

export function getLocalizedLabel(labels: LocalizedLabel, locale: CatalogLocale): string {
  return labels[locale] ?? labels.en ?? Object.values(labels)[0] ?? '';
}

/** Resolve the sport artwork from the selected brand without losing the generic fallback. */
export function getCatalogCategoryBanner(
  category: CatalogCategoryConfig,
  brand?: string | null,
): CatalogLandingMedia | undefined {
  return (brand ? category.bannersByBrand?.[brand] : undefined) ?? category.banner;
}

export function getCatalogSportBanner(
  sport: CatalogSportConfig,
  brand?: string | null,
): CatalogLandingMedia | undefined {
  return (brand ? sport.bannersByBrand?.[brand] : undefined) ?? sport.banner;
}

/**
 * LIUS-Katalogmarker (Category-Management 2026-08-26): 'A**' Zubehoer/
 * Ersatzteile und 'Z**' Auslauf sind nicht katalogrelevant. Der Finder
 * kann auf relevante Produkte einschraenken (?relevant=1 / ?relevant=0);
 * Default hier — bis das Team den Umfang der Bildluecke freigegeben hat.
 */
export const RELEVANT_ONLY_DEFAULT = true; // owner 2026-09-11: Ersatzteile/Auslauf standardmäßig raus (?relevant=0 zeigt alles)

export function resolveRelevantOnly(href?: string): boolean {
  try {
    const url = new URL(href ?? window.location.href);
    const v = url.searchParams.get('relevant');
    if (v === '1' || v === 'true') return true;
    if (v === '0' || v === 'false') return false;
  } catch { /* SSR/tests */ }
  return RELEVANT_ONLY_DEFAULT;
}
