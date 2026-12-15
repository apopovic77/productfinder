import { Icon } from './Icon';
import { StageViewDots, type StageAnchor } from './StageViewDots';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { b2bShopTexts, shopDate } from '../i18n/b2bShop';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { createPortal } from 'react-dom';
import type { Product } from '../types/Product';
import { soundService } from '../services/SoundService';
import { sanitizeInlineHtml, extractYouTubeIds } from '../utils/richText';
import { useImageQueue } from '../hooks/useImageQueue';
import { fetchProductById } from '../data/ProductRepository';
import { resolveCatalogScope } from '../config/CatalogEntryConfig';
import { ZoomableImage } from './ZoomableImage';
import { colorParts, isNeutralColor } from '../utils/colorName';
import './ProductOverlayModal.css';
import { STORAGE_API_BASE } from '../config/apiConfig';
import { getVariantBaseColor, getVariantSize } from '../utils/variantImageHelpers';
import { DIALOG_MORPH_EASE, DIALOG_MORPH_SECONDS, expandedDialogGeometry } from '../utils/expandedDialog';

// Storage API URL from environment
const STORAGE_API_URL = STORAGE_API_BASE;
import { DEFAULT_STAGE_BACKGROUND, STAGE_BACKGROUND_BASE, STAGE_BACKGROUND_STYLES, fetchStageBackgrounds, rankStageBackgrounds, stageBackgroundUrl, type StageBackgroundStyle } from '../config/stageBackgrounds';
import { CATALOG_PRODUCTS_BASE, CATALOG_PRODUCTS_KEY } from '../config/apiConfig';
import { flyToCart } from '../utils/flyToCart';
import { recommendationRow, type RecommendationGroup } from '../services/RecommendationService';
import { uiColor, uiTexts, uiValue } from '../i18n/ui';
import { fetchSizeChart, type SizeChart } from '../services/SizeChartService';
import { OUTFIT_SLOTS, outfitSlotFrom } from '../layout/OutfitLayouter';

/**
 * Merkmal-Icons (58 SVGs von Higgsfield, owner 2026-10-21): inline, damit
 * fill=currentColor und der Akzent (--icon-accent) wirken. Die Dateien liegen
 * im Repo und stammen aus der eigenen Lieferung (nur Pfade, kein Skript).
 */
// Bei Bedarf geladen (je ~10 KB), nicht im Hauptpaket
const FEATURE_ICON_LOADERS = import.meta.glob('../assets/feature-icons/*.svg', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const FEATURE_ICON_CACHE = new Map<string, string>();
function FeatureIcon({ iconKey }: { iconKey: string }) {
  const [svg, setSvg] = useState<string | undefined>(() => FEATURE_ICON_CACHE.get(iconKey));
  useEffect(() => {
    if (FEATURE_ICON_CACHE.has(iconKey)) { setSvg(FEATURE_ICON_CACHE.get(iconKey)); return; }
    const load = FEATURE_ICON_LOADERS[`../assets/feature-icons/${iconKey}.svg`];
    if (!load) return;
    let alive = true;
    load().then(text => { FEATURE_ICON_CACHE.set(iconKey, text); if (alive) setSvg(text); }).catch(() => {});
    return () => { alive = false; };
  }, [iconKey]);
  return svg
    ? <span className="pom-feature-ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
    : <span className="pom-feature-ico pom-feature-ico-empty" aria-hidden="true" />;
}

/** Grundtoene fuer O'Neal-Farbnamen (Teilfarben eines Namens wie "black/neon yellow"). */
const COLOR_TONES: Array<[RegExp, string]> = [
  [/neon\s*yellow|hi-?vi[sz]|yellow|gelb/, '#e4f000'], [/neon\s*orange|orange/, '#ff7a1a'],
  [/pink|magenta/, '#ff4fa3'], [/red|rot/, '#e0262b'], [/teal|petrol|turquoise/, '#14a3a3'],
  [/navy|blue|blau|indigo/, '#2f6fe0'], [/olive|military|khaki/, '#7a8040'], [/green|gr(ü|ue)n/, '#2fa84f'],
  [/purple|violet|lila/, '#8a4fd8'], [/sand|beige|cream|ecru/, '#d9c49a'], [/brown|braun/, '#8a5a35'],
  [/gold/, '#c9a23a'], [/silver/, '#b8bcc2'], [/gr[ae]y|grau|charcoal|anthracite/, '#7d838a'],
  [/white|wei(ß|ss)/, '#ffffff'], [/black|schwarz/, '#1a1a1a'],
];

/**
 * Hintergrund der Farb-Vorschau: helle Toenung der ersten Farbe, damit die
 * Farbe sofort erkennbar ist und das Produkt trotzdem absteht (owner
 * 2026-10-21, media 131811). Volle Farbflaeche liesse schwarze Helme auf
 * Schwarz verschwinden.
 */
function colorThumbBackground(colorName: string): string {
  // Die erste BUNTE Farbe des Namens: "black/orange" ist orange. Mit der
  // ersten Farbe waren alle ELEMENT-Handschuhe ("black/...") grau
  // (owner 2026-10-22, media 132022). Nur neutrale Farben: die erste davon.
  const parts = colorParts(colorName);
  const toneOf = (part: string) => COLOR_TONES.find(([re]) => re.test(part))?.[1];
  const accent = parts.find(part => !isNeutralColor(part) && toneOf(part));
  const tone = toneOf(accent ?? parts[0] ?? '');
  return tone ? `color-mix(in srgb, ${tone} 26%, #f3f4f6)` : '#f3f4f6';
}

type Props = {
  product: Product;
  onClose: () => void;
  position?: { x: number; y: number };
  onPositionChange?: (position: { x: number; y: number }) => void;
  onVariantChange?: (variant: any) => void;
  onImageSelect?: (storageId: number, thumbnailImage?: HTMLImageElement) => void;
  /** Auto-cycle gate: true when the 1300 px version of this image is downloaded. */
  isHiResReady?: (storageId: number) => boolean;
  /** Lage des Produkts auf der Buehne, fuer die Ansichten-Striche darunter. */
  getStageAnchor?: () => StageAnchor | null;
  /** Abstand der angedockten Karte zum rechten Rand, mittig neben dem Produkt. */
  getDockInset?: (productId: string, cardWidth: number) => number | null;
  /**
   * Desktop hero presentation (design 2026-08-23): dark card docked to the
   * right of the stage, not floating over the product. Layout reserves the
   * space, so the card never covers the helmet.
   */
  heroDock?: boolean;
  /** Swipe left/right ON the sheet steps to the neighbouring product. */
  onStepProduct?: (direction: -1 | 1) => void;
  /** Position im Produktwechsel (Handy-Karte: „‹ 2 / 7 ›“ in der Kopfzeile). */
  stepPosition?: { index: number; count: number };
  /** Colour sibling chosen in the card — App re-selects it on the canvas. */
  onSiblingSelect?: (productId: string | number) => boolean;
  /**
   * Alle Farben dieses Designs aus dem Katalog (inkl. der aktuellen), mit dem
   * Hauptbild je Farbe. Die API liefert keine Geschwister mit; ohne diese
   * Liste stand nur die eigene Farbe da (owner 2026-10-21, media 131797).
   */
  colorOptions?: Array<{ id: string | number; colorName: string; storageId?: number }>;
  /** Benachrichtigen, wenn wieder verfuegbar: Zustand und Umschalter */
  restockState?: 'none' | 'open' | 'fulfilled';
  /**
   * "Passt dazu" (owner 2026-11-04, Post #5768): Empfehlungen laden, ids in
   * Produkte aufloesen, Klick oeffnet das Produkt (mit den Nachbarn der Gruppe).
   */
  recommendations?: {
    load: (product: Product, group?: 'spare_parts') => Promise<RecommendationGroup[]>;
    resolve: (id: string) => Product | undefined;
    open: (id: string, groupIds: string[]) => void;
  };
  /** Merkliste: Herz in der Karte (owner 2026-10-23) */
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onToggleRestock?: () => void;
  /** Hintergrundbild der Buehne im grossen Dialog (Hintergrund-Matrix) */
  stageBackground?: string;
  /** Expanded state: the SAME card grows into the detail view (true morph). */
  expanded?: boolean;
  onCollapse?: () => void;
  /** Catalog language for the description text (LIUS language ids). */
  locale?: string;
  onShowDetails?: () => void;
  /**
   * Händlerpreise/Verfügbarkeit je Varianten-SKU aus Veloconnect (owner
   * 2026-09-11) — nur gesetzt, wenn ein Händler angemeldet ist.
   */
  dealerPrices?: Record<string, { dealerPrice: number | null; rrp: number | null; currency: string; availabilityCode: string | null; availableQuantity: number | null; expectedDeliveryDate?: string | null; unknown: boolean }>;
  /** Haendler angemeldet — nur dann gibt es eine belastbare Verfuegbarkeit. */
  dealerActive?: boolean;
  /** Haendlerpreise werden gerade geladen. */
  dealerPricesPending?: boolean;
  /** Händlerpreise ausblenden (Kundenansicht). Verfügbarkeit bleibt sichtbar. */
  hideDealerPrices?: boolean;
  /** Sonderangebot / Neu eingetroffen je SKU aus LIUS (nur mit Händler-Session, Alex 26.11.2026). */
  shopFlags?: Record<string, { specialPrice: number | null; specialUntil: string | null; lastArrivalAt: string | null }>;
  /**
   * Was von diesem Produkt schon im Warenkorb liegt, je Farbe die Menge je
   * Groesse. Die Karte zeigt es an den Groessen-Chips (owner 2026-10-21,
   * media 131730: nach "Add to Cart" war nicht zu sehen, was drin ist).
   */
  cartLines?: Array<{ color?: string; sizes: Record<string, number> }>;
  onBuy?: (payload: {
    product: Product;
    variant?: any;
    priceText?: string;
    imageUrl?: string;
    variantLabel?: string;
    quantity?: number;
    size?: string;
    availableSizes?: string[];
  }) => void;
};

interface ParsedFeature {
  title: string;
  subtitle: string;
  icon: 'layer' | 'breathable' | 'sealed' | 'compatible' | 'waterproof' | 'default';
}

/**
 * Product Overlay Modal V2 - HALF WIDTH VERSION (240px)
 * Same design as V1, but with compact half-width layout
 */
export const ProductOverlayModalV2: React.FC<Props> = ({ product, onClose, position, onPositionChange, onVariantChange, onImageSelect, onBuy, heroDock = false, isHiResReady, getStageAnchor, getDockInset, onShowDetails, expanded = false, onCollapse, locale, onSiblingSelect, colorOptions, stageBackground, restockState = 'none', onToggleRestock, isFavorite = false, onToggleFavorite, onStepProduct, stepPosition, dealerPrices, dealerActive = false, dealerPricesPending, hideDealerPrices = false, shopFlags, cartLines = [], recommendations }) => {
  const isMobilePortrait = window.innerWidth <= 768 && window.innerHeight > window.innerWidth;
  // Phone: the dark hero card as a full-width bottom sheet (owner 2026-08-23,
  // "die Karte auch im Desktop-Style"). Same markup as the desktop dock,
  // different geometry — no side dock, no 3D, badges inline.
  const heroSheet = heroDock && isMobilePortrait;
  const DIALOG_WIDTH = isMobilePortrait ? Math.min(window.innerWidth - 16, 380) : 240;

  // State for full product details (fetched from API with variants)
  const [fullProduct, setFullProduct] = useState<Product | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [isSiblingView, setIsSiblingView] = useState(false);
  /** Aufgeklappter Bereich im grossen Dialog (Produktdetails / Technische Daten). */
  const [openSection, setOpenSection] = useState<'details' | 'tech' | 'spare' | null>(null);
  /** Gewaehlter Hintergrundstil der Buehne, im Browser gemerkt */
  // Wahl per Punkt gilt fuer dieses Produkt; sonst waehlt die Rangfolge
  const [bgPick, setBgPick] = useState<{ id: string; style: string } | null>(null);
  // Oberflaechentexte in der gewaehlten Sprache (owner 2026-11-04, media 132948)
  const t = uiTexts(locale);
  const [recGroups, setRecGroups] = useState<{ id: string; groups: RecommendationGroup[] } | null>(null);
  const [spareGroups, setSpareGroups] = useState<{ id: string; groups: RecommendationGroup[] } | null>(null);
  // Groessentabelle (Info-Punkt neben den Groessen, wie im B2B-Shop, #2646)
  const [sizeChart, setSizeChart] = useState<{ id: string; chart: SizeChart | null } | null>(null);
  const [sizeChartOpen, setSizeChartOpen] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    let alive = true;
    const id = String(product.id);
    setSizeChartOpen(false);
    fetchSizeChart(id).then(chart => { if (alive) setSizeChart({ id, chart }); });
    return () => { alive = false; };
  }, [product.id, expanded]);
  const activeSizeChart = sizeChart && sizeChart.id === String(product.id) ? sizeChart.chart : null;
  useEffect(() => {
    if (!expanded || !recommendations) return;
    let alive = true;
    const id = String(product.id);
    recommendations.load(product).then(groups => { if (alive) setRecGroups({ id, groups }); });
    recommendations.load(product, 'spare_parts').then(groups => { if (alive) setSpareGroups({ id, groups }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, expanded]);
  // Grosse Kacheln, deren Bild schon geladen ist: der kleine Platzhalter
  // dahinter kommt dann weg. Als React-Zustand statt per DOM-Stil, denn ein
  // spaeteres Rendern setzte den Platzhalter wieder und er schien groesser
  // hinter dem Bild durch (Quest, owner 2026-11-03, media 132906).
  const [loadedStageThumbs, setLoadedStageThumbs] = useState<Set<string>>(() => new Set());
  const chooseBgStyle = (id: string) => setBgPick({ id: String(product.id), style: id });
  // Hintergruende aus der Katalog-Registry, sonst die eingebaute Liste
  const [bgStyles, setBgStyles] = useState<StageBackgroundStyle[]>(STAGE_BACKGROUND_STYLES);
  useEffect(() => {
    let alive = true;
    fetchStageBackgrounds(product.id, CATALOG_PRODUCTS_BASE, CATALOG_PRODUCTS_KEY)
      .then(styles => { if (alive) setBgStyles(styles ?? STAGE_BACKGROUND_STYLES); });
    return () => { alive = false; };
  }, [product.id]);
  /** Kurze Bestaetigung am Knopf nach dem Hinzufuegen. */
  const [justAdded, setJustAdded] = useState(false);

  // Always fetch full product details when modal opens
  // List API doesn't include variants with images array
  useEffect(() => {
    const loadFullDetails = async () => {
      setIsLoadingDetails(true);
      setFullProduct(null);
      setIsSiblingView(false);
      try {
        const details = await fetchProductById(product.id);
        if (details) {
          setFullProduct(details);
        }
      } catch (error) {
        // Silently fail - will use product without full details
      } finally {
        setIsLoadingDetails(false);
      }
    };
    loadFullDetails();
  }, [product.id]);

  // Use full product if available, otherwise use the passed product
  const activeProduct = fullProduct || product;

  // Extract variants from active product
  // Nur Varianten des gezeigten Katalogs (Workbook 2028), wie Liste und
  // Gruppe "Alle Groessen lieferbar": Auslaufgroessen (Z**, nicht im
  // Workbook) standen sonst durchgestrichen in der Karte (owner 2026-10-23,
  // 2SRS SPYDE: XS/3XL). Ohne Workbook-Variante bleiben alle.
  const variants = useMemo(() => {
    const all: any[] = (activeProduct as any).variants || [];
    if (resolveCatalogScope() !== 'workbook') return all;
    const inBook = all.filter(v => v?.in_workbook === true);
    return inBook.length ? all.filter(v => v?.in_workbook !== false) : all;
  }, [activeProduct]);
  const rawProduct = (product as any).raw || {};
  const derivedTaxonomy = product.derived_taxonomy || (rawProduct as any)?.derived_taxonomy;
  const metaInfo = (product.meta && Object.keys(product.meta).length ? product.meta : rawProduct?.meta) || {};
  const taxonomyPath = Array.isArray(derivedTaxonomy?.path) ? derivedTaxonomy.path : [];
  const taxonomySport = derivedTaxonomy?.sport;
  const taxonomyFamily = derivedTaxonomy?.product_family;

  // Drag state - desktop: center-right, mobile: bottom-center
  const isMobileV2 = window.innerWidth <= 768;
  const [dragPosition, setDragPosition] = useState(() => ({
    x: isMobileV2 ? (window.innerWidth - DIALOG_WIDTH) / 2 : window.innerWidth * 0.65 - DIALOG_WIDTH / 2,
    y: isMobileV2 ? window.innerHeight * 0.45 : window.innerHeight * 0.25 // mobile: lower half
  }));
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  // Notify parent of position changes (for connection line)
  useEffect(() => {
    if (onPositionChange) {
      // Parent callback handles change detection to prevent loops
      onPositionChange(dragPosition);
    }
  }, [dragPosition.x, dragPosition.y, onPositionChange]);

  // Variant color/size extraction — centralized in variantImageHelpers
  // (module functions are referentially stable, safe in dep arrays)
  const getColor = getVariantBaseColor;
  const getSize = getVariantSize;

  // Extract unique colors from all variants - memoized to prevent array recreation
  const allColors = useMemo(() =>
    [...new Set(variants.map(getColor).filter(Boolean))] as string[],
    [variants, getColor]
  );

  // State for selected color and size
  const [selectedColor, setSelectedColor] = useState<string>(allColors[0] || '');
  const [selectedSize, setSelectedSize] = useState<string>('');

  // State for selected image
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  // True Morph, Phase 2 (owner 2026-08-25, media 120605/120606): waehrend
  // die Box waechst, bleibt der Dock-Content stehen — der Detail-Content
  // (padding-left 536, Stage-Portal) blendet erst NACH dem Morph ein. Sonst
  // reflowt der Titel in eine Ein-Zeichen-Spalte und die Stage steht schon
  // im Viewport, waehrend die Box noch schmal ist.
  // Desktop (rechte Haelfte): kein Wachsen, der Dialog steht sofort in
  // seiner Endgroesse und faehrt als Schublade von rechts ein. Der Inhalt
  // kann dann ohne Warten erscheinen, statt 470 ms eine leere Box zu zeigen
  // (owner 2026-10-20, Video 131627).
  const drawerExpand = expanded && !heroSheet && !isMobilePortrait;
  // Einfahren nur beim Aufklappen; ein Farbwechsel danach tauscht den Inhalt
  // ohne Animation (owner 2026-10-21).
  const [drawerIntroDone, setDrawerIntroDone] = useState(false);
  useEffect(() => {
    if (!drawerExpand) { setDrawerIntroDone(false); return; }
    const t = window.setTimeout(() => setDrawerIntroDone(true), DIALOG_MORPH_SECONDS * 1000 + 50);
    return () => window.clearTimeout(t);
  }, [drawerExpand]);
  const drawerIntro = drawerExpand && !drawerIntroDone;
  const [morphSettled, setMorphSettled] = useState(false);
  useEffect(() => {
    if (!expanded) { setMorphSettled(false); return; }
    if (drawerExpand) { setMorphSettled(true); return; }
    const t = window.setTimeout(() => setMorphSettled(true), 470);
    return () => window.clearTimeout(t);
  }, [expanded, drawerExpand]);
  // Beim Schliessen laeuft die Exit-Blende des Panels; die Bildspalte liegt
  // als Portal ausserhalb und blendet ueber isPresent mit aus.
  const isPresent = useIsPresent();
  const showExpandedContent = expanded && morphSettled;

  // Reset all state when product changes
  useEffect(() => {
    setSelectedColor(allColors[0] || '');
    setSelectedSize('');
    setSelectedImageIndex(0);
  }, [product.id, allColors]);

  // Reset selected image when color changes
  useEffect(() => {
    setSelectedImageIndex(0);
  }, [selectedColor]);

  // Filter sizes based on selected color - memoized to prevent re-renders
  const availableSizes = useMemo(() => {
    return [...new Set(
      variants
        .filter((v: any) => getColor(v) === selectedColor)
        .map(getSize)
        .filter(Boolean)
    )] as string[];
  }, [selectedColor, variants, getColor, getSize]);

  // Keine Groesse vorauswaehlen: die kleinste stand markiert da, auch wenn sie
  // nicht lieferbar war (owner 2026-10-23, media 132104). Nur eine einzige
  // Groesse (Uni) wird gewaehlt; nach Farbwechsel bleibt eine gewaehlte
  // Groesse, wenn es sie auch in der neuen Farbe gibt.
  const [sizeHint, setSizeHint] = useState(false);
  useEffect(() => {
    if (availableSizes.length === 1) {
      if (selectedSize !== availableSizes[0]) setSelectedSize(availableSizes[0]);
    } else if (selectedSize && availableSizes.length > 0 && !availableSizes.includes(selectedSize)) {
      setSelectedSize('');
    }
  }, [selectedColor, availableSizes, selectedSize]);
  useEffect(() => { if (selectedSize) setSizeHint(false); }, [selectedSize]);

  // Expanded detail text (LIUS long_text, locale-aware) + video ids — used
  // by BOTH the right info column and the hero stage (video plays IN the
  // stage where the photo sits, owner 2026-08-24, 120594).
  const expandedDescText = useMemo(() => {
    const raw: any = (activeProduct as any)?.raw || {};
    const descriptions: any[] = raw?.descriptions || [];
    const LOCALE_IDS: Record<string, number> = { de: 6, fr: 20, it: 22, es: 23, en: 26, pl: 31, cs: 45 };
    const pick = (id: number) => descriptions.find((d: any) => d.language_id === id);
    const longOf = (d: any) => (d?.long_text || '').trim();
    return longOf(pick(LOCALE_IDS[locale || 'de'] ?? 6)) || longOf(pick(26)) || longOf(pick(6)) || '';
  }, [activeProduct, locale]);
  const stageVideoIds = useMemo(() => extractYouTubeIds(expandedDescText), [expandedDescText]);
  const [stageVideoId, setStageVideoId] = useState<string | null>(null);
  useEffect(() => { setStageVideoId(null); }, [product.id, expanded]);

  // Find active variant
  // Ohne gewaehlte Groesse: erste Variante der gewaehlten Farbe (nicht die
  // erste ueberhaupt, die konnte eine andere Farbe sein)
  const activeVariant = variants.find((v: any) =>
    getColor(v) === selectedColor && getSize(v) === selectedSize
  ) || variants.find((v: any) => getColor(v) === selectedColor) || variants[0];

  // Extract data
  const keyFeatures = product.key_features || [];
  const specs = product.specifications || {};
  // Material from variant data or specs
  const material = activeVariant?.material || specs.shell_material || specs.materials || null;

  // State for thumbnail images
  const [thumbnailImages, setThumbnailImages] = useState<Array<{ storageId: number | null; src: string; label: string }>>([]);
  const [thumbnailsLoading, setThumbnailsLoading] = useState(true);

  // Clear thumbnails immediately when the shown product changes — ALSO on
  // a colour-sibling swap (fullProduct changes while product.id stays):
  // the old gallery kept showing for siblings without images and a yellow
  // jersey displayed a black/white shirt (owner 2026-08-24, 120598).
  useEffect(() => {
    setThumbnailsLoading(true);
    setThumbnailImages([]);
  }, [product.id, (activeProduct as any)?.id]);

  // Load new thumbnails - filtered by selected color (supports both V1 and V2 API)
  useEffect(() => {
    const timer = setTimeout(() => {
      const images: Array<{ storageId: number | null; src: string; label: string }> = [];
      const seenStorageIds = new Set<number>();

      // All variants of the selected colour (sizes + glass/lens SKUs)
      const colorVariants = variants.filter((v: any) => getColor(v) === selectedColor);

      // V2 API: Bilder ALLER Varianten der gewählten Farbe mergen — eine
      // Farbe kann mehrere SKUs mit eigenem Bild tragen (B-20 FLAT
      // teal/white: klares Glas + Radium-Verspiegelung, owner 2026-08-25).
      // Vorher las nur colorVariants[0], das zweite Glas fehlte im Dialog.
      colorVariants.forEach((variant: any) => {
        if (variant?.images && Array.isArray(variant.images)) {
          variant.images.forEach((img: any, idx: number) => {
            const storageId = img.storage?.id || null;
            if (storageId && !seenStorageIds.has(storageId)) {
              seenStorageIds.add(storageId);
              const imageUrl = `${STORAGE_API_URL}/storage/media/${storageId}?width=130&format=webp&quality=80&trim=true`;
              images.push({
                storageId,
                src: imageUrl,
                label: img.image_path || img.role || `View ${idx + 1}`
              });
            }
          });
        }
      });

      // Fallback: V2 API variant.storage.id (single hero image je Variante)
      if (images.length === 0) {
        colorVariants.forEach((variant: any) => {
          const storageId = variant?.storage?.id;
          if (storageId && !seenStorageIds.has(storageId)) {
            seenStorageIds.add(storageId);
            const imageUrl = `${STORAGE_API_URL}/storage/media/${storageId}?width=130&format=webp&quality=80&trim=true`;
            images.push({
              storageId,
              src: imageUrl,
              label: 'Hero'
            });
          }
        });
      }

      // Fallback: V1 API image_storage_id
      if (images.length === 0) {
        colorVariants.forEach((v: any) => {
          if (v.image_storage_id && !seenStorageIds.has(v.image_storage_id)) {
            seenStorageIds.add(v.image_storage_id);
            const imageUrl = `${STORAGE_API_URL}/storage/media/${v.image_storage_id}?width=130&format=webp&quality=80&trim=true`;
            images.push({
              storageId: v.image_storage_id,
              src: imageUrl,
              label: 'Variant'
            });
          }
        });
      }

      // Final fallback: product.media (shared images)
      if (images.length === 0) {
        const media = product.media || [];
        media.forEach((m, idx) => {
          const storageId = (m as any).storage_id || null;
          const src = m.src || '';
          if (storageId && !seenStorageIds.has(storageId)) {
            seenStorageIds.add(storageId);
            images.push({ storageId, src, label: m.type || `Image ${idx + 1}` });
          } else if (src) {
            images.push({ storageId: null, src, label: m.type || `Image ${idx + 1}` });
          }
        });
      }

      setThumbnailImages(images);
      setThumbnailsLoading(false);

      // Sync with canvas: the canvas shows the product-level storage image
      // (which can be a different perspective, e.g. back view). Start the
      // gallery on that image when it exists in this variant's set so the
      // active thumb matches what the user already sees. Fallback: index 0.
      const productStorageId = (product as any).storage?.id ?? null;
      const initialIdx = productStorageId != null
        ? images.findIndex(i => i.storageId === productStorageId)
        : -1;
      setSelectedImageIndex(initialIdx >= 0 ? initialIdx : 0);
    }, 10);

    return () => clearTimeout(timer);
  }, [product.id, product.media, variants, selectedColor, getColor]);

  // Farbwechsel im grossen Dialog: bis die neuen Bilder da sind, bleiben die
  // bisherigen stehen. Vorher war die Bildspalte kurz leer und baute sich mit
  // Einfahr-Animation neu auf (owner 2026-10-21: Glitch beim Farbwechsel).
  const lastImagesRef = useRef<typeof thumbnailImages>([]);
  const imagesPending = thumbnailsLoading || (isLoadingDetails && thumbnailImages.length === 0);
  if (!imagesPending && thumbnailImages.length > 0) lastImagesRef.current = thumbnailImages;
  const allImages = imagesPending
    ? (expanded ? lastImagesRef.current : [])
    : thumbnailImages;

  // Auto-cycle through the gallery while the card is open (owner
  // 2026-08-23): advance every few seconds, but ONLY to an image whose
  // high-res file is already downloaded (isHiResReady) — never blend to a
  // still-loading image. A manual thumb click pauses the cycle for a while.
  const selectedImageIndexRef = useRef(selectedImageIndex);
  selectedImageIndexRef.current = selectedImageIndex;
  const manualHoldUntilRef = useRef(0);
  const sheetSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const photoSwipeRef = useRef<{ x: number; y: number } | null>(null);
  // The cycle keeps its own position: the variant-sync effect below may
  // snap the highlight back, and cycling from the snapped-back index would
  // pick the same image forever.
  const cyclePosRef = useRef(-1);
  const autoSelectedRef = useRef(-1);

  useEffect(() => {
    cyclePosRef.current = -1;
    autoSelectedRef.current = -1;
  }, [product.id]);

  useEffect(() => {
    // Handy: kein Weiterblaettern von selbst (owner 2026-10-18, media 131110) —
    // das wechselnde Foto wirkte wie ein anderes Hauptbild. Dort wischt man.
    if (heroSheet && !expanded) return;
    if (!onImageSelect || !isHiResReady || allImages.length < 2) return;
    const timer = setInterval(() => {
      if (Date.now() < manualHoldUntilRef.current) return;
      const cur = cyclePosRef.current >= 0 ? cyclePosRef.current : selectedImageIndexRef.current;
      for (let step = 1; step < allImages.length; step++) {
        const idx = (cur + step) % allImages.length;
        const sid = allImages[idx].storageId;
        if (!sid || !isHiResReady(sid)) continue;
        cyclePosRef.current = idx;
        autoSelectedRef.current = idx;
        setSelectedImageIndex(idx);
        onImageSelect(sid);
        break;
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [product.id, allImages, onImageSelect, isHiResReady, heroSheet, expanded]);

  // Thumbnail URL builder — width only, NO height: with trim=true the server
  // crops to (non-square) trim bounds first; forcing width+height would
  // distort the image into a square (issue #249). Aspect fit happens in CSS.
  const buildThumbUrl = (storageId: number) =>
    `${STORAGE_API_URL}/storage/media/${storageId}?width=130&format=webp&quality=80&trim=true`;

  // Ein Foto bewusst waehlen (Thumbnail, Punkt oder Wischen): Auto-Wechsel
  // pausiert, die Buehne zeigt das gewaehlte Bild.
  const selectImage = (idx: number) => {
    manualHoldUntilRef.current = Date.now() + 12000;
    cyclePosRef.current = idx;
    autoSelectedRef.current = -1;
    setSelectedImageIndex(idx);
    const sid = allImages[idx]?.storageId;
    if (onImageSelect && sid) {
      const cachedThumb = loadedThumbnails.get(buildThumbUrl(sid));
      onImageSelect(sid, cachedThumb || undefined);
    }
  };

  // Extract thumbnail URLs for ImageLoadQueue
  const thumbnailUrls = useMemo(() => {
    return allImages.map(img => {
      if (img.storageId) {
        return buildThumbUrl(img.storageId);
      }
      return img.src;
    });
  }, [allImages]);

  // Load thumbnails through ImageLoadQueue
  const { loadedImages: loadedThumbnails } = useImageQueue(thumbnailUrls, {
    group: `product-thumbnails-${product.id}`,
    priority: 200, // Low priority: Load AFTER canvas images (hero=0, LOD=1000+)
  });

  // Update selected image when variant changes (V1 API only — V2 variants
  // carry storage.id instead, but auto-jumping on V2 would fight the
  // canvas-synced initial index set in the thumbnail-load effect above).
  // Nur bei einem echten Variantenwechsel springen: vorher lief der Effekt
  // bei JEDER Bildwahl und setzte Punkt, Wischen und Thumbnail sofort auf das
  // Variantenbild zurueck (2026-10-18).
  const syncedVariantImageRef = useRef<number | null>(null);
  useEffect(() => {
    const sid = activeVariant?.image_storage_id ?? null;
    if (sid === syncedVariantImageRef.current) return;
    if (sid == null || allImages.length === 0) return;
    syncedVariantImageRef.current = sid;
    const imgIndex = allImages.findIndex(img => img.storageId === sid);
    if (imgIndex === -1) return;
    setSelectedImageIndex(imgIndex);
    // Canvas mitziehen: sonst markierte die Karte das erste Foto, waehrend
    // die Buehne noch die Handflaeche aus dem Auto-Wechsel zeigte (owner
    // 2026-10-22, ELEMENT RACEWEAR black, media 132033).
    if (imgIndex !== selectedImageIndexRef.current) onImageSelect?.(sid);
  }, [activeVariant?.image_storage_id, allImages]);

  // Notify parent when variant changes (but NOT when viewing a sibling product)
  const activeVariantId = activeVariant?.sku || activeVariant?.name || '';
  useEffect(() => {
    if (onVariantChange && activeVariant && !isSiblingView) {
      onVariantChange(activeVariant);
    }
  }, [activeVariantId, onVariantChange, activeVariant, isSiblingView]);

  // Drag handlers (mouse + touch)
  const startDrag = (clientX: number, clientY: number, target: HTMLElement, currentTarget: HTMLElement) => {
    if (target.tagName === 'BUTTON' || target.tagName === 'SELECT' || target.tagName === 'A' || target.tagName === 'INPUT') return;
    const rect = currentTarget.getBoundingClientRect();
    if (clientY - rect.top > 150) return;
    setIsDragging(true);
    setDragOffset({ x: clientX - dragPosition.x, y: clientY - dragPosition.y });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    startDrag(e.clientX, e.clientY, e.target as HTMLElement, e.currentTarget as HTMLElement);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startDrag(touch.clientX, touch.clientY, e.target as HTMLElement, e.currentTarget as HTMLElement);
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;

    const newX = e.clientX - dragOffset.x;
    const newY = e.clientY - dragOffset.y;

    // Keep dialog within viewport bounds
    const maxX = window.innerWidth - DIALOG_WIDTH;
    const maxY = window.innerHeight - 100;

    setDragPosition({
      x: Math.max(0, Math.min(newX, maxX)),
      y: Math.max(0, Math.min(newY, maxY)),
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (!isDragging) return;
    const touch = e.touches[0];
    if (!touch) return;
    const newX = touch.clientX - dragOffset.x;
    const newY = touch.clientY - dragOffset.y;
    const maxX = window.innerWidth - DIALOG_WIDTH;
    const maxY = window.innerHeight - 100;
    setDragPosition({
      x: Math.max(0, Math.min(newX, maxX)),
      y: Math.max(0, Math.min(newY, maxY)),
    });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  // Setup drag listeners (mouse + touch)
  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      window.addEventListener('touchmove', handleTouchMove, { passive: false });
      window.addEventListener('touchend', handleTouchEnd);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
        window.removeEventListener('touchmove', handleTouchMove);
        window.removeEventListener('touchend', handleTouchEnd);
      };
    }
  }, [isDragging, dragOffset]);

  // Get current storage ID
  const getCurrentStorageId = (): number | null => {
    if (selectedImageIndex >= 0 && selectedImageIndex < allImages.length) {
      return allImages[selectedImageIndex].storageId;
    }

    if (activeVariant?.image_storage_id) {
      return activeVariant.image_storage_id;
    }
    const media = product.media || [];
    const heroMedia = media.find(m => m.type === 'hero') || media[0];
    return (heroMedia as any)?.storage_id || null;
  };

  // Get high resolution image URL
  const getHighResImageUrl = (): string => {
    const storageId = getCurrentStorageId();

    if (storageId) {
      // width only — height would distort trimmed (non-square) images, see issue #249
      return `${STORAGE_API_URL}/storage/media/${storageId}?width=1300&format=webp&quality=85&trim=true`;
    }

    const media = product.media || [];
    const heroMedia = media.find(m => m.type === 'hero') || media[0];
    return heroMedia?.src || '';
  };

  // Parse features
  const parseFeatures = (): ParsedFeature[] => {
    return keyFeatures.map((featureStr: string) => {
      const parts = featureStr.split(':');
      const title = parts[0]?.trim() || featureStr;
      const subtitle = parts[1]?.trim() || '';

      let icon: ParsedFeature['icon'] = 'default';
      const lowerTitle = title.toLowerCase();
      if (lowerTitle.includes('layer') || lowerTitle.includes('protection')) icon = 'layer';
      if (lowerTitle.includes('breathable')) icon = 'breathable';
      if (lowerTitle.includes('sealed') || lowerTitle.includes('seam')) icon = 'sealed';
      if (lowerTitle.includes('compatible') || lowerTitle.includes('jacket')) icon = 'compatible';
      if (lowerTitle.includes('waterproof') || lowerTitle.includes('mm')) icon = 'waterproof';

      return { title, subtitle, icon };
    });
  };

  const features = parseFeatures();

  // Get price - handle both V1 (number) and V2 (object with gross/net) formats
  const getVariantPrice = (variant: any): string => {
    if (!variant?.price) return '';
    // V2 API: price is object { gross, net, currency }
    if (typeof variant.price === 'object' && variant.price.gross !== undefined) {
      const currency = variant.price.currency === 'EUR' ? '€' : variant.price.currency || '€';
      // gross can be null in LIUS (price not maintained) — crashed the card
      return typeof variant.price.gross === 'number' ? `${currency} ${variant.price.gross.toFixed(2)}` : '';
    }
    // V1 API: price is number
    if (typeof variant.price === 'number') {
      return `${variant.currency || '€'} ${variant.price.toFixed(2)}`;
    }
    return '';
  };

  const priceText = activeVariant?.price
    ? getVariantPrice(activeVariant)
    : (product.price?.formatted || `€ ${product.price?.value?.toFixed(2) || '0.00'}`);

  // Lagerbestand aus unserem Katalog (naechtlicher LIUS-Sync). Das alte Feld
  // is_available taugte nicht: es stand bei 36.002 von 36.003 Varianten auf true
  // und zeigte gruen „In Stock", waehrend rechnerisch nichts verfuegbar war
  // (owner 2026-09-16). stock_available = Lager minus reserviert, kann negativ
  // sein. Fuer den Bestand braucht es KEINEN Haendler-Login — der ist nur fuer
  // Preise und die Bestellbarkeit ueber den B2B-Shop noetig.
  const stockAvailable = typeof activeVariant?.stock_available === 'number'
    ? activeVariant.stock_available
    : null;
  const stockLabel = stockAvailable === null
    ? null
    : stockAvailable > 0 ? 'Auf Lager' : 'Nicht auf Lager';
  const stockTitle = stockAvailable === null
    ? 'Für diese Variante liegt kein Bestand vor'
    : stockAvailable > 0 ? t.inStockShort : t.notAvailable;

  // Get product URL
  const productUrl = activeVariant?.url || (product as any).meta?.product_url;

  const variantLabel = [selectedColor, selectedSize].filter(Boolean).join(' / ');
  // Händlerpreis + Veloconnect-Verfügbarkeit (nur angemeldet)
  const dealer = dealerPrices && activeVariant?.sku ? dealerPrices[activeVariant.sku] : undefined;
  // Genaue Stueckzahlen nur fuer angemeldete Haendler, denen der B2B-Shop
  // Mengen liefert (Kundeneinstellung im Shop); sonst "verfuegbar" bzw. unter
  // 10 "nur noch wenige" (owner 2026-11-04, media 132951)
  const exactStockAllowed = dealerActive && !!dealerPrices
    && Object.values(dealerPrices).some(d => d && d.availableQuantity !== null && d.availableQuantity !== undefined);
  const stockText = (n: number) => (exactStockAllowed ? t.available(n) : n < 10 ? t.fewLeft : t.inStockShort);
  // Liefertermin aus dem B2B-Shop (Sonja Goldmann 2026-10-21: "wann ist es
  // wieder verfuegbar"). Ein Termin in der Vergangenheit sagt nichts mehr.
  const formatRestock = (iso?: string | null): string | null => {
    if (!iso) return null;
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (d < today) return null;
    return d.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const dealerForSize = (size: string) => {
    if (!dealerPrices) return undefined;
    const v = variants.find((x: any) => getColor(x) === selectedColor && getSize(x) === size);
    return v?.sku ? dealerPrices[v.sku] : undefined;
  };
  const availabilityDot = (code: string | null | undefined, unknown?: boolean) =>
    unknown ? '#9ca3af' : !code ? null : /^(available|instock|in_stock|lieferbar)$/i.test(code) ? '#10b981' : /^(unavailable|outofstock|out_of_stock)$/i.test(code) ? '#ef4444' : '#f59e0b';
  const formatDealer = (value: number | null, currency: string) => value === null ? '–' : new Intl.NumberFormat('de-DE', { style: 'currency', currency: currency || 'EUR' }).format(value);

  const getCartImageUrl = (): string | undefined => {
    const storageId = getCurrentStorageId();
    if (storageId) {
      return `${STORAGE_API_URL}/storage/media/${storageId}?width=180&format=webp&quality=85&trim=true`;
    }
    if (allImages[selectedImageIndex]?.src) {
      return allImages[selectedImageIndex].src;
    }
    const media = product.media || [];
    return media[0]?.src;
  };

  // Groesser Dialog: Mengen je Groesse direkt ueber "Add to Cart" (owner
  // 2026-09-29, media 128484). Leer = bisheriges Verhalten (gewaehlte Groesse, 1 Stk.).
  const [sizeQty, setSizeQty] = useState<Record<string, number>>({});
  useEffect(() => { setSizeQty({}); }, [product.id, selectedColor]);
  const sizeQtyTotal = Object.values(sizeQty).reduce((a, b) => a + b, 0);
  // "XS" und "XS (53/54)" sind dieselbe Groesse — Varianten tragen beide
  // Schreibweisen; der Warenkorb rechnet ohnehin mit der Kurzform.
  const qtySizes = useMemo(() => {
    const seen = new Set<string>();
    return availableSizes.filter(size => {
      const key = size.replace(/\s*\(.*\)\s*$/, '').trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [availableSizes]);
  // Farbwechsel im grossen Dialog: bis die Daten der neuen Farbe da sind,
  // bleiben die bisherigen Groessen stehen. Sonst verschwand die Matrix kurz
  // und "Add to Cart" blitzte unter den Farben auf (owner 2026-10-21, media
  // 131823/131824).
  const lastQtySizesRef = useRef<string[]>([]);
  const detailsStale = isLoadingDetails || !fullProduct || String(fullProduct.id) !== String(product.id);
  // Dasselbe fuer die Groessen der kleinen Karte (owner 2026-10-22, media 131985)
  const lastSizesRef = useRef<string[]>([]);
  if (availableSizes.length > 0) lastSizesRef.current = availableSizes;
  const shownSizes = detailsStale && availableSizes.length === 0 ? lastSizesRef.current : availableSizes;
  const sizesPending = expanded && detailsStale && qtySizes.length === 0;
  if (qtySizes.length > 0) lastQtySizesRef.current = qtySizes;
  const matrixSizes = sizesPending ? lastQtySizesRef.current : qtySizes;
  const stockForSize = (size: string): number | null => {
    const key = size.replace(/\s*\(.*\)\s*$/, '').trim();
    let total: number | null = null;
    // Nur Varianten derselben Kollektion wie die gewaehlte: EXT Enduro Jacket
    // fuehrt jede Groesse zweimal (2028 ohne Bestand, alte A*-Nummer mit
    // Bestand), das Badge zeigte "S: Nicht auf Lager · 5 von 5 Groessen
    // lieferbar" (Review 2026-10-21).
    const workbook = (activeVariant as any)?.in_workbook;
    for (const v of variants as any[]) {
      if (getColor(v) !== selectedColor) continue;
      if (typeof workbook === 'boolean' && typeof v.in_workbook === 'boolean' && v.in_workbook !== workbook) continue;
      if (String(getSize(v) || '').replace(/\s*\(.*\)\s*$/, '').trim() !== key) continue;
      if (typeof v.stock_available === 'number') total = (total ?? 0) + Math.max(0, v.stock_available);
    }
    return total;
  };
  // Das Badge oben meint die gewaehlte Groesse. Ohne Groessenangabe las es
  // sich wie "das Produkt ist nicht da", obwohl L/XL/2XL auf Lager waren
  // (owner 2026-10-20, media 131620). Deshalb Groesse nennen und, wenn sie
  // fehlt, wie viele Groessen der Farbe lieferbar sind.
  const selectedSizeShort = String(selectedSize || '').replace(/\s*\(.*\)\s*$/, '').trim();
  const sizesInStock = qtySizes.filter(size => (stockForSize(size) ?? 0) > 0).length;
  const shortSize = (size: string) => size.replace(/\s*\(.*\)\s*$/, '').trim();
  // Warenkorbzeilen sind je Farbe; ohne passende Farbe zaehlt die einzige Zeile.
  const cartSizes = useMemo(() => {
    const key = (selectedColor || '').toLowerCase();
    const lines = cartLines.filter(line => (line.color || '').toLowerCase() === key);
    const use = lines.length > 0 ? lines : (cartLines.length === 1 && !cartLines[0].color ? cartLines : []);
    const total: Record<string, number> = {};
    for (const line of use) {
      for (const [size, qty] of Object.entries(line.sizes)) total[shortSize(size)] = (total[shortSize(size)] || 0) + qty;
    }
    return total;
  }, [cartLines, selectedColor]);
  const cartSummary = Object.entries(cartSizes).filter(([, qty]) => qty > 0);
  // Kurz und eindeutig: ganzes Produkt, nicht nur die gewaehlte Groesse; die
  // Groessen selbst zeigen gruen/durchgestrichen (owner 2026-10-21, media 131901)
  const stockBadgeText = (() => {
    if (!stockLabel) return null;
    if (qtySizes.length > 1) {
      if (sizesInStock === 0) {
        const restock = formatRestock(dealer?.expectedDeliveryDate);
        return restock ? t.notDeliverableUntil(restock) : t.notDeliverable;
      }
      if (sizesInStock >= qtySizes.length) return t.allSizesDeliverable;
      return t.sizesDeliverable(sizesInStock, qtySizes.length);
    }
    return stockAvailable !== null && stockAvailable > 0 ? (exactStockAllowed ? t.deliverable(stockAvailable) : stockText(stockAvailable)) : t.notDeliverable;
  })();
  // gruen = alles lieferbar, gelb = teilweise, rot = nichts
  const stockBadgeColor = stockAvailable === null && qtySizes.length <= 1
    ? 'rgba(255,255,255,0.65)'
    : qtySizes.length > 1
      ? (sizesInStock === 0 ? '#ef6b5b' : sizesInStock >= qtySizes.length ? '#3fbf6f' : '#f5b041')
      : (stockAvailable ?? 0) > 0 ? '#3fbf6f' : '#ef6b5b';
  const bumpSizeQty = (size: string, delta: number) =>
    setSizeQty(prev => {
      const next = Math.max(0, Math.min(999, (prev[size] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[size]; else copy[size] = next;
      return copy;
    });

  const addToCartRef = useRef<HTMLButtonElement | null>(null);
  const handleAddToCart = () => {
    // Einzelbestellung braucht eine bewusst gewaehlte Groesse
    const matrixOrder = onBuy && showExpandedContent && sizeQtyTotal > 0;
    if (!matrixOrder && availableSizes.length > 1 && !selectedSize) {
      setSizeHint(true);
      return;
    }
    soundService.tick();
    // Partikel vom Knopf zum Warenkorb
    const r = addToCartRef.current?.getBoundingClientRect();
    if (r && onBuy) flyToCart({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, Math.max(1, sizeQtyTotal));
    if (onBuy && showExpandedContent && sizeQtyTotal > 0) {
      for (const [size, quantity] of Object.entries(sizeQty)) {
        if (quantity <= 0) continue;
        // Eine Warenkorbzeile je Farbe: der Schluessel haengt an der Variante,
        // die Groesse lebt in der Matrix der Zeile.
        onBuy({
          product,
          variant: activeVariant,
          priceText,
          imageUrl: getCartImageUrl(),
          variantLabel: variantLabel || undefined,
          size,
          quantity,
          availableSizes: availableSizes.length ? availableSizes : undefined,
        });
      }
      // Eingabe leeren (sonst bestellt ein zweiter Klick doppelt); was im
      // Warenkorb liegt, zeigt jede Groessen-Kachel weiter an (owner 2026-10-21).
      setSizeQty({});
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 1800);
      return;
    }
    if (onBuy) {
      onBuy({
        product,
        variant: activeVariant,
        priceText,
        imageUrl: getCartImageUrl(),
        variantLabel: variantLabel || undefined,
        // The cart is a size matrix — hand it the chosen size and the clean
        // size list (issue #1303: quantity landed nowhere visible).
        size: selectedSize || undefined,
        availableSizes: availableSizes.length ? availableSizes : undefined,
      });
    }
  };

  const handleShowInHP = () => {
    if (productUrl) {
      window.open(productUrl, '_blank', 'noopener');
    }
  };

  // Parse product name: Remove "O'NEAL" if first word, split first word (thin) from rest (bold)
  const parseProductName = (name: string): { firstWord: string; restWords: string } => {
    let words = name.trim().split(/\s+/);

    // Remove O'NEAL if it's the first word (case insensitive)
    if (words.length > 0 && words[0].toUpperCase().replace(/'/g, '').replace(/-/g, '') === 'ONEAL') {
      words = words.slice(1);
    }

    if (words.length === 0) {
      return { firstWord: '', restWords: '' };
    }

    const firstWord = words[0];
    const restWords = words.slice(1).join(' ');

    return { firstWord, restWords };
  };

  const { firstWord: productFirstWord, restWords: productRestWords } = parseProductName(product.name);

  // Hero dock title (design 2026-08-23): series / MODEL / colour from the
  // structured fields, not guessed from the name. "2SRS Helmet RUSH" ->
  // series "2SRS", model "RUSH" (line prefix and generic nouns stripped).
  const heroTitle = useMemo(() => {
    const line: string = rawProduct.product_line || '';
    const design: string = rawProduct.design_group || product.name || '';
    let model = line ? design.replace(new RegExp('^' + line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '') : design;
    model = model.replace(/\b(Helmet|Helm|Youth|Glove|Gloves|Jersey|Pants|Pant|Boot|Boots|Goggle|Jacket|Polyacrylite|Hyperlite|Fidlock®?)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    // Marketing copy as design_group ("SUPERLEICHTER MX MIT NUR 1.150
    // GRAMM - 8SRS", 120531): drop a trailing "- <series>" echo and cap
    // the headline at a card-sized length.
    if (line) model = model.replace(new RegExp('\\s*[-–]\\s*' + line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i'), '').trim();
    if (model.length > 42) {
      const cut = model.slice(0, 42);
      model = cut.slice(0, Math.max(20, cut.lastIndexOf(' '))) + '…';
    }
    if (!model) model = line || design;
    // "7SRS" series + "7SRS" model rendered as "7SRS 7SRS" — drop the
    // series line when it adds nothing.
    const series = line && line.trim().toLowerCase() !== model.trim().toLowerCase() ? line : '';
    return { series, model, colour: (rawProduct.color_name || '') as string };
  }, [rawProduct.product_line, rawProduct.design_group, rawProduct.color_name, product.name]);

  // Hero dock badges (design 2026-08-23): only what the data really carries.
  // Weight = the selected variant's (helmets differ by size, 2087-2117 g),
  // falling back to the first variant with one. Size range = first to last
  // size as the API orders them; helmets carry head circumference in
  // brackets ("XS (53/54)" … "2XL (63/64)") -> "53-64 cm", apparel -> "S-2XL".
  const heroBadges = useMemo(() => {
    const out: { label: string; value: string }[] = [];
    const w = activeVariant?.weight_grams ?? variants.find((v: any) => v.weight_grams > 0)?.weight_grams;
    if (w > 0) out.push({ label: 'Gewicht', value: `${Math.round(w)} g` });
    const sizes: string[] = variants.map((v: any) => v.size).filter((x: any) => typeof x === 'string' && x.trim());
    if (sizes.length >= 2) {
      const first = sizes[0], last = sizes[sizes.length - 1];
      const cm = (t: string) => t.match(/\((\d+)\s*\/\s*(\d+)\)/);
      const a = cm(first), b = cm(last);
      out.push({
        label: 'Größen',
        value: a && b ? `${a[1]}–${b[2]} cm` : `${first.replace(/\s*\(.*$/, '')}–${last.replace(/\s*\(.*$/, '')}`,
      });
    } else if (sizes.length === 1) {
      out.push({ label: 'Größe', value: sizes[0] });
    }
    return out;
  }, [activeVariant?.weight_grams, variants]);

  // Icon mapping
  const getFeatureIcon = (icon: ParsedFeature['icon']) => {
    const iconMap = {
      layer: (
        <svg className="feature-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ),
      breathable: (
        <svg className="feature-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M9 18V5l12-2v13M6 14v4M3 16v2" />
        </svg>
      ),
      sealed: (
        <svg className="feature-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      ),
      compatible: (
        <svg className="feature-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      ),
      waterproof: (
        <svg className="feature-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
        </svg>
      ),
      default: (
        <svg className="feature-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ),
    };

    return iconMap[icon];
  };

  // Geometrie-Ziel des Morphs — von animate UND initial geteilt.
  // Expanded: buendig mit der Unterkante, nur die oberen Ecken rund
  // (owner 2026-08-24).
  // Titel einzeilig in fester Groesse (owner 2026-10-22, media 131984-6):
  // Vorher wurde er stufenweise kleiner, bis die Karte passte. Fehlten beim
  // Farbwechsel Thumbnails oder Groessen noch, sprang er auf 56px und
  // zweizeilig. Zu lange Namen kuerzt eine Ellipse in der Mitte.
  const panelRef = useRef<HTMLDivElement | null>(null);
  const heroModelRef = useRef<HTMLDivElement | null>(null);
  const heroLine = heroDock && !expanded && !heroSheet;
  const [heroModelText, setHeroModelText] = useState(heroTitle.model);
  useLayoutEffect(() => {
    const model = heroModelRef.current;
    const full = heroTitle.model;
    if (!model || !heroLine) { setHeroModelText(full); return; }
    const fitText = () => {
      const cs = getComputedStyle(model);
      const avail = model.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (avail <= 0 || !model.parentElement) { setHeroModelText(full); return; }
      // Messen im DOM mit derselben Klasse: Canvas kannte die Webschrift
      // nicht und kuerzte zu frueh.
      const probe = document.createElement('div');
      probe.className = model.className;
      probe.style.cssText = 'position:absolute;visibility:hidden;width:max-content;padding:0;left:-9999px;top:0';
      model.parentElement.appendChild(probe);
      const width = (t: string) => { probe.textContent = t; return probe.offsetWidth; };
      const done = (t: string) => { probe.remove(); setHeroModelText(t); };
      if (width(full) <= avail) { done(full); return; }
      const middle = (keep: number) => {
        const head = Math.ceil(keep / 2);
        return full.slice(0, head).trimEnd() + '…' + full.slice(full.length - (keep - head)).trimStart();
      };
      let lo = 1, hi = full.length - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (width(middle(mid)) <= avail) lo = mid; else hi = mid - 1;
      }
      done(middle(lo));
    };
    fitText();
    // Die Karte faehrt erst auf ihre Breite auf, die Webschrift laedt nach:
    // bei jeder Breitenaenderung neu messen.
    let lastW = model.clientWidth;
    const ro = new ResizeObserver(() => {
      if (model.clientWidth !== lastW) { lastW = model.clientWidth; fitText(); }
    });
    ro.observe(model);
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) fitText(); });
    return () => { alive = false; ro.disconnect(); };
  }, [heroTitle.model, heroLine]);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || !heroLine) {
      if (panel) panel.style.overflowY = '';
      return;
    }
    // Sehr niedriges Fenster: lieber scrollen (Badges werden dann
    // abgeschnitten) als einen unerreichbaren Close-Button.
    const fit = () => {
      panel.style.overflowY = '';
      if (panel.scrollHeight > panel.clientHeight + 1) panel.style.overflowY = 'auto';
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });

  // Lage und Groesse der zugeklappten Karte (owner 2026-10-13, media 130459).
  // Alles folgt allein aus der Fenstergroesse und steht deshalb schon beim
  // ersten Rendern fest: keine Messung, kein Nachkorrigieren, kein Wandern.
  // - Feste Hoehe (640 px): Lage haengt nicht mehr vom Inhalt ab, der erst
  //   nachlaedt. Die Knoepfe sitzen per margin-top:auto unten; reicht der
  //   Platz nicht, verkleinert die Titel-Anpassung oben die Schrift.
  // - Optische Mitte: vom freien Raum der Buehne (Kopfzeile bis Unterkante)
  //   liegen 40 % ueber und 60 % unter der Karte, mindestens 88 px unten.
  // - Hohe Bildschirme: die Karte waechst gleichmaessig (scale), bis sie 62 %
  //   der Buehnenhoehe einnimmt, hoechstens 1,3x. Das Layout rechnet weiter
  //   mit 340 px (heroDockShift); x gleicht das Wachstum nach links aus.
  // Der Anker bleibt unten rechts, das Aufklappen morpht aus derselben Ecke.
  const DOCK_WIDTH = 340;
  const DOCK_HEIGHT = 640;
  const [, setViewportTick] = useState(0);
  useEffect(() => {
    const onResize = () => setViewportTick(t => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const dockActive = heroDock && !heroSheet && !isMobilePortrait && !expanded;
  const dockGeometry = (() => {
    const header = document.querySelector('.pf-header');
    const stageTop = header ? header.getBoundingClientRect().bottom : 49;
    const stageHeight = window.innerHeight - stageTop;
    const scale = Math.min(1.3, Math.max(1, (stageHeight * 0.62) / DOCK_HEIGHT));
    const height = Math.min(DOCK_HEIGHT, (stageHeight - 88 - 24) / scale);
    const visual = height * scale;
    const visualBottom = Math.max(88, (stageHeight - visual) * 0.6);
    // scale wirkt um die Mitte der Hoehe: die sichtbare Unterkante liegt um
    // die halbe Differenz tiefer als die des Layouts.
    const bottom = visualBottom + (visual - height) / 2;
    return { bottom: Math.round(bottom), height: Math.round(height), scale: Math.round(scale * 1000) / 1000 };
  })();
  const dockScale = dockActive ? dockGeometry.scale : 1;
  // Mittig im freien Raum neben dem Produkt. Nur je Produktart und
  // Fenstergroesse neu: beim Blaettern durch Helme bleibt die Karte stehen,
  // auch wenn die Fotos ein paar Pixel verschieden breit sind.
  const dockType = String((product as any).raw?.properties?.product_type ?? (product as any).raw?.product_type ?? '');
  const dockInset = useMemo(() => {
    const inset = getDockInset?.(String(product.id), DOCK_WIDTH * dockGeometry.scale);
    return inset == null ? 208 : Math.round(Math.min(360, Math.max(96, inset)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dockType, window.innerWidth, window.innerHeight, dockGeometry.scale]);
  // Aufgeklappt (Desktop) liegt der Dialog gross und zentriert ueber allem,
  // 150 px Rand auf jeder Seite, ohne Stimmungsbild (owner 2026-10-21;
  // vorher rechte Bildschirmhaelfte mit Stimmungsbild links, 2026-10-20).
  const expandedGeometry = expandedDialogGeometry();
  const halfScreen = expanded && !(heroSheet || isMobilePortrait);

  const morphTarget = {
    bottom: halfScreen ? 0 : expanded ? 0 : (heroSheet || isMobilePortrait ? 8 : heroDock ? dockGeometry.bottom : 88),
    right: heroSheet || isMobilePortrait ? 8 : halfScreen ? expandedGeometry.marginX : dockInset,
    scale: dockScale,
    x: -DOCK_WIDTH * (dockScale - 1),
    // Aufgeklappt sitzt der Dialog unten am Rand: unten keine Rundung
    borderBottomLeftRadius: expanded ? 0 : 6,
    borderBottomRightRadius: expanded ? 0 : 6,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    width: heroSheet || isMobilePortrait
      ? undefined
      : (expanded ? expandedGeometry.width : DOCK_WIDTH),
    maxHeight: heroSheet || isMobilePortrait
      ? (expanded ? Math.round(window.innerHeight * 0.9) - 16 : Math.round(window.innerHeight * 0.5))
      : (expanded ? expandedGeometry.height : heroDock ? dockGeometry.height : window.innerHeight - 150),
    height: heroSheet || isMobilePortrait
      ? undefined
      : (expanded ? expandedGeometry.height : heroDock ? dockGeometry.height : undefined),
    // Schraeg nur beim Hereinkommen (initial), dann gerade: auf -7deg zeichnete
    // Chrome den Text als Bitmap und er wirkte unscharf (owner 2026-10-21,
    // media 131760).
    rotateY: 0,
    transformPerspective: 1400,
  };

  // Merken gehoert zu den Kaufaktionen, nicht neben das Schliessen-Kreuz
  // (owner 2026-12-15)
  const favoriteButton = onToggleFavorite && (
    <button type="button" className={`pom-fav ${isFavorite ? 'on' : ''}`} onClick={onToggleFavorite}
      aria-pressed={isFavorite} aria-label={isFavorite ? 'Von der Merkliste entfernen' : 'Auf die Merkliste'} title={isFavorite ? 'Von der Merkliste entfernen' : 'Auf die Merkliste'}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.5 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.5 3.3 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4z" /></svg>
    </button>
  );

  // Farben (waehlbar, wechselt zum Geschwister-Produkt)
  const renderColors = () => {
    const activeRaw = (activeProduct as any)?.raw || {};
    const siblings: any[] = activeRaw?.siblings || [];
    const currentColor = activeRaw?.color_name || selectedColor;
    const currentId = activeRaw?.id;

    // Stabile Liste: Farben aus dem Katalog, sonst aktuelle Farbe + API-Geschwister
    const options: Array<{ id: number | string; color_name: string; storageId?: number }> = [];
    if (colorOptions && colorOptions.length > 1) {
      for (const opt of colorOptions) options.push({ id: opt.id, color_name: opt.colorName, storageId: opt.storageId });
    } else {
      if (currentColor) options.push({ id: currentId ?? 'current', color_name: currentColor });
      for (const sib of siblings) {
        options.push({ id: sib.id, color_name: sib.color_name });
      }
    }
    if (options.length === 0) return null;
    // Handy-Karte: eine einzige Farbe steht schon im Titel — die Zeile
    // kostete den Platz, der „Add to Cart“ unter den Rand schob.
    if (heroSheet && !expanded && options.length === 1) return null;
    // Karte neben der Buehne: die Farben sind die eigentliche Auswahl und
    // stehen gross oben, statt der Ansichten (owner 2026-12-15, media 141325).
    if (heroLine && options.length === 1) return null;
    const columns = options.length <= 3 ? 3 : options.length <= 8 ? 4 : 5;

    return (
      <div className={heroLine ? 'pom-color-hero' : undefined} style={{ flex: '0 1 auto', minWidth: 0 }}>
        {!heroLine && <div style={{ fontSize: '10px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.8, marginBottom: '6px' }}>
          {t.color}: <span style={{ opacity: 1 }}>{uiColor(String(currentColor || ''), locale)}</span>
        </div>}
        {/* Grosser Dialog: hoechstens drei Farben je Zeile, sonst liefen
            sieben Farben quer ueber die Seite (owner 2026-10-22, media 132036) */}
        <div className={showExpandedContent ? 'pom-color-grid' : undefined} style={showExpandedContent
          ? { display: 'grid', gap: '6px' }
          : heroLine ? { display: 'grid', gap: '6px', gridTemplateColumns: `repeat(${columns}, 1fr)` }
          : { display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {options.map((opt) => {
            const isActive = String(opt.id) === String(currentId ?? product.id) || (opt.id === 'current' && options.length === 1);
            const thumb = opt.storageId
              ? `${STORAGE_API_URL}/storage/media/${opt.storageId}?width=${heroLine ? 240 : 120}&format=webp&quality=80&trim=true`
              : null;
            return (
              <button
                key={String(opt.id)}
                type="button"
                disabled={isActive}
                onClick={async () => {
                  if (isActive || opt.id === 'current') return;
                  // Prefer a real re-selection: canvas, stage and card
                  // then all show the SAME product. In-card sibling view
                  // only when the sibling is not on the current level.
                  if (onSiblingSelect && onSiblingSelect(opt.id)) return;
                  setIsSiblingView(true);
                  const sibProduct = await fetchProductById(opt.id as number);
                  if (sibProduct) {
                    setFullProduct(sibProduct);
                    setSelectedImageIndex(0);
                  }
                }}
                style={thumb ? {
                  // Vorschaubild je Farbe: Hauptbild des Produkts in dieser Farbe
                  ...(heroLine ? { width: '100%', minWidth: 0, aspectRatio: '1 / 1' } : { width: 56, height: 56 }), padding: 4, borderRadius: 'var(--pom-r)',
                  border: isActive ? '2px solid #ff6b00' : '1px solid rgba(255,255,255,0.25)',
                  background: colorThumbBackground(opt.color_name),
                  cursor: isActive ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                } : {
                  padding: '6px 12px', fontSize: '11px', borderRadius: 'var(--pom-r)',
                  border: isActive ? '2px solid #ff6b00' : '1px solid rgba(255,255,255,0.25)',
                  background: isActive ? 'rgba(255,107,0,0.18)' : 'rgba(255,255,255,0.08)',
                  color: isActive ? '#fff' : 'rgba(255,255,255,0.85)',
                  fontWeight: isActive ? 600 : 400,
                  cursor: isActive ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
                className={thumb ? 'pom-color-thumb' : undefined}
                title={uiColor(String(opt.color_name || ''), locale)}
                aria-label={uiColor(String(opt.color_name || ''), locale)}
              >
                {thumb
                  ? <img src={thumb} alt={opt.color_name} loading="lazy" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                  : uiColor(String(opt.color_name || ''), locale)}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <motion.div
      ref={panelRef}
      className={`pom-info-panel pom-panel-standalone ${heroDock ? 'pom-hero-dock' : ''} ${heroSheet && !expanded ? 'pom-hero-sheet' : ''} ${showExpandedContent ? 'pom-expanded' : ''} ${drawerIntro ? 'pom-drawer' : ''} ${drawerExpand && drawerIntroDone ? 'pom-intro-done' : ''}`}
      style={{
        position: 'fixed',
        // ANCHOR NEVER MOVES (fluid morph, owner 2026-08-24): the dock card
        // is pinned bottom-right; expanding interpolates width/height from
        // that same corner — up and to the left. The sheet keeps its
        // bottom strip anchors and grows upward.
        left: heroSheet || isMobilePortrait ? '8px' : 'auto',
        // right wird animiert (morphTarget): aufgeklappt buendig am Rand.
        top: 'auto',
        transform: undefined,
        boxSizing: 'border-box',
        cursor: heroDock ? 'default' : isDragging ? 'grabbing' : 'grab',
        userSelect: isDragging ? 'none' : 'auto',
        fontSize: isMobilePortrait ? '12px' : '11px',
        // heroSheet scrollt: mit 'hidden' war 'Mehr Details' unterhalb der
        // Sheet-Kante unerreichbar (Befund 2026-08-25 bei media 120674).
        overflowY: expanded ? 'auto' : heroSheet ? 'auto' : isMobilePortrait ? 'auto' : 'visible',
        // Aufgeklappt muss die Karte das fest positionierte Bildfeld (top
        // 14vh+20px, bottom 20px) immer umschliessen. Nur mit maxHeight blieb sie
        // bei wenig Text niedrig, und das Bildfeld ragte oben heraus (owner
        // 2026-09-22, media 125880/125881). Bewusst im festen Stil, nicht im
        // animierten morphTarget: dort kam minHeight beim Aufklappen als 0 an.
        minHeight: halfScreen ? expandedGeometry.height : undefined,
        ...(halfScreen ? { ['--pom-stage-w' as string]: `${expandedGeometry.stageWidth}px` } : {}),
      }}
      animate={{
        opacity: 1,
        ...morphTarget,
      }}
      // Mount = fertige Geometrie, nur Opacity faded ein. Ohne das startet
      // Framer beim Layout-Wert (width:auto = breit) und morpht sichtbar
      // auf 340px zusammen (owner 2026-08-25, media 120605).
      initial={{ ...morphTarget, rotateY: !isMobilePortrait && !expanded ? -7 : 0, opacity: 0 }}
      // Steht die Karte gerade, ohne Perspektive: mit perspective() bleibt der
      // Transform 3D, Chrome rastert die Karte in Layoutgroesse und skaliert
      // das Bitmap um dockScale hoch, der Text wirkt unscharf (owner
      // 2026-10-21, media 131791).
      transformTemplate={(latest, generated) => (
        parseFloat(String(latest.rotateY ?? 0)) === 0
          ? generated.replace(/perspective\([^)]*\)\s*/g, '').trim() || 'none'
          : generated
      )}
      exit={{ opacity: 0 }}
      transition={drawerExpand ? {
        // Schublade: Geometrie springt, das Einfahren macht die CSS-Klasse
        // pom-drawer (translate + opacity, im Takt des Stimmungsbilds).
        duration: 0,
        opacity: { duration: DIALOG_MORPH_SECONDS, ease: DIALOG_MORPH_EASE },
      } : {
        duration: DIALOG_MORPH_SECONDS,
        ease: DIALOG_MORPH_EASE,
        opacity: { duration: 0.3 },
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={handleMouseDown}
      onTouchStart={(e) => {
        if (heroSheet && onStepProduct && e.touches.length === 1) {
          sheetSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }
        handleTouchStart(e);
      }}
      onTouchEnd={(e) => {
        const start = sheetSwipeRef.current;
        sheetSwipeRef.current = null;
        if (!start || !heroSheet || !onStepProduct || expanded) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        // Horizontal swipe on the sheet = next/previous product (owner
        // 2026-08-24: "am Dialog links und rechts wischen").
        if (Math.abs(dx) > 60 && Math.abs(dy) < 40) onStepProduct(dx < 0 ? 1 : -1);
      }}
    >
      {/* Action buttons - top right on mobile, close only on desktop */}
      <div className="pom-close-row" style={{
        position: 'absolute',
        top: '6px',
        right: '6px',
        display: 'flex',
        gap: '4px',
        zIndex: 10,
      }}>
        {isMobilePortrait && !heroSheet && (
          <button className="pom-button pom-button-primary" onClick={handleAddToCart} style={{ fontSize: '10px', padding: '4px 10px', borderRadius: 'var(--pom-r)' }}>
            Cart
          </button>
        )}
        {isMobilePortrait && !heroSheet && favoriteButton}
        <button className="pom-close" onClick={expanded && onCollapse ? onCollapse : onClose} aria-label="Close" style={{ position: 'static', flex: '0 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={18} />
        </button>
      </div>

      {/* Expanded: hero stage — the big dialog exists to PRESENT the
          product (owner 2026-08-24). Large active image on a white stage,
          thumbs below it; the outer mini strip hides via CSS. */}
      {showExpandedContent && allImages.length === 0 && !thumbnailsLoading && (
        <div className="pom-expanded-hero pom-expanded-hero-empty">
          <span>{t.noImage}</span>
        </div>
      )}
      {showExpandedContent && allImages.length > 0 && (() => {
        const active = allImages[Math.max(0, Math.min(selectedImageIndex, allImages.length - 1))];
        // Dieselbe Adresse wie das Hero-Bild im Canvas (1300 px): liegt dann
        // schon im Browser- und Server-Cache. Mit 1000 px rechnete der Server
        // das Bild beim ersten Oeffnen neu, rund 4 s (owner 2026-10-22, media 132027).
        const heroSrc = active?.storageId
          ? `${STORAGE_API_URL}/storage/media/${active.storageId}?width=1300&format=webp&quality=85&trim=true`
          : active?.src;
        // Bildspalte im Dialog, scrollt mit ihm: Hauptbild oben, die weiteren
        // Bilder darunter zwei pro Zeile nach unten (owner 2026-10-21, media
        // 131812). Vorher fest am Bildschirm mit seitlich scrollender Leiste.
        // Links und rechts scrollen getrennt (owner 2026-10-21): die Bildspalte
        // klebt oben im Dialog (sticky) und scrollt in sich; rechts scrollt der
        // Dialog. Negative Raender nehmen ihr den Platz im Spaltenfluss, sodass
        // rechts der Inhalt wie bisher oben beginnt.
        const stageHeight = expandedGeometry.height - 20;
        const stageStyle: React.CSSProperties = isMobilePortrait ? {} : {
          position: 'sticky',
          top: '20px',
          // Nur senkrecht kleben: mit left aus der CSS haelt sticky die Spalte
          // im Inhaltsbereich rechts fest
          left: 'auto',
          bottom: 'auto',
          order: -2,
          flex: '0 0 auto',
          alignSelf: 'flex-start',
          width: `${expandedGeometry.stageWidth}px`,
          height: `${stageHeight}px`,
          marginLeft: `-${expandedGeometry.stageWidth + 24}px`,
          // Der Dialog hat aufgeklappt oben keinen Innenrand (sticky bleibt im
          // Inhaltsbereich): die Spalte steht 20 px unter der Kante, rechts
          // beginnt der Text nach ihren 34 px Restplatz plus Spaltenabstand.
          marginTop: '20px',
          marginBottom: `-${stageHeight + 4}px`,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
        };
        const pickStageImage = (idx: number) => {
          const img = allImages[idx];
          setStageVideoId(null);
          manualHoldUntilRef.current = Date.now() + 12000;
          cyclePosRef.current = idx;
          autoSelectedRef.current = -1;
          setSelectedImageIndex(idx);
          if (onImageSelect && img?.storageId) {
            const cachedThumb = loadedThumbnails.get(buildThumbUrl(img.storageId));
            onImageSelect(img.storageId, cachedThumb || undefined);
          }
        };
        // Merkmale mit Icon unter dem Bild (Entwurf media 131843), sobald der
        // Katalog sie liefert (features: [{key, title, subtitle}])
        const stageFeatures: Array<{ key: string; title: string; subtitle?: string }> =
          Array.isArray(rawProduct.features) ? rawProduct.features.slice(0, 4) : [];
        const attrVal = (k: string) => { const v = (product as any).attributes?.[k]?.value ?? rawProduct.properties?.[k]; return Array.isArray(v) ? v.join(',') : v != null ? String(v) : ''; };
        const ranked = rankStageBackgrounds(bgStyles, {
          productType: attrVal('product_type'),
          sport: attrVal('sport'),
          text: [product.name, attrVal('product_line'), attrVal('category_primary'), attrVal('presentation_category')].join(' '),
          colorName: rawProduct.color_name || attrVal('color_name'),
          heightCm: (() => {
            const fromCatalog = Number(rawProduct.dimensions?.height_cm ?? (attrVal('height_cm') || 0));
            if (fromCatalog > 0) return fromCatalog;
            const slot = outfitSlotFrom(attrVal('product_type'), attrVal('body_part'), product.name || '');
            return slot ? OUTFIT_SLOTS[slot].h : undefined;
          })(),
        });
        const bgStyle = bgPick && bgPick.id === String(product.id) ? bgPick.style : (ranked[0] ?? DEFAULT_STAGE_BACKGROUND);
        const stageBgUrl = stageBackground ?? stageBackgroundUrl(bgStyle, product.id, undefined, bgStyles);
        // Am Boden stehen nur Teile, die auch real am Boden stehen (Hose,
        // Stiefel); Jersey, Jacke, Helm, Brille schweben mittig (owner
        // 2026-10-21, media 131889)
        const floorSlot = outfitSlotFrom(attrVal('product_type'), attrVal('body_part'), product.name || '');
        const standsOnFloor = floorSlot === 'pants' || floorSlot === 'boot';
        const stageThumbBg = stageBgUrl ? `url(${stageBgUrl.replace('width=1200', 'width=300')})` : '';
        const stage = (
          <div
            className={`pom-expanded-hero ${isMobilePortrait ? '' : 'pom-stage-flow'} ${drawerIntro ? 'pom-drawer-stage' : ''} ${drawerExpand && drawerIntroDone ? 'pom-intro-done' : ''}`}
            style={{
              ...stageStyle,
              zIndex: 10002,
              animation: isPresent ? undefined : `pomStageOut ${DIALOG_MORPH_SECONDS}s cubic-bezier(${DIALOG_MORPH_EASE.join(',')}) forwards`,
            }}
          >
            <div
              className={`pom-stage-main ${!stageBgUrl && bgStyle === 'clear' ? 'pom-stage-clear' : ''}`}
              // Hintergrundbild hinter dem freigestellten Produkt (Hintergrund-
              // Matrix BG01-BG11, owner 2026-10-21); ohne Bild die weisse Karte
              style={stageBgUrl ? { backgroundImage: `url(${stageBgUrl})` } : undefined}
            >
            <div className="pom-stage-bgpick" role="group" aria-label={t.background}>
              {bgStyles.map(st => (
                <button key={st.id} type="button" title={st.label}
                  className={`pom-stage-bgdot ${st.id === 'clear' ? 'pom-stage-bgdot-clear' : ''} ${bgStyle === st.id ? 'active' : ''}`}
                  style={st.storageIds[0] ? { backgroundImage: `url(${STAGE_BACKGROUND_BASE}/storage/media/${st.storageIds[0]}?width=60&format=webp&quality=60)` } : undefined}
                  onClick={() => chooseBgStyle(st.id)} />
              ))}
            </div>
            {stageVideoId ? (
              <iframe
                className="pom-expanded-hero-video"
                src={`https://www.youtube-nocookie.com/embed/${stageVideoId}?autoplay=1`}
                title="Produktvideo"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <>
                {stageBgUrl && standsOnFloor && <span className="pom-stage-shadow" aria-hidden="true" />}
                <ZoomableImage className={`pom-expanded-hero-img ${stageBgUrl ? (standsOnFloor ? 'pom-grounded' : 'pom-floating') : ''}`} src={heroSrc} alt={product.name} />
              </>
            )}
            {allImages.length > 1 && !stageVideoId && (
              <>
                <button type="button" className="pom-stage-arrow prev" aria-label="Vorheriges Bild"
                  onClick={() => pickStageImage((selectedImageIndex - 1 + allImages.length) % allImages.length)}><Icon name="arrowLeft" size={18} /></button>
                <button type="button" className="pom-stage-arrow next" aria-label="Nächstes Bild"
                  onClick={() => pickStageImage((selectedImageIndex + 1) % allImages.length)}><Icon name="arrowRight" size={18} /></button>
              </>
            )}
            </div>
            <div className={`pom-expanded-hero-thumbs ${!stageBgUrl && bgStyle !== 'clear' ? 'pom-thumbs-white' : ''}`}>
              {stageVideoIds.map(id => (
                <button
                  key={`video-${id}`}
                  type="button"
                  className={`pom-expanded-thumb pom-expanded-thumb-video ${stageVideoId === id ? 'active' : ''}`}
                  onClick={() => setStageVideoId(stageVideoId === id ? null : id)}
                  title="Produktvideo abspielen"
                >
                  <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" />
                  <span className="pom-expanded-thumb-play"><Icon name="play" size={20} /></span>
                </button>
              ))}
              {allImages.map((img, idx) => {
                // Grosse Kacheln unter dem Hauptbild (owner 2026-10-21, media
                // 131805): 130 px waeren dort unscharf. 520 px = Stufe des
                // Canvas-Atlas, also meist schon geladen.
                const thumbnailUrl = img.storageId
                  ? `${STORAGE_API_URL}/storage/media/${img.storageId}?width=520&format=webp&quality=82&trim=true`
                  : img.src;
                const isActive = idx === selectedImageIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`pom-expanded-thumb ${isActive ? 'active' : ''}`}
                    // Kleines Vorschaubild als Platzhalter, bis die grosse Fassung
                    // da ist; darunter der Buehnen-Hintergrund wie im Entwurf
                    style={{ backgroundImage: [img.storageId && !loadedStageThumbs.has(thumbnailUrl) ? `url(${buildThumbUrl(img.storageId)})` : '', stageThumbBg].filter(Boolean).join(', ') || 'none' }}
                    onClick={() => pickStageImage(idx)}
                  >
                    <img
                      src={thumbnailUrl}
                      alt=""
                      // Platzhalter weg, sobald das grosse Bild da ist: bei
                      // freigestellten Bildern schien er sonst verschoben durch
                      // (owner 2026-10-21, media 131831)
                      onLoad={() => setLoadedStageThumbs(prev => (prev.has(thumbnailUrl) ? prev : new Set(prev).add(thumbnailUrl)))}
                    />
                  </button>
                );
              })}
            </div>
            {stageFeatures.length > 0 && (
              <div className="pom-stage-features">
                {stageFeatures.map(f => (
                  <div key={f.key} className="pom-stage-feature">
                    <FeatureIcon iconKey={f.key} />
                    <strong>{f.title}</strong>
                    {f.subtitle && <span>{f.subtitle}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
        // Portal: position:fixed inside the dialog is captured by its
        // transform (framer) — outside it is truly viewport-fixed.
        return stage;
      })()}

      {/* Handy-Karte (owner 2026-10-18, media 131110): oben die Fotopunkte
          direkt unter dem Bild, darunter der Produktwechsel mit Position. Die
          Pfeile auf dem Foto lasen sich als Bild-Pfeile. */}
      {heroSheet && !expanded && allImages.length > 1 && (
        <div className="pom-sheet-dots" role="tablist" aria-label="Fotos">
          {allImages.map((img, idx) => (
            <button
              key={img.storageId ?? idx}
              type="button"
              role="tab"
              aria-selected={idx === selectedImageIndex}
              aria-label={`Foto ${idx + 1} von ${allImages.length}`}
              className={idx === selectedImageIndex ? 'active' : ''}
              onClick={() => selectImage(idx)}
            />
          ))}
        </div>
      )}
      {heroSheet && !expanded && onStepProduct && stepPosition && stepPosition.count > 1 && (
        <div className="pom-sheet-nav">
          <button type="button" aria-label="Vorheriges Produkt" disabled={stepPosition.index <= 0} onClick={() => onStepProduct(-1)}><Icon name="arrowLeft" size={18} /></button>
          <span>Produkt {stepPosition.index + 1} / {stepPosition.count}</span>
          <button type="button" aria-label="Nächstes Produkt" disabled={stepPosition.index >= stepPosition.count - 1} onClick={() => onStepProduct(1)}><Icon name="arrowRight" size={18} /></button>
        </div>
      )}
      {/* Wischflaeche ueber dem Foto: links/rechts wechselt das Foto. Beginnt
          an der Buehne (unter Kopfzeile und Brotkrumen), endet unter der Karte;
          nichts wird nachgemessen. */}
      {heroSheet && !expanded && allImages.length > 1 && createPortal(
        <div
          className="pom-sheet-photo-swipe"
          style={{ top: `${document.querySelector('.pf-stage')?.getBoundingClientRect().top ?? 0}px` }}
          // Portal-Events laufen in React zur Karte hoch; dort hiesse dieselbe
          // Geste „naechstes Produkt“.
          onTouchStart={(e) => {
            e.stopPropagation();
            if (e.touches.length !== 1) { photoSwipeRef.current = null; return; }
            photoSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            const start = photoSwipeRef.current;
            photoSwipeRef.current = null;
            if (!start) return;
            const t = e.changedTouches[0];
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) < 40 || Math.abs(dy) > Math.abs(dx)) return;
            const n = allImages.length;
            selectImage(((selectedImageIndex + (dx < 0 ? 1 : -1)) % n + n) % n);
          }}
        />,
        document.body,
      )}

      {/* Title - V4 Style: First word thin, rest bold */}
      {showExpandedContent && (
        <div className="pom-x-eyebrow">
          {(() => {
            // Linie ohne doppelte Marke: "O'NEAL ELEMENT" -> "O'NEAL / ELEMENT"
            // statt "O'NEAL / O'NEAL ELEMENT" (owner 2026-10-21, media 131832)
            const brand = String(product.brand || rawProduct.brand || '').trim();
            let line = String(rawProduct.product_line || (product as any).attributes?.product_line?.value || rawProduct.properties?.product_line || '').trim();
            const norm = (t: string) => t.toUpperCase().replace(/[`´’']/g, "'");
            if (brand && norm(line).startsWith(norm(brand) + ' ')) line = line.slice(brand.length).trim();
            if (brand && norm(line) === norm(brand)) line = '';
            return [brand, line].filter(Boolean).join(' / ');
          })()}
        </div>
      )}
      {heroDock ? (
        <h2 className="pom-title pom-title-hero" style={{ margin: '0 0 4px', textTransform: 'uppercase', lineHeight: '1' }}>
          {heroTitle.series && <div className="pom-hero-series">{heroTitle.series}</div>}
          <div className={heroLine ? 'pom-hero-model pom-hero-model-line' : 'pom-hero-model'} ref={heroModelRef} title={heroTitle.model}>{heroLine ? heroModelText : heroTitle.model}</div>
          {heroTitle.colour && (
            <div className="pom-hero-colour">
              {heroTitle.colour.split('/').map((c, i, arr) => (
                <span key={i} className={i === arr.length - 1 && arr.length > 1 ? 'accent' : ''}>
                  {uiColor(c.trim(), locale)}{i < arr.length - 1 ? <span className="sep"> / </span> : null}
                </span>
              ))}
            </div>
          )}
        </h2>
      ) : (
      <h2 className="pom-title" style={{ fontSize: '14px', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '-0.01em', lineHeight: '1.1' }}>
        {productFirstWord && (
          <div style={{ fontWeight: '400' }}>
            {productFirstWord}
          </div>
        )}
        {productRestWords && (
          <div style={{ fontWeight: '900' }}>
            {productRestWords}
          </div>
        )}
      </h2>
      )}

      {heroLine && renderColors()}

      {heroLine && allImages.length > 1 && (
        <StageViewDots count={allImages.length} active={selectedImageIndex} onSelect={selectImage} getAnchor={getStageAnchor} />
      )}

      {/* Thumbnail Gallery - Compact */}
      {!heroLine && allImages.length > 0 && (
        <div className="pom-thumb-strip" style={{
          display: 'flex',
          gap: '4px',
          marginTop: '8px',
          marginBottom: '12px',
          overflowX: 'auto',
          overflowY: 'visible',
          maxWidth: '100%',
          minHeight: '50px',
        }}>
          {allImages.map((img, idx) => {
            const thumbnailUrl = img.storageId
              ? buildThumbUrl(img.storageId)
              : img.src;
            const loadedImage = loadedThumbnails.get(thumbnailUrl);
            const isActive = idx === selectedImageIndex;

            return (
              <button
                key={idx}
                onClick={() => selectImage(idx)}
                style={{
                  display: 'block',
                  width: '45px',
                  height: '45px',
                  minWidth: '45px',
                  minHeight: '45px',
                  flexShrink: 0,
                  border: isActive ? '2px solid #ff6b00' : '1px solid rgba(255, 255, 255, 0.5)',
                  borderRadius: 'var(--pom-r)',
                  overflow: 'hidden',
                  cursor: 'pointer',
                  padding: 0,
                  background: 'rgba(255, 255, 255, 0.25)',
                  backdropFilter: 'blur(5px)',
                  transition: 'all 0.2s ease',
                  transform: isActive ? 'scale(1.05)' : 'scale(1)',
                  opacity: loadedImage ? 1 : 0.5,
                  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.2)'
                }}
              >
                {loadedImage ? (
                  <img
                    src={loadedImage.src}
                    alt={`${product.name} - ${img.label}`}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain'
                    }}
                  />
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '8px', color: 'white' }}>
                    ...
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Price & Availability - Compact */}
      <div className="pom-price-row" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', minHeight: '28px' }}>
        <div className="pom-price" style={{ fontSize: '16px' }}>{priceText}</div>
        {/* Noch kein Produktfoto (Owner 2026-09-26): Tag statt stiller Luecke. */}
        {product.isComingSoon && (
          <div title="Das Produktfoto folgt" style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.08em', padding: '4px 9px', borderRadius: 'var(--pom-r)', background: '#e63312', color: '#fff' }}>
            COMING SOON
          </div>
        )}
        {/* HEK nur zeigen, wenn es wirklich einen Preis gibt — sonst stand dort nur
            ein Strich (owner 2026-09-16, media 125394). */}
        {!hideDealerPrices && dealer && !dealer.unknown && dealer.dealerPrice !== null && dealer.dealerPrice !== undefined && (
          <div className="pom-dealer-price" title="Dein Händler-Einkaufspreis (netto, laut B2B-Shop)" style={{ fontSize: '12px', fontWeight: 700, padding: '4px 8px', borderRadius: 'var(--pom-r)', background: 'rgba(63,185,80,0.18)', color: '#9be59b' }}>
            HEK {formatDealer(dealer.dealerPrice, dealer.currency)}
          </div>
        )}
        {(() => {
          // Sonderpreis der gewählten Variante, sonst der günstigste des Produkts
          if (!shopFlags) return null;
          const shopT = b2bShopTexts(locale);
          const own = activeVariant?.sku ? shopFlags[activeVariant.sku] : undefined;
          const all = (product.variants || []).map((v: any) => (v?.sku ? shopFlags[v.sku] : undefined)).filter(Boolean) as Array<{ specialPrice: number | null; specialUntil: string | null; lastArrivalAt: string | null }>;
          const specials = all.map(f => f.specialPrice).filter((x): x is number => x !== null);
          const special = own?.specialPrice ?? (specials.length ? Math.min(...specials) : null);
          const arrived = own?.lastArrivalAt ?? all.map(f => f.lastArrivalAt).filter((x): x is string => !!x).sort().pop() ?? null;
          return (
            <>
              {special !== null && !hideDealerPrices && (
                <div className="pom-special-price" title={shopT.specialHint} style={{ fontSize: '12px', fontWeight: 700, padding: '4px 8px', borderRadius: 'var(--pom-r)', background: 'rgba(230,51,18,0.22)', color: '#ff9b85' }}>
                  {shopT.specialPrice} {own?.specialPrice == null && specials.length > 1 ? '≥ ' : ''}{formatDealer(special, 'EUR')}
                </div>
              )}
              {arrived && (
                <div className="pom-new-arrival" style={{ fontSize: '11px', fontWeight: 700, padding: '4px 8px', borderRadius: 'var(--pom-r)', background: 'rgba(88,166,255,0.18)', color: '#9ecbff' }}>
                  {shopT.newArrival(shopDate(arrived, locale))}
                </div>
              )}
            </>
          );
        })()}
        {dealer && availabilityDot(dealer.availabilityCode, dealer.unknown) && (
          <div title={dealer.availableQuantity !== null ? `Verfügbar: ${dealer.availableQuantity}` : 'Verfügbarkeit laut B2B-Shop'} style={{ fontSize: '10px', fontWeight: 600, color: availabilityDot(dealer.availabilityCode, dealer.unknown) as string, padding: '4px 8px', background: 'rgba(255,255,255,0.2)', borderRadius: 'var(--pom-r)' }}>
            {dealer.unknown ? 'derzeit nicht über den Shop bestellbar' : /^(available|instock|in_stock|lieferbar)$/i.test(dealer.availabilityCode || '') ? 'Lieferbar' : /expect/i.test(dealer.availabilityCode || '') ? (formatRestock(dealer.expectedDeliveryDate) ? `Wieder lieferbar ab ${formatRestock(dealer.expectedDeliveryDate)}` : 'Nachlieferung erwartet') : (dealer.availabilityCode || '')}
          </div>
        )}
        {/* Kein lokales „In Stock" mehr (owner 2026-09-16): das Feld is_available
            steht bei 36.002 von 36.003 Varianten auf true und sagte damit nichts —
            es widersprach nur der Veloconnect-Auskunft. Ohne Haendlerdaten steht
            hier jetzt ein neutraler Hinweis statt einer gruenen Zusage. */}
        {/* Lagerbestand — immer, ohne Login. */}
        {activeVariant && stockLabel && (
          <div
            title={stockTitle}
            style={{
              fontSize: '11px', fontWeight: 700, color: stockBadgeColor, whiteSpace: 'nowrap',
              padding: '4px 9px', borderRadius: 'var(--pom-r)',
              background: `color-mix(in srgb, ${stockBadgeColor} 16%, transparent)`,
              border: `1px solid color-mix(in srgb, ${stockBadgeColor} 45%, transparent)`,
              display: 'inline-flex', alignItems: 'center', gap: 6,
            }}
          >
            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: stockBadgeColor }} />
            {stockBadgeText}
          </div>
        )}
        {/* Bestellbarkeit ueber den B2B-Shop kennt nur Veloconnect — erst nach Login. */}
        {activeVariant && !dealer && dealerActive && (
          <div
            title="Bestellbarkeit wird beim B2B-Shop abgefragt"
            style={{
              fontSize: '10px', fontWeight: 600, color: 'rgba(255,255,255,0.65)',
              padding: '4px 8px', background: 'rgba(255,255,255,0.12)', borderRadius: 'var(--pom-r)',
            }}
          >
            Bestellbarkeit wird geprüft …
          </div>
        )}
      </div>

      {/* Farbe und Groesse nebeneinander (owner 2026-09-16, media 125393): gestapelt
          wurde die Karte so hoch, dass „Add to Cart" aus dem Bild rutschte. Bei zu
          wenig Breite bricht die Zeile von selbst wieder um. */}
      <div className="pom-variant-row" style={{ display: 'flex', gap: '12px 20px', flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: '12px' }}>
      {!heroLine && renderColors()}

      {/* Grosser Dialog: Groessen & Mengen neben der Farbe (owner 2026-10-21, media 131808) */}
      {showExpandedContent && matrixSizes.length > 0 && (
        <div className="pom-size-qty" aria-label={t.quantityPerSize}>
          <div className="pom-size-qty-head">
            <span>{showExpandedContent ? t.sizesAndQuantities : t.quantityPerSize}</span>
            {showExpandedContent && activeSizeChart && (
              <button type="button" className="pom-sizechart-btn" onClick={() => setSizeChartOpen(true)} title={activeSizeChart.title || t.sizeChart}>
                <span aria-hidden="true">i</span>{t.sizeChart}
              </button>
            )}
            {sizeQtyTotal > 0 && (
              <button type="button" className="pom-size-qty-clear" onClick={() => setSizeQty({})}>{t.reset}</button>
            )}
          </div>
          <div className="pom-size-qty-grid">
            {matrixSizes.map(size => {
              const qty = sizeQty[size] || 0;
              const stock = stockForSize(size);
              return (
                <div
                  key={size}
                  className={`pom-size-qty-cell ${qty > 0 ? 'has-qty' : ''} ${(cartSizes[shortSize(size)] || 0) > 0 ? 'in-cart' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${size}: eins mehr`}
                  // Ruhige Kachel wie im Entwurf (media 131805): Klick = +1,
                  // Stepper erst, wenn eine Menge gesetzt ist.
                  onClick={() => bumpSizeQty(size, 1)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bumpSizeQty(size, 1); } }}
                >
                  <span className="pom-size-qty-label" title={size}>{size.replace(/\s*\(.*\)\s*$/, '')}</span>
                  {sizesPending ? (
                    <span className="pom-size-qty-stock none">…</span>
                  ) : stock !== null && (
                    <span className={`pom-size-qty-stock ${stock > 0 ? 'ok' : 'none'}`}>{stock > 0 ? stockText(stock) : t.notAvailable}</span>
                  )}
                  {(cartSizes[shortSize(size)] || 0) > 0 && (
                    <span className="pom-size-qty-incart"><Icon name="check" strokeWidth={3} /> {cartSizes[shortSize(size)]} im Warenkorb</span>
                  )}
                  {qty > 0 && (
                    <div className="pom-size-qty-stepper" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
                      <button type="button" onClick={() => bumpSizeQty(size, -1)} aria-label={`${size} weniger`}>−</button>
                      <input
                        inputMode="numeric"
                        value={qty || ''}
                        placeholder="0"
                        aria-label={`Menge ${size}`}
                        onChange={e => {
                          const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
                          setSizeQty(prev => {
                            const copy = { ...prev };
                            if (!n) delete copy[size]; else copy[size] = Math.min(999, n);
                            return copy;
                          });
                        }}
                      />
                      <button type="button" onClick={() => bumpSizeQty(size, 1)} aria-label={`${size} mehr`}>+</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sizes — selectable chips; the chosen size goes into the cart via
          activeVariant (owner 2026-08-23: plain text left no way to pick). */}
      {shownSizes.length > 0 && !(showExpandedContent && matrixSizes.length > 0) && (
        <div className="pom-size-block" style={{ flex: '0 1 auto', minWidth: 0 }}>
          <div style={{ fontSize: '10px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.8, marginBottom: '6px' }}>
            {t.size}: <span style={{ opacity: 1, color: sizeHint ? '#ff7a45' : undefined }}>{selectedSize || (sizeHint ? t.sizeChooseFirst : t.sizeChoose)}</span>
          </div>
          <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
            {shownSizes.map(size => {
              const isActive = size === selectedSize;
              // Lieferbarkeit auf einen Blick (owner 2026-10-21, media 131901):
              // lieferbare Groessen gruen umrandet, nicht lieferbare gedimmt und
              // durchgestrichen; unbekannter Bestand bleibt neutral
              const stock = stockForSize(size);
              const out = stock !== null && stock <= 0;
              const inStock = stock !== null && stock > 0;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedSize(size)}
                  title={stock === null ? size : inStock ? `${size}: ${stockText(stock!)}` : `${size}: ${t.notAvailable}`}
                  style={{
                    padding: '5px 10px', fontSize: '11px', borderRadius: 'var(--pom-r)',
                    border: isActive ? '2px solid #ff6b00' : inStock ? '1px solid rgba(63,191,111,0.7)' : '1px solid rgba(255,255,255,0.18)',
                    background: isActive ? 'rgba(255,107,0,0.18)' : inStock ? 'rgba(63,191,111,0.12)' : 'rgba(255,255,255,0.04)',
                    color: isActive ? '#fff' : out ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.9)',
                    textDecoration: out ? 'line-through' : 'none',
                    fontWeight: isActive ? 600 : 400,
                    cursor: isActive ? 'default' : 'pointer',
                    transition: 'all 0.15s ease',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {(() => { const d = dealerForSize(size); const c = d ? availabilityDot(d.availabilityCode, d.unknown) : null; return c ? <span aria-hidden="true" style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: c, marginRight: 6, verticalAlign: 'middle' }} /> : null; })()}
                  {size}
                  {(cartSizes[shortSize(size)] || 0) > 0 && (
                    <span className="pom-size-cart-qty" title={t.inCart}>{cartSizes[shortSize(size)]}</span>
                  )}
                </button>
              );
            })}
          </div>
          {cartSummary.length > 0 && (
            <div className="pom-cart-summary">
              Im Warenkorb: {cartSummary.map(([size, qty]) => `${size} × ${qty}`).join(', ')}
            </div>
          )}
        </div>
      )}
      </div>

      {/* Features - Compact, 2 per row */}
      {features.length > 0 && (
        <div className="pom-features" style={{ gap: '6px', gridTemplateColumns: 'repeat(2, 1fr)', marginBottom: '12px' }}>
          {features.slice(0, 4).map((feature, idx) => (
            <div key={idx} className="pom-feature" style={{ padding: '8px', gap: '6px' }}>
              <div className="pom-feature-icon" style={{ width: '20px', height: '20px' }}>
                {getFeatureIcon(feature.icon)}
              </div>
              <div className="pom-feature-text">
                <div className="pom-feature-title" style={{ fontSize: '10px' }}>{feature.title}</div>
                {feature.subtitle && (
                  <div className="pom-feature-subtitle" style={{ fontSize: '9px' }}>{feature.subtitle}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Info - Compact */}
      <div className="pom-material" style={{ fontSize: '10px', gap: '4px', marginBottom: '12px' }}>
        {material && <div className="pom-material-item">{material}</div>}
        {activeVariant?.weight_grams && (
          <div className="pom-material-item">Weight: {activeVariant.weight_grams}g</div>
        )}
        {activeVariant?.sku && (
          <div className="pom-material-item">SKU: {activeVariant.sku}</div>
        )}
        {activeVariant?.ean && (
          <div className="pom-material-item">EAN: {activeVariant.ean}</div>
        )}
        {activeVariant?.description_short && (
          <div className="pom-material-item">{activeVariant.description_short}</div>
        )}
      </div>

      {heroDock && heroBadges.length > 0 && (
        <aside className="pom-hero-badges" aria-label="Produktdaten">
          {heroBadges.map(b => (
            <div key={b.label} className="pom-hero-badge">
              <span className="pom-hero-badge-label">{({ Gewicht: t.weight, 'Größen': t.sizes, 'Größe': t.size } as Record<string, string>)[b.label] ?? b.label}</span>
              <span className="pom-hero-badge-value">{b.value}</span>
            </div>
          ))}
        </aside>
      )}

      {/* Expanded-only detail sections: the SAME dialog grows and reveals
          these (owner 2026-08-24 — true morph, no second dialog). */}
      {showExpandedContent && (() => {
        const descText = expandedDescText || (activeVariant as any)?.description_long || '';
        const raw: any = (product as any).raw || {};
        const attrs: any = (product as any).attributes || {};
        const attr = (k: string) => attrs[k]?.value ?? raw?.properties?.[k];
        const badge = (label: string) => heroBadges.find(b => b.label === label)?.value;
        // Kennzahlen oben, darunter ein Datenblatt in Zeilen (owner 2026-10-21,
        // Entwurf media 131801) statt vieler gleich gewichteter Kacheln.
        const keyFigures: Array<[string, string]> = [];
        if (badge('Gewicht')) keyFigures.push([t.weight, badge('Gewicht')!]);
        if (raw?.model_year) keyFigures.push([t.modelYear, String(raw.model_year)]);
        const sizeRange = badge('Größen') || badge('Größe');
        if (sizeRange) keyFigures.push([t.sizes, sizeRange]);
        const info: Array<[string, string]> = [];
        if (attr('sport')) info.push([t.sport, String(Array.isArray(attr('sport')) ? attr('sport').join(', ') : attr('sport'))]);
        if (attr('target_group')) info.push([t.targetGroup, uiValue(String(attr('target_group')), locale)]);
        if (attr('product_line')) info.push([t.productLine, String(attr('product_line'))]);
        if (attr('product_type')) info.push([t.productType, uiValue(String(attr('product_type')), locale)]);
        if (raw?.color_name) info.push([t.color, uiColor(String(raw.color_name), locale)]);
        if (sizeRange) info.push([t.sizes, sizeRange]);
        const article: Array<[string, string]> = [];
        if ((activeVariant as any)?.material) article.push([t.material, String((activeVariant as any).material)]);
        if (raw?.product_code) article.push([t.articleNumber, String(raw.product_code)]);
        if (activeVariant?.sku) article.push(['SKU', String(activeVariant.sku)]);
        if (activeVariant?.ean) article.push(['EAN', String(activeVariant.ean)]);
        const lines = descText.split(/<br\s*\/?>|\n/i)
          .map((line: string) => line.replace(/^\s*[-•·*]\s*/, '').trim())
          .filter(Boolean);
        const isNorm = (line: string) => /^(EN|ECE|ISO|DIN|DOT|CPSC|ASTM|CE)\s?[\d./-]/i.test(line.replace(/<[^>]+>/g, ''));
        const norms = lines.filter(isNorm);
        // Kuratierte Merkmalskarten (hoechstens 6, OnealProductKatalog Post
        // #5548); Saetze mit Karte stehen unten nicht noch einmal mit Haken
        const cardFeatures: any[] = Array.isArray(raw.features) ? raw.features.filter((f: any) => f.text).slice(0, 6) : [];
        const plain = (t: string) => t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
        const cardTexts = cardFeatures.map((f: any) => plain(String(f.text)));
        const covered = (line: string) => { const l = plain(line); return l.length > 12 && cardTexts.some(t => t.includes(l) || l.includes(t)); };
        const points = lines.filter((line: string) => !isNorm(line) && !covered(line));
        // Tabs statt aufklappbarer Bereiche: nebeneinander aufgeklappt wirkte es
        // schief (owner 2026-10-21, media 131817). Die Inhalte werden hier
        // gesammelt und unten als Reiter mit einer Flaeche gezeigt.
        const tabs: Array<{ key: 'details' | 'tech' | 'spare'; title: string; icon: React.ReactNode; body: React.ReactNode }> = [];
        const section = (key: 'details' | 'tech' | 'spare', title: string, _subtitle: string, icon: React.ReactNode, body: React.ReactNode) => {
          tabs.push({ key, title, icon, body });
          return null;
        };
        const rows = (heading: string, list: Array<[string, string]>) => list.length > 0 && (
          <div className="pom-sheet-group">
            <div className="pom-sheet-heading">{heading}</div>
            {list.map(([k, v]) => (
              <div key={k} className="pom-sheet-row"><span>{k}</span><span>{v}</span></div>
            ))}
          </div>
        );
        // Erst aufloesen, dann auswaehlen: was der Finder nicht kennt, soll
        // keinen Platz in der Reihe belegen.
        const recRow = recommendations && recGroups && recGroups.id === String(product.id)
          ? recommendationRow(recGroups.groups.map(group => ({
            group_id: group.group_id,
            items: group.items.flatMap(item => { const p = recommendations.resolve(item.id); return p ? [{ ...item, p }] : []; }),
          }))).map(({ p, ...item }) => ({ item, p }))
          : [];
        return (
          <div className="pom-expanded-extra">
            {recommendations && recRow.length > 0 && (
              <div className="pom-recs" aria-label={t.goesWellWith}>
                <div className="pom-recs-heading">{t.goesWellWith}</div>
                <div className="pom-recs-row">
                  {recRow.map(({ item, p }) => (
                    <button key={item.id} type="button" className="pom-rec" title={item.reason ? `${p.name}: ${item.reason}` : p.name}
                      onClick={() => recommendations.open(String(p.id), recRow.map(x => String(x.p.id)))}>
                      <span className="pom-rec-img"><img src={p.imageUrl} alt="" loading="lazy" /></span>
                      <span className="pom-rec-name">{p.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {points.length + norms.length > 0 && section('details', t.productDetails, 'Material, Passform und Besonderheiten',
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h10" /></svg>,
              <div className="pom-expanded-desc">
                {/* Merkmalskarten aus dem Katalog: Icon, Titel, belegender Satz
                    aus dem Langtext (Entwurf media 131843) */}
                {Array.isArray(raw.features) && raw.features.some((f: any) => f.text) && (
                  <div className="pom-feature-cards">
                    {cardFeatures.map((f: any) => (
                      <div key={f.key} className="pom-feature-card">
                        <FeatureIcon iconKey={f.key} />
                        <div>
                          <strong>{f.title}</strong>
                          <p>{f.text}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {points.length > 0 && (
                  <ul className="pom-desc-cards">
                    {points.map((line: string, i: number) => (
                      <li key={i} dangerouslySetInnerHTML={{ __html: sanitizeInlineHtml(line) }} />
                    ))}
                  </ul>
                )}
                {norms.length > 0 && (
                  <div className="pom-desc-norms">
                    {norms.map((line: string, i: number) => (
                      <span key={i} className="pom-desc-norm" dangerouslySetInnerHTML={{ __html: sanitizeInlineHtml(line) }} />
                    ))}
                  </div>
                )}
              </div>,
            )}
            {(keyFigures.length + info.length + article.length) > 0 && section('tech', t.technicalData, 'Spezifikationen und Artikeldaten',
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>,
              <div className="pom-sheet">
                {keyFigures.length > 0 && (
                  <div className="pom-sheet-figures">
                    {keyFigures.map(([k, v]) => (
                      <div key={k} className="pom-sheet-figure"><strong>{v}</strong><span>{k}</span></div>
                    ))}
                  </div>
                )}
                {rows(t.productInfo, info)}
                {rows(t.articleData, article)}
              </div>,
            )}
            {(() => {
              // Reiter Ersatzteile wie im B2B-Shop (owner 2026-11-04, media 132941):
              // vollstaendige Zuordnung aus dem LIUS-Artikelstamm
              if (!recommendations || !spareGroups || spareGroups.id !== String(product.id)) return null;
              const items = spareGroups.groups.flatMap(g => g.items)
                .map(item => ({ item, p: recommendations.resolve(item.id) }))
                .filter((x): x is { item: typeof x.item; p: Product } => !!x.p);
              if (!items.length) return null;
              const ids = items.map(x => String(x.p.id));
              const why = spareGroups.groups[0]?.items[0]?.reason;
              section('spare', t.spareParts, '',
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></svg>,
                <div className="pom-spares">
                  {why && <div className="pom-recs-why">{why}</div>}
                  <div className="pom-spares-grid">
                    {items.map(({ item, p }) => (
                      <button key={item.id} type="button" className="pom-rec" title={p.name} onClick={() => recommendations.open(String(p.id), ids)}>
                        <span className="pom-rec-img"><img src={p.imageUrl} alt="" loading="lazy" /></span>
                        <span className="pom-rec-name">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </div>,
              );
              return null;
            })()}
            {tabs.length > 0 && (() => {
              const current = tabs.find(t => t.key === openSection) ?? tabs[0];
              return (
                <div className="pom-tabs">
                  <div className="pom-tab-bar" role="tablist">
                    {tabs.map(t => (
                      <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={t.key === current.key}
                        className={`pom-tab ${t.key === current.key ? 'active' : ''}`}
                        onClick={() => setOpenSection(t.key)}
                      >
                        <span className="pom-tab-icon" aria-hidden="true">{t.icon}</span>
                        {t.title}
                      </button>
                    ))}
                  </div>
                  <div className="pom-tab-panel" role="tabpanel">{current.body}</div>
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* Buttons - hidden on mobile portrait (moved to top right) */}
      {(!isMobilePortrait || heroSheet) && (
        <div className="pom-actions" style={{ gap: '6px' }}>
          <div className="pom-buy-row">
            <button ref={addToCartRef} className="pom-button pom-button-primary" onClick={handleAddToCart} style={{ fontSize: '11px', padding: '8px 12px' }}>
              {showExpandedContent && justAdded ? <><Icon name="check" strokeWidth={3} /> {t.inCartDone}</> : showExpandedContent && sizeQtyTotal > 0 ? t.addToCartQty(sizeQtyTotal) : t.addToCart}
            </button>
            {favoriteButton}
          </div>
          {(onShowDetails || onCollapse) && !showExpandedContent && (
            <button className="pom-button" onClick={expanded ? onCollapse : onShowDetails} style={{ fontSize: '11px', padding: '8px 12px' }}>
              {expanded ? t.less : t.moreDetails}
            </button>
          )}
          {productUrl && !showExpandedContent && (
            <button className="pom-button pom-button-secondary" onClick={handleShowInHP} style={{ fontSize: '11px', padding: '8px 12px' }}>
              Show in HP
            </button>
          )}
          {/* Benachrichtigen, wenn wieder verfuegbar (Entwurf media 131843):
              sobald eine Groesse fehlt; ohne Haendler-Login fuehrt er zur Anmeldung */}
          {showExpandedContent && onToggleRestock && (sizesInStock < matrixSizes.length || restockState !== 'none') && (
            <button type="button" className={`pom-button pom-restock ${restockState}`} onClick={onToggleRestock}>
              <Icon name="bell" size={18} />
              <span>
                <strong>{restockState === 'open' ? t.notifyActive : restockState === 'fulfilled' ? t.backInStock : t.notify}</strong>
                <small>{restockState === 'open' ? t.notifyActiveHint : restockState === 'fulfilled' ? t.backInStockHint : t.notifyHint}</small>
              </span>
            </button>
          )}
          {/* Grosser Dialog: ein Hauptknopf, geschlossen wird oben rechts */}
          {!showExpandedContent && (
            <button className="pom-button pom-button-secondary" onClick={onClose} style={{ fontSize: '11px', padding: '8px 12px' }}>
              {t.close}
            </button>
          )}
        </div>
      )}
      {sizeChartOpen && activeSizeChart && createPortal(
        <div className="pom-sizechart-overlay" role="dialog" aria-label={activeSizeChart.title || t.sizeChart} onClick={() => setSizeChartOpen(false)}>
          <div className="pom-sizechart-box" onClick={e => e.stopPropagation()}>
            <button type="button" className="pom-sizechart-close" aria-label={t.close} onClick={() => setSizeChartOpen(false)}>×</button>
            <img src={activeSizeChart.url} alt={activeSizeChart.title || t.sizeChart} />
          </div>
        </div>,
        document.body,
      )}
    </motion.div>
  );
};
