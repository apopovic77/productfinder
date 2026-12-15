import { Icon } from './components/Icon';
import { ThemePicker, ThemeSwitch } from './theme/ThemeSwitch';
import type { StageAnchor } from './components/StageViewDots';
import React, { lazy, Suspense } from 'react';
import './App.css';
import { CartView } from './components/cart/CartView';
import {
  B2B_LIVE_ORDERS, b2bCreateOrder, b2bFetchPrices, b2bLogin, b2bLogout, b2bValidateSession,
  b2bListOrders, clearCheckoutRef, getOrCreateCheckoutRef, loadB2BSession,
  B2BError, type B2BPrice, type B2BSession, type B2BStoredOrder,
  restockList, restockCreate, restockDelete, type RestockRequest,
  shopCatalogFlags, type ShopBundle, type ShopCatalogFlags,
} from './services/B2BService';
import { B2BShopPanel, type B2BShopView } from './components/b2b/B2BShopPanel';
import { b2bShopTexts } from './i18n/b2bShop';
import { resolveCartLineSkus } from './utils/cartSku';
import type { CartB2BState } from './components/cart/CartView';
import type { CheckoutOptions, OrderConfirmation } from './components/cart/CheckoutPanel';
import { B2BLoginDialog } from './components/b2b/B2BLoginDialog';
import { B2BOrdersPanel } from './components/b2b/B2BOrdersPanel';
import { SlidePanel, SlidePanelBackdrop } from './components/cart/SlidePanel';
import './components/cart/CartView.css';
import type { CartItem as CartViewItem, ProductSearchResult } from './components/cart/types';

// Lazy-load Arcturian renderer (only when ?renderer=arcturian)
const ArcturianRendererComponent = lazy(() =>
  import('./render/ArcturianRenderer').then(m => ({ default: m.ArcturianRendererComponent }))
);
import type { Product, ProductVariant } from './types/Product';
import { ProductFinderController } from './controller/ProductFinderController';
import { ProductAnnotations } from './components/ProductAnnotations';
import { ProductOverlayModalV2 as ProductOverlayModal } from './components/ProductOverlayModalV2';
import { ProductOverlayModalV4 } from './components/ProductOverlayModalV4';
import { HeroVideoBackground } from './components/HeroVideoBackground';
import { resolveCatalogCategory } from './utils/catalogEntry';
import { AnimatePresence, motion } from 'framer-motion';
import { DIALOG_MORPH_EASE, DIALOG_MORPH_SECONDS } from './utils/expandedDialog';
import { getProductValue } from './gpane/types';
import { fetchAnnotations } from './services/StorageAnnotationService';
import { DeveloperOverlay, type DeveloperSettings } from './components/DeveloperOverlay';
import { CustomSelect } from './components/CustomSelect';
import type { SortMode } from './services/FilterService';
import type { LayoutMode } from './services/LayoutService';
import type { GroupDimension } from './types/pivot';
import type { Orientation } from './layout/PivotLayouter';
import type { PivotGroup } from './layout/PivotGroup';
import type { PivotDimensionDefinition } from './services/PivotDimensionAnalyzer';
import {
  createDefaultDeveloperSettings,
  createDefaultFilterState,
  createDefaultPivotState,
  createDefaultUiState,
} from './config/AppConfig';
import {
  getImagesForVariant,
  getPrimaryVariant,
  getRealtimeVariantContext,
  getUniqueColorVariants,
} from './utils/variantImageHelpers';
import { globalImageQueue } from './utils/GlobalImageQueue';
import { buildMediaUrl } from './utils/MediaUrlBuilder';
import { soundService } from './services/SoundService';
import { resolveProductTapStage } from './utils/ProductTapFlow';
import QuickSearchCommandPalette from './components/QuickSearchCommandPalette';
import { AiProductQueryService } from './services/AiProductQueryService';
import { RecommendationService } from './services/RecommendationService';
import { appTexts, setDisplayLocale, uiDimLabel, uiGroupLabel } from './i18n/ui';
import { FavoriteProductService, OutfitImageService, SavedOutfitService, outfitImageUrl, outfitOwner, type OutfitBackground, type SavedOutfit } from './services/OutfitImageService';
import { categoryMediaService } from './services/CategoryMediaService';
import { FOOTER_CONFIG, type FooterPosition } from './config/FooterConfig';
import { STORAGE_API_BASE as CENTRAL_STORAGE_BASE, STORAGE_API_KEY as CENTRAL_STORAGE_KEY } from './config/apiConfig';
import {
  CATALOG_ENTRY_CONFIG,
  getLocalizedLabel,
  resolveBrandOpenMintFlag,
  type CatalogEntrySelection,
} from './config/CatalogEntryConfig';
import { writeCatalogUrl } from './utils/catalogEntryUrl';
import { buildBrandUrl, type BrandFacet } from './utils/brandSelection';
import { createPortal } from 'react-dom';
import { fetchFacets, fetchProductById } from './data/ProductRepository';
import { ProductFinderRealtimeSurface } from './components/ProductFinderRealtimeSurface';
import { SeriesSelectionGate, type SeriesGateEntry } from './components/SeriesSelectionGate';
import { FullModeIcon, fullModeHref, fullModeLabel, isFullFinderMode } from './components/FullModeToggle';
import { resolveCatalogFlow, resolveVoiceModel } from './config/CatalogEntryConfig';
import { initPfTrace } from './utils/pfTrace';
import { FacetIcon } from './components/FacetIcon';
import { dimensionIconKey } from './config/facetIcons';
import {
  buildProductFinderCartContext,
  resolveProductPriceEur,
  type ProductFinderCartContext,
  type FinderUiToolPort,
} from './lib/realtime';

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

type CartItem = {
  id: string;
  productId: string;
  variantKey: string;
  name: string;
  variantLabel?: string;
  priceText?: string;
  priceEur?: number;
  imageUrl?: string;
  quantity: number;
  // For new tabular cart view
  articleNumber?: string;
  color?: string;
  availableColors?: string[];
  availableSizes?: string[];
  sizes?: Record<string, number>;
};

type Props = {
  /** null = Flow-Variante ohne Marken-Gate: alle Marken im Katalog */
  brand: string | null;
  canChangeBrand: boolean;
  onRequestBrandSelection: () => void;
  locale: string;
  catalogYear: number;
  /** null = Flow-Variante 'direct': Finder startet ungefiltert */
  entrySelection: CatalogEntrySelection | null;
  sportLabel: string;
  categoryLabel: string;
  onRequestCatalogLanding: () => void;
  onRequestSportSelection: () => void;
  onRequestCategorySelection: () => void;
  realtimeDemoEnabled: boolean;
  realtimeDemoAvailable: boolean;
};

type State = {
  loading: boolean;
  error: string | null;
  filteredProducts: Product[];
  
  // UI State
  search: string;
  category: string;
  season: string;
  priceMin: string;
  priceMax: string;
  weightMin: string;
  weightMax: string;
  sortMode: SortMode;
  layoutMode: LayoutMode;
  showOnlyFavorites: boolean;
  showFilters: boolean;
  
  // Pivot State
  pivotDimension: GroupDimension;
  pivotBreadcrumbs: string[];
  availableBrands: BrandFacet[];
  pivotDimensions: GroupDimension[];
  pivotOrientation: Orientation;
  pivotGroups: PivotGroup[];
  pivotDefinitions: PivotDimensionDefinition[];
  isPivotHeroMode: boolean;
  /** Hero mode: which product is centred (0-based) and how many there are. */
  heroPosition: { index: number; count: number } | null;
  
  // Interaction State
  selectedProduct: Product | null;
  selectedVariant: any | null; // Currently selected variant for the selected product
  selectedIndex: number;
  modalDirection: number;
  modalSequence: string[];
  hoveredProduct: Product | null;
  mousePos: { x: number; y: number } | null;
  focusedIndex: number;
  mobileFooterExpanded: boolean;
  mobilePivotOpen: boolean;

  // Overlay Mode
  overlayMode: 'canvas' | 'react'; // Toggle between canvas and React overlay

  // Developer Settings
  devSettings: DeveloperSettings;
  fps: number;
  productLimit: number;
  zoom: number;

  // Dialog position for connection line
  dialogPosition: { x: number; y: number } | null;

  // AI Quicksearch
  isQuickSearchOpen: boolean;
  quickSearchPrompt: string;
  quickSearchLoading: boolean;
  quickSearchError: string | null;
  aiFilterProductIds: string[];
  aiLastResultCount: number | null;
  /** Outfit-Bild der Smart Search: entsteht im Hintergrund, ersetzt dann den Stapel */
  outfitImage: { status: 'idle' | 'pending' | 'done' | 'failed'; url?: string; show: boolean } | null;
  /** Smart-Search-Treffer, die der Finder hier nicht zeigen kann (andere Marke/Kollektion) */
  aiMissingCount: number;
  /** Laufende/fertige Smart Search im Hintergrund (Pille unten links) */
  smartJob: { query: string; status: 'running' | 'done' | 'error'; productIds?: string[]; message?: string } | null;
  /** Hintergrund des KI-Outfit-Bildes, Standard transparent (owner 2026-10-23) */
  outfitBackground: OutfitBackground;
  outfitSettingsOpen: boolean;
  /** Meine Outfits: gespeicherte KI-Outfits des Nutzers (owner 2026-10-23) */
  savedOutfits: SavedOutfit[];
  savedOutfitsOpen: boolean;
  /** Merkliste: Produkte mit Herz (owner 2026-10-23), neueste zuerst */
  favoriteIds: string[];
  quickSearchPosition: { x: number; y: number } | null;

  // AI Prompt (Footer)
  aiPrompt: string;
  aiPromptLoading: boolean;
  aiPromptError: string | null;

  // AI Search History
  aiSearchHistory: Array<{ query: string; productIds: string[]; resultCount: number }>;

  // Footer position
  footerPosition: FooterPosition;
  footerFloatingPosition: { x: number; y: number } | null;

  // V4 Dialog trigger (second tap on the already previewed product)
  shouldShowV4Dialog: boolean;

  // Hero product trim bounds (for text positioning)
  heroProductTrimBounds: { x: number; y: number; width: number; height: number } | null;
  heroProductPolygon: { x: number; y: number }[] | null;

  // Footer helpers
  footerSearchTerm: string;
  searchFilterTerm: string | null;
  cartItems: CartItem[];
  orderSubmitting: boolean;
  orderResult: string | null;
  orderError: string | null;
  /** Händler-Sitzung (Veloconnect, Post #4851) — null = nicht angemeldet. */
  b2bSession: B2BSession | null;
  b2bLoginPending: boolean;
  b2bLoginError: string | null;
  /** Händlerpreise je Varianten-SKU, geladen nach Login / Warenkorb-Änderung. */
  b2bPrices: Record<string, B2BPrice>;
  b2bPricesPending: boolean;
  /**
   * Varianten (SKU je Farbe/Größe) je Produkt-ID. Die Katalogliste liefert
   * keine Varianten — sie kommen nur aus dem Detail-Endpunkt und werden für
   * Warenkorb-Produkte bei Login/Absenden nachgeladen.
   */
  b2bVariantsById: Record<string, ProductVariant[]>;
  /** Händler-Login-Dialog (Header) offen. */
  b2bLoginOpen: boolean;
  /** Benachrichtigungswuensche des eingeloggten Haendlers */
  restockRequests: RestockRequest[];
  /** Kleines Konto-Menü unter dem Header-Icon (nur angemeldet). */
  b2bMenuOpen: boolean;
  /** Händlerpreise ausblenden (Kundenansicht, wie „Händlerpreise Aus“ im B2B-Shop; owner 2026-11-23). */
  hideDealerPrices: boolean;
  /** Letzte Übergabe an den B2B-Shop (Bestätigungsansicht). */
  orderConfirmation: OrderConfirmation | null;
  cartPanelOpen: boolean;
  /** Warenkorb-Panel zeigt „Meine Bestellungen" statt des Warenkorbs (owner 2026-09-15). */
  b2bOrdersOpen: boolean;
  /** Serien-Stufe per „Alle Produkte anzeigen“ übersprungen (owner 2026-09-22). */
  seriesGateDismissed: boolean;
  b2bOrders: B2BStoredOrder[] | null;
  b2bOrdersLoading: boolean;
  b2bOrdersError: string | null;
  /** B2B-Shop-Funktionen im Warenkorb-Panel (Alex 26.11.2026); null = Warenkorb. */
  b2bShopView: B2BShopView | null;
  /** Sonderangebote / Neu eingetroffen je Variante (nur mit Händler-Session). */
  shopFlags: ShopCatalogFlags | null;
  /** Beschriftung des ID-Filters, wenn er aus einem Schnellfilter stammt (sonst „KI“). */
  idFilterLabel: string | null;
  /** Vororder-Modus: der Checkout startet mit Vororder. */
  preorderMode: boolean;
  /** Bundles, die in den Warenkorb gelegt wurden (Anmerkung zur Bestellung). */
  cartBundles: Array<{ number: number; name: string }>;
  cartFullOverlay: boolean;
  realtimeShortcutEnabled: boolean;
};

/**
 * ?voice=1 startet den Sprachberater einmalig und wird danach aus der URL
 * entfernt — sonst hing er an jedem Gate-Wechsel/Reload wieder als Overlay
 * im Finder (owner 2026-08-27: „Overlay blendet er trotzdem standardmaessig
 * ein"). Der Header-Button ist der Normalweg.
 */
function consumeVoiceQueryParam(): boolean {
  if (typeof window === 'undefined') return false;
  const url = new URL(window.location.href);
  const wanted = ['1', 'true'].includes(url.searchParams.get('voice') ?? '');
  if (url.searchParams.has('voice')) {
    url.searchParams.delete('voice');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }
  return wanted;
}

const createInitialState = (): State => {
  const filters = createDefaultFilterState();
  const ui = createDefaultUiState();
  const pivot = createDefaultPivotState();

  return {
    loading: true,
    error: null,
    filteredProducts: [],

    search: filters.search,
    category: filters.category,
    season: filters.season,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    weightMin: filters.weightMin,
    weightMax: filters.weightMax,
    sortMode: ui.sortMode,
    layoutMode: ui.layoutMode,
    showOnlyFavorites: ui.showOnlyFavorites,
    showFilters: ui.showFilters,

    pivotDimension: pivot.dimension,
    pivotBreadcrumbs: [pivot.rootBreadcrumb],
    availableBrands: [],
    pivotDimensions: [],
    pivotOrientation: 'columns',
    pivotGroups: [],
    pivotDefinitions: [],
    isPivotHeroMode: false,
    heroPosition: null,

    selectedProduct: null,
    selectedVariant: null,
    selectedIndex: -1,
    modalDirection: 0,
    modalSequence: [],
    hoveredProduct: null,
    mousePos: null,
    focusedIndex: -1,
    mobilePivotOpen: false,

    overlayMode: 'react', // Default to React overlay

    devSettings: createDefaultDeveloperSettings(),
    fps: 60,
    productLimit: 5000,
    zoom: 1,
    mobileFooterExpanded: false,
    dialogPosition: null,

    isQuickSearchOpen: false,
    quickSearchPrompt: '',
    quickSearchLoading: false,
    quickSearchError: null,
    aiFilterProductIds: [],
    aiLastResultCount: null,
    outfitImage: null,
    aiMissingCount: 0,
    smartJob: null,
    outfitSettingsOpen: false,
    savedOutfits: [],
    savedOutfitsOpen: false,
    favoriteIds: [],
    outfitBackground: ((): OutfitBackground => { try { return localStorage.getItem('pf-outfit-background') === 'studio' ? 'studio' : 'transparent'; } catch { return 'transparent'; } })(),
    quickSearchPosition: null,

    aiPrompt: '',
    aiPromptLoading: false,
    aiPromptError: null,
    aiSearchHistory: [],

    footerPosition: FOOTER_CONFIG.position,
    footerFloatingPosition: null,

    shouldShowV4Dialog: false,

    heroProductTrimBounds: null,
    heroProductPolygon: null,

    footerSearchTerm: '',
    searchFilterTerm: null,
    cartItems: [],
    orderSubmitting: false,
    orderResult: null,
    orderError: null,
    b2bSession: loadB2BSession(),
    b2bLoginPending: false,
    b2bLoginError: null,
    b2bPrices: {},
    b2bPricesPending: false,
    b2bVariantsById: {},
    b2bLoginOpen: false,
    restockRequests: [],
    b2bMenuOpen: false,
    hideDealerPrices: (() => { try { return localStorage.getItem('pf.hideDealerPrices') === '1'; } catch { return false; } })(),
    orderConfirmation: null,
    cartPanelOpen: false,
    b2bOrdersOpen: false,
    seriesGateDismissed: false,
    b2bOrders: null,
    b2bOrdersLoading: false,
    b2bOrdersError: null,
    b2bShopView: null,
    shopFlags: null,
    idFilterLabel: null,
    preorderMode: false,
    cartBundles: [],
    cartFullOverlay: false,
    // ?voice=1 blendet die Realtime-Flaeche ohne Tastatur ein (Handy/Tablet,
    // owner 2026-08-26 „wie am Handy testen"); Desktop zusaetzlich Ctrl+Shift+V.
    realtimeShortcutEnabled: consumeVoiceQueryParam(),
  };
};

export default class App extends React.Component<Props, State> {
  private canvasRef = React.createRef<HTMLCanvasElement>();
  private footerRef = React.createRef<HTMLDivElement>();
  private controller = new ProductFinderController();
  private fpsRaf: number | null = null;
  private fpsLastSample = 0;
  private fpsFrameCount = 0;
  private realtimeCartSource: readonly CartItem[] | null = null;
  private realtimeCartContext: ProductFinderCartContext | null = null;

  // Use global shared image queue for truly sequential loading
  private imageLoadQueue = globalImageQueue;
  private selectedMediaGroup: string | null = null;
  private selectedHeroRequestKey: string | null = null;
  private selectedHeroRequestId: string | null = null;
  /**
   * Desktop product presentation = the hero dock (dark card right, product
   * free on the left, backdrop word), regardless of whether the product was
   * clicked in hero mode or straight in the pivot grid (owner, 2026-08-23,
   * storage 120476: the grid still opened the old light card on top of
   * the helmet with a connection line and fan-out).
   */
  private usesHeroDock(): boolean {
    return !this.isMobileLayout();
  }

  /** Phone layout: the footer is a collapsed bottom bar there and stays. */
  /** Hero-Reihe oder Geschwister-Folge — dieselbe Logik wie die Buehnen-Pfeile. */
  private cardStepsInHero(): boolean {
    return this.state.isPivotHeroMode && !this.controller.isHeroRootOverview();
  }

  /** Position fuer „‹ 2 / 7 ›“ in der Handy-Karte (owner 2026-10-18). */
  private cardStepPosition(): { index: number; count: number } | undefined {
    if (this.cardStepsInHero()) {
      const hp = this.state.heroPosition ?? this.controller.getHeroPosition();
      return hp ? { index: hp.index, count: hp.count } : undefined;
    }
    const count = this.state.modalSequence.length;
    return count > 1 ? { index: this.state.selectedIndex, count } : undefined;
  }

  /** Ein Schritt in der Hero-Reihe, gemeinsam fuer Pfeil-Buttons und Tastatur.
   *  Auf dem ersten Produkt fuehrt "zurueck" zur vorigen Uebersicht. */
  private stepHeroRow = (dir: -1 | 1) => {
    if (dir < 0 && (this.state.heroPosition?.index ?? this.controller.getHeroPosition()?.index ?? 0) === 0) {
      this.heroBack();
      return;
    }
    this.controller.stepHeroProduct(dir);
    this.setState({ heroPosition: this.controller.getHeroPosition() }, this.syncHeroCardToFocus);
  };

  private stepCardProduct = (dir: -1 | 1) => {
    if (this.cardStepsInHero()) {
      this.controller.stepHeroProduct(dir);
      this.setState({ heroPosition: this.controller.getHeroPosition() }, this.syncHeroCardToFocus);
      return;
    }
    const next = this.state.selectedIndex + dir;
    if (next < 0 || next >= this.state.modalSequence.length) return;
    this.showRelativeProduct(dir);
  };

  private isMobileLayout(): boolean {
    return typeof window !== 'undefined' && window.innerWidth < 768;
  }

  private useArcturianRenderer(): boolean {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('renderer') === 'arcturian';
  }

  state: State = createInitialState();

  async componentDidMount() {
    this.controller.setEntryTitle(this.props.categoryLabel ?? '');
    initPfTrace(this.traceSnapshot);
    // Outfit-Bild fuer jedes Agenten-Ergebnis, auch aus der Sprach-Suche
    this.controller.onAgentProductsApplied = ids => this.startOutfitImage(ids);
    this.loadSavedOutfits();
    this.loadFavorites();
    window.addEventListener('resize', this.scrollCrumbsToEnd);
    window.setTimeout(this.scrollCrumbsToEnd, 0);
    // Finder aktiv: der schwebende Vollmodus-Schalter der Gate-Seiten tritt
    // zurück, der Finder hat ihn im Header.
    document.body.classList.add('pf-finder-active');
    // Gespeicherte Händler-Sitzung (Veloconnect) prüfen — nicht blockierend.
    void this.validateB2BSessionOnBoot();
    this.loadRestockRequests();
    window.addEventListener('keydown', this.handleRealtimeDemoHotkey);
    // Marken fuer das Breadcrumb-Dropdown (Markenwechsel im Kontext)
    fetchFacets().then((data: any) => {
      const brands = Array.isArray(data?.brands)
        ? data.brands.filter((b: any) => typeof b?.name === 'string' && (b.count_with_image ?? 0) > 0)
        : [];
      this.setState({ availableBrands: brands });
    }).catch(() => { /* Dropdown bleibt leer, Crumb-Klick geht weiter zur Markenwahl */ });
    const canvas = this.canvasRef.current;
    if (!canvas) return;

    // Load category media in parallel with controller initialization
    const mediaPromise = categoryMediaService.load().catch(err => {
      console.warn('[App] Failed to load category media, continuing without hero images:', err);
    });

    // Configure controller BEFORE initialize (avoids multiple layout re-triggers)
    this.controller.productsOnGpu = this.useArcturianRenderer();
    // Dev/diagnostics handle: lets a test or the owner inspect the live pivot
    // engine (which dimension, which buckets) from the console. Read-only use.
    if (typeof window !== 'undefined') (window as any).__pfController = this.controller;
    if (typeof window !== "undefined") (window as any).__pfApp = this;
    this.controller.preConfig = {
      gridConfig: this.state.devSettings.gridConfig,
      animationDuration: this.state.devSettings.animationDuration,
      priceBucketMode: this.state.devSettings.priceBucketMode,
      priceBucketCount: this.state.devSettings.priceBucketCount,
      minCellSize: this.state.devSettings.minCellSize,
      cellSizeOverride: this.state.devSettings.cellSizeOverride,
      orientation: this.computePivotOrientation(),
      brand: this.props.brand ?? undefined,
      entrySelection: this.props.entrySelection ?? undefined,
    };
    await this.controller.initialize(canvas);
    await mediaPromise;
    this.setState({ pivotOrientation: this.controller.preConfig.orientation ?? this.state.pivotOrientation }, () => this.syncPivotUI());

    // Listen to controller state changes
    this.controller.addListener(state => {
      this.maybeAutoOpenSingleHero();
      const currentProduct = this.state.selectedProduct;
      const groupKey = currentProduct ? this.controller.getGroupKeyForProduct(currentProduct) : undefined;
      const sequence = groupKey
        ? this.controller.getDisplayOrderForGroup(groupKey).map(p => p.id)
        : this.controller.getDisplayOrder().map(p => p.id);
      this.setState({
        loading: state.loading,
        error: state.error,
        filteredProducts: state.filteredProducts,
        pivotGroups: state.pivotGroups,
        modalSequence: sequence
      }, () => {
        this.syncPivotUI();
        if (this.state.selectedProduct) {
          const idx = sequence.indexOf(this.state.selectedProduct.id);
          if (idx >= 0) {
            const updatedProduct = this.controller.getDisplayOrder().find(p => p.id === sequence[idx])
              ?? this.state.filteredProducts.find(p => p.id === sequence[idx]);
            if (updatedProduct) {
              this.setState({ selectedIndex: idx, selectedProduct: updatedProduct, modalDirection: 0 });
            }
          } else {
            this.setState({ selectedProduct: null, selectedIndex: -1, modalDirection: 0 });
          }
        }
      });
    });

    // Setup event listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('resize', this.handleOrientationChange);
    canvas.addEventListener('click', this.handleCanvasClick);
    canvas.addEventListener('mousemove', this.handleCanvasMouseMove);
    canvas.addEventListener('mouseleave', this.handleCanvasMouseLeave);

    // Touch events for mobile
    canvas.addEventListener('touchend', this.handleCanvasTouchEnd);
    canvas.addEventListener('touchmove', this.handleCanvasTouchMove, { passive: true }); // Passive for better scroll performance

    document.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keydown', this.handleQuickSearchHotkey);

    // Setup browser history management for back button
    window.addEventListener('popstate', this.handlePopState);
    // The entry shell already owns the preceding browser-history steps.
    // Replace the current catalog state instead of duplicating the URL, so a
    // single Back returns from the catalog to category selection.
    history.replaceState(
      { ...(history.state ?? {}), type: 'initial', breadcrumbs: this.state.pivotBreadcrumbs },
      '',
      window.location.href,
    );

    // Start FPS counter
    this.startFPSCounter();

    // Initial resize
    requestAnimationFrame(() => this.handleResize());
  }

  componentWillUnmount(): void {
    window.removeEventListener('resize', this.scrollCrumbsToEnd);
    document.body.classList.remove('pf-finder-active');
    this.controller.destroy();
    this.stopFPSCounter();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('popstate', this.handlePopState);
    document.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keydown', this.handleQuickSearchHotkey);
    window.removeEventListener('keydown', this.handleRealtimeDemoHotkey);
    const canvas = this.canvasRef.current;
    if (canvas) {
      canvas.removeEventListener('click', this.handleCanvasClick);
      canvas.removeEventListener('mousemove', this.handleCanvasMouseMove);
      canvas.removeEventListener('mouseleave', this.handleCanvasMouseLeave);
      canvas.removeEventListener('touchend', this.handleCanvasTouchEnd);
      canvas.removeEventListener('touchmove', this.handleCanvasTouchMove, { passive: true } as any);
    }
    window.removeEventListener('resize', this.handleOrientationChange);
  }

  private sheetObserver: ResizeObserver | null = null;

  componentDidUpdate(prevProps: Props, prevState: State): void {
    if (prevState.pivotBreadcrumbs !== this.state.pivotBreadcrumbs || prevProps.categoryLabel !== this.props.categoryLabel
      || prevState.aiFilterProductIds !== this.state.aiFilterProductIds || prevState.searchFilterTerm !== this.state.searchFilterTerm) {
      this.scrollCrumbsToEnd();
    }
    if (prevProps.categoryLabel !== this.props.categoryLabel) this.controller.setEntryTitle(this.props.categoryLabel ?? '');
    // Benachrichtigungen mit der Haendler-Session laden bzw. leeren
    if (prevState.b2bSession?.token !== this.state.b2bSession?.token) { this.loadRestockRequests(); this.loadSavedOutfits(); this.loadFavorites(); this.loadShopFlags(); }
    if (this.state.b2bSession && (prevState.cartItems !== this.state.cartItems
        || prevState.selectedProduct?.id !== this.state.selectedProduct?.id)) {
      this.scheduleB2BPriceRefresh();
    }
    // Phone bottom sheet: publish its real height so the hero arrows and
    // counter sit just above it (48vh is only the sheet's maximum).
    if ((prevState.selectedProduct !== this.state.selectedProduct
        || prevState.selectedVariant !== this.state.selectedVariant) && this.state.selectedProduct) {
      this.preloadDialogGallery();
    }
    if (prevState.selectedProduct && !this.state.selectedProduct) {
      this.controller.exitHeroPresentation();
    }
    if (prevState.selectedProduct !== this.state.selectedProduct && this.isMobileLayout()) {
      this.sheetObserver?.disconnect();
      this.sheetObserver = null;
      requestAnimationFrame(() => {
        const sheet = document.querySelector<HTMLElement>('.pom-info-panel');
        const stage = document.querySelector<HTMLElement>('.pf-stage');
        if (!stage) return;
        if (!sheet || !this.state.selectedProduct) { stage.style.removeProperty('--pf-sheet-h'); return; }
        const publish = () => {
          const sheetRect = sheet.getBoundingClientRect();
          const stageRect = stage.getBoundingClientRect();
          stage.style.setProperty('--pf-sheet-h', `${Math.round(sheetRect.height + 8)}px`);
          // Abstand Stage-UNTERKANTE -> Sheet-OBERKANTE: die Stage endet auf
          // iOS hinter der Browser-Toolbar, das Sheet ist viewport-fixed —
          // 'bottom: sheetH+16' relativ zur Stage lag darum unterm Sheet
          // (media 120703). Pfeile/Counter haengen jetzt an dieser Messung.
          stage.style.setProperty('--pf-sheet-gap', `${Math.round(Math.max(0, stageRect.bottom - sheetRect.top))}px`);
          // Produkt ins gemessene Band zentrieren (Sheet-Hoehe ist erst
          // jetzt bekannt bzw. gewachsen).
          this.controller.refitPhoneBand();
        };
        publish();
        // The sheet animates in and grows as its content loads — follow it.
        if (typeof ResizeObserver !== 'undefined') {
          this.sheetObserver = new ResizeObserver(publish);
          this.sheetObserver.observe(sheet);
        }
      });
    }
    const previousProductId = prevState.selectedProduct?.id ?? null;
    const currentProductId = this.state.selectedProduct?.id ?? null;
    const selectedProductChanged = previousProductId !== currentProductId;
    const variantKey = (variant: any): string | null => {
      if (!variant) return null;
      return String(variant.sku ?? variant.id ?? variant.name ?? '');
    };
    const selectedVariantChanged = variantKey(prevState.selectedVariant)
      !== variantKey(this.state.selectedVariant);

    // Update filter criteria
    if (
      prevState.search !== this.state.search ||
      prevState.category !== this.state.category ||
      prevState.season !== this.state.season ||
      prevState.priceMin !== this.state.priceMin ||
      prevState.priceMax !== this.state.priceMax ||
      prevState.weightMin !== this.state.weightMin ||
      prevState.weightMax !== this.state.weightMax
    ) {
      this.controller.setFilterCriteria({
        search: this.state.search,
        category: this.state.category,
        season: this.state.season,
        priceMin: this.state.priceMin,
        priceMax: this.state.priceMax,
        weightMin: this.state.weightMin,
        weightMax: this.state.weightMax,
      });
    }

    // Update sort mode
    if (prevState.sortMode !== this.state.sortMode) {
      this.controller.setSortMode(this.state.sortMode);
    }

    // Update layout mode
    if (prevState.layoutMode !== this.state.layoutMode) {
      this.controller.setLayoutMode(this.state.layoutMode);
    }

    // Update favorites filter
    if (prevState.showOnlyFavorites !== this.state.showOnlyFavorites) {
      this.controller.setShowOnlyFavorites(this.state.showOnlyFavorites);
    }

    // Update hover state
    if (prevState.hoveredProduct !== this.state.hoveredProduct) {
      this.controller.setHoveredProduct(this.state.hoveredProduct);
    }

    // Update focus state
    if (prevState.focusedIndex !== this.state.focusedIndex) {
      const { filteredProducts, focusedIndex } = this.state;
      const focusedProduct = focusedIndex >= 0 && focusedIndex < filteredProducts.length
        ? filteredProducts[focusedIndex]
        : null;
      this.controller.setFocusedProduct(focusedProduct);
    }

    // Update dialog position for connection line (separate from image loading)
    if (prevState.dialogPosition !== this.state.dialogPosition) {
      const renderer = this.controller.getRenderer();
      if (renderer && this.state.overlayMode === 'react' && this.state.selectedProduct && this.state.dialogPosition) {
        const node = this.controller.getProductNode(this.state.selectedProduct.id);
        if (node) {
          const nodeX = node.posX.targetValue ?? node.posX.value ?? 0;
          const nodeY = node.posY.targetValue ?? node.posY.value ?? 0;
          const nodeW = node.width.targetValue ?? node.width.value ?? 0;
          const nodeH = node.height.targetValue ?? node.height.value ?? 0;

          const productCenterX = nodeX + nodeW / 2;
          const productCenterY = nodeY + nodeH / 2;

          // Update connection line (but NOT in Hero Mode with video / desktop dock)
          if (!this.state.isPivotHeroMode && !this.usesHeroDock()) {
            renderer.dialogConnectionPoint = { x: productCenterX, y: productCenterY };
            renderer.dialogPosition = {
              x: this.state.dialogPosition.x,
              y: this.state.dialogPosition.y + 150 // Approximate middle of dialog
            };
          } else {
            // Clear connection line in Hero Mode
            renderer.dialogConnectionPoint = null;
            renderer.dialogPosition = null;
          }
        }
      }
    }

    // Update selected product overlay and load images (only when product/variant changes)
    if (
      selectedProductChanged ||
      selectedVariantChanged ||
      prevState.devSettings.heroDisplayMode !== this.state.devSettings.heroDisplayMode ||
      prevState.devSettings.overlayScaleMode !== this.state.devSettings.overlayScaleMode ||
      prevState.overlayMode !== this.state.overlayMode
    ) {
      const renderer = this.controller.getRenderer();
      if (renderer) {
        renderer.heroDisplayMode = this.state.devSettings.heroDisplayMode;
        renderer.overlayScaleMode = this.state.devSettings.overlayScaleMode;
        renderer.imageSpreadDirection = this.state.devSettings.imageSpreadDirection;
        renderer.rectMode = this.state.devSettings.rectMode;

        // Load variant images for stacked display (React mode)
        if (this.state.overlayMode === 'react' && this.state.selectedProduct) {
          // Set selected product so renderer knows which product to draw stacked images for
          renderer.selectedProduct = this.state.selectedProduct;

          // Reset trim bounds when product changes
          if (selectedProductChanged) {
            renderer.heroProductTrimBounds = null;
          }

          // Get node bounds for LOD and connection line
          const node = this.controller.getProductNode(this.state.selectedProduct.id);
          if (node) {
            const nodeX = node.posX.targetValue ?? node.posX.value ?? 0;
            const nodeY = node.posY.targetValue ?? node.posY.value ?? 0;
            const nodeW = node.width.targetValue ?? node.width.value ?? 0;
            const nodeH = node.height.targetValue ?? node.height.value ?? 0;

            // Set bounds for pivot LOD system
            renderer.selectedProductBounds = { x: nodeX, y: nodeY, width: nodeW, height: nodeH };

            // Update connection line position (but NOT in Hero Mode with video)
            if (this.state.dialogPosition && !this.state.isPivotHeroMode && !this.usesHeroDock()) {
              const productCenterX = nodeX + nodeW / 2;
              const productCenterY = nodeY + nodeH / 2;

              renderer.dialogConnectionPoint = { x: productCenterX, y: productCenterY };
              renderer.dialogPosition = {
                x: this.state.dialogPosition.x,
                y: this.state.dialogPosition.y + 150
              };
            } else if (this.state.isPivotHeroMode || this.usesHeroDock()) {
              // Clear connection line in Hero Mode / desktop dock
              renderer.dialogConnectionPoint = null;
              renderer.dialogPosition = null;
            }
          }

          // Collect alternative images for stacked display
          // Pivot Mode: Load different perspectives of SAME variant
          // Hero Mode: Load different color variants of SAME product
          const product = this.state.selectedProduct as any;
          const alternativeImages: Array<{
            storageId: number;
            src: string;
            loadedImage?: HTMLImageElement;
            orientation?: 'portrait' | 'landscape';
          }> = [];

          // Get the current variant (or primary variant if none selected)
          const currentVariant = this.state.selectedVariant || getPrimaryVariant(product);

            if (currentVariant) {
              // Check if we're in Hero Mode
              const isHeroMode = this.state.isPivotHeroMode;

              let imagesToLoad: Array<{ storageId: number; role?: string; src?: string; variantName?: string }> = [];

              if (isHeroMode) {
                // Hero Mode: Load hero image of each unique color variant
                const uniqueVariants = getUniqueColorVariants(product);

                // Load hero images for ALL color variants (not just current)
                for (const variant of uniqueVariants) {
                  const variantImages = getImagesForVariant(product, variant);
                  if (variantImages.length > 0 && variantImages[0].storageId) {
                    // Only add hero image (first image) for each variant, include variant name
                    imagesToLoad.push({
                      ...variantImages[0],
                      variantName: variant.name
                    });
                  }
                }
              } else {
                // Pivot Mode: Load all images (perspectives) of current variant
                imagesToLoad = getImagesForVariant(product, currentVariant);
              }

              // API payloads can repeat the same storage asset across media
              // roles. A repeated first asset used to enqueue both the hero
              // and an "alternative", wasting a slot and aborting/retrying the
              // exact image the user is waiting for.
              const seenStorageIds = new Set<number>();
              const variantImages = imagesToLoad.filter(image => {
                if (!image.storageId || seenStorageIds.has(image.storageId)) return false;
                seenStorageIds.add(image.storageId);
                return true;
              });

              // The media IDs form the visual identity. Size variants commonly
              // share those IDs and must not cancel/restart the same hero load.
              const mediaIdentity = variantImages.map(image => image.storageId).join('-') || 'none';
              const productGroup = `product-${this.state.selectedProduct.id}-${mediaIdentity}`;
              if (this.selectedMediaGroup !== productGroup) {
                if (this.selectedMediaGroup) this.imageLoadQueue.cancelGroup(this.selectedMediaGroup);
                this.selectedMediaGroup = productGroup;
              }

              // IMMEDIATELY load hero image with HIGHEST priority (priority: 0)
              // This ensures the main selected product image loads BEFORE alternative images
              if (variantImages.length > 0 && variantImages[0].storageId) {
                const heroStorageId = variantImages[0].storageId;
                const selectedProductId = this.state.selectedProduct.id;
                const heroRequestKey = `${selectedProductId}:${heroStorageId}`;
                const heroSrc = buildMediaUrl({
                  storageId: heroStorageId,
                  width: 1300,
                  quality: 85,
                  // Same crop as the grid tile it grows out of. Grid = trim,
                  // hero = untrimmed meant every zoom-in ended with the product
                  // visibly shrinking once the large image landed.
                  trim: true,
                });

                if (this.selectedHeroRequestKey !== heroRequestKey) {
                  if (this.selectedHeroRequestId) this.imageLoadQueue.cancel(this.selectedHeroRequestId);
                  const heroRequestId = `selected-hero-${heroRequestKey}`;
                  this.selectedHeroRequestKey = heroRequestKey;
                  this.selectedHeroRequestId = heroRequestId;
                  renderer.resetSelectedHeroImage();
                  renderer.beginSelectedHeroImageLoad(1300);
                  performance.mark('productfinder-selected-hero-requested', {
                    detail: { productId: selectedProductId, storageId: heroStorageId },
                  });

                  this.imageLoadQueue.add({
                  id: heroRequestId,
                  url: heroSrc,
                  group: `selected-hero-${selectedProductId}`,
                  priority: 0, // HIGHEST PRIORITY - load hero image FIRST!
                  metadata: { storageId: heroStorageId, index: 0, isHero: true }
                }).then(result => {
                  // Use the completed request immediately. Previously this
                  // result was discarded and the centred product stayed on its
                  // 180px grid thumbnail until the independent LOD scan ran.
                  if (
                    this.state.selectedProduct?.id !== selectedProductId
                    || this.selectedHeroRequestKey !== heroRequestKey
                  ) return;
                  this.selectedHeroRequestId = null;
                  renderer.applySelectedHeroImage(result.image, 1300);
                  performance.mark('productfinder-selected-hero-ready', {
                    detail: { productId: selectedProductId, storageId: heroStorageId },
                  });

                  // Fetch trim bounds for text positioning
                  const STORAGE_API_BASE = CENTRAL_STORAGE_BASE;
                  const trimBoundsUrl = `${STORAGE_API_BASE}/storage/media/${heroStorageId}/trim-bounds`;
                  console.log('[App] Fetching trim bounds for storage ID:', heroStorageId, 'URL:', trimBoundsUrl);
                  const trimBoundsRequest: RequestInit = {
                    headers: { 'X-API-Key': CENTRAL_STORAGE_KEY },
                  };
                  fetch(trimBoundsUrl, trimBoundsRequest)
                    .then(async res => {
                      console.log('[App] Trim bounds response status:', res.status);
                      if (!res.ok && res.status !== 404) {
                        throw new Error(`Trim bounds request failed (${res.status})`);
                      }
                      const data = await res.json();
                      console.log('[App] Trim bounds data received:', JSON.stringify(data, null, 2));

                      if (res.status === 404) {
                        console.warn('[App] 404 - Trim bounds not cached yet. Triggering computation...');
                        // Trigger computation by calling with ?generate=true (default is already true, but being explicit)
                        const refreshUrl = `${trimBoundsUrl}?generate=true`;
                        console.log('[App] Fetching with generate=true:', refreshUrl);
                        const refreshRes = await fetch(refreshUrl, trimBoundsRequest);
                        if (!refreshRes.ok) {
                          throw new Error(`Trim bounds generation failed (${refreshRes.status})`);
                        }
                        const refreshData = await refreshRes.json();
                        console.log('[App] Generate response:', JSON.stringify(refreshData, null, 2));
                        return refreshData;
                      }
                      return data;
                    })
                    .then(data => {
                      // API returns trim bounds data directly, with 'normalized' array [x1, y1, x2, y2]
                      if (data.normalized && Array.isArray(data.normalized) && data.normalized.length === 4) {
                        const [x1, y1, x2, y2] = data.normalized;
                        const trimBounds = {
                          x: x1,
                          y: y1,
                          width: x2 - x1,
                          height: y2 - y1,
                        };
                        console.log('[App] ✓ Setting trim bounds:', trimBounds, 'from normalized:', data.normalized);
                        this.setState({ heroProductTrimBounds: trimBounds });
                      } else {
                        console.warn('[App] ✗ Invalid trim bounds response data:', data);
                      }
                    })
                    .catch(err => {
                      console.error('[App] Failed to load trim bounds for storage ID', heroStorageId, ':', err);
                    });
                }).catch(error => {
                  if (
                    this.state.selectedProduct?.id === selectedProductId
                    && this.selectedHeroRequestKey === heroRequestKey
                  ) {
                    renderer.failSelectedHeroImageLoad();
                    this.selectedHeroRequestKey = null;
                    this.selectedHeroRequestId = null;
                  }
                  if (error.error?.message !== 'Request cancelled' && error.error?.message !== 'Request no longer relevant') {
                    console.warn('[App] Failed to load hero image:', heroStorageId, error.error);
                  }
                  });
                }
              }

              // Load alternative images for spread animation (skip first image as it's the hero image)
              // Queue handles parallel/sequential loading and prevents browser connection limit issues
              for (let i = 1; i < variantImages.length; i++) {
                const variantImg = variantImages[i];
                const storageId = variantImg.storageId;
                const variantName = (variantImg as any).variantName; // Variant name from hero mode

                // Use high-res images (1300px @ 85% quality) - same as LOD system
                // Keep full image as product images are not perfectly isolated
                // Only specify width to preserve aspect ratio
                const src = buildMediaUrl({
                  storageId,
                  width: 1300,
                  quality: 85,
                  trim: true, // same crop as grid tiles and dialog thumbnails
                });
                const imgObj: any = { storageId, src, variantName };

                // Add to load queue
                this.imageLoadQueue.add({
                  id: `${productGroup}-img-${i}`,
                  url: src,
                  group: productGroup,
                  priority: 100 + i, // Alternative images: priority 100+ (after thumbnails, before LOD)
                  metadata: { storageId, index: i }
                }).then(result => {
                  // Image loaded successfully
                  imgObj.loadedImage = result.image;
                  imgObj.orientation = result.image.height > result.image.width ? 'portrait' : 'landscape';
                }).catch(error => {
                  // Only log real errors, not cancelled requests (expected when switching products)
                  if (error.error?.message !== 'Request cancelled' && error.error?.message !== 'Request no longer relevant') {
                    console.warn('[App] Failed to load alternative image:', storageId, error.error);
                  }
                });

                alternativeImages.push(imgObj);
              }
            } else {
              if (this.selectedHeroRequestId) this.imageLoadQueue.cancel(this.selectedHeroRequestId);
              this.selectedHeroRequestKey = null;
              this.selectedHeroRequestId = null;
              renderer.resetSelectedHeroImage();
            }

          renderer.alternativeImages = alternativeImages.length > 0 ? alternativeImages : null;
        } else {
          // No selected product - clear images
          if (this.selectedMediaGroup) this.imageLoadQueue.cancelGroup(this.selectedMediaGroup);
          if (this.selectedHeroRequestId) this.imageLoadQueue.cancel(this.selectedHeroRequestId);
          this.selectedMediaGroup = null;
          this.selectedHeroRequestKey = null;
          this.selectedHeroRequestId = null;
          renderer.alternativeImages = null;
          renderer.resetSelectedHeroImage();
          renderer.dialogConnectionPoint = null;
          renderer.dialogPosition = null;
        }

        // Only render in Canvas if overlayMode is 'canvas'
        if (this.state.overlayMode === 'canvas' && this.state.selectedProduct && this.state.devSettings.heroDisplayMode === 'overlay') {
          const node = this.controller.getProductNode(this.state.selectedProduct.id);
          if (node) {
            const nodeX = node.posX.targetValue ?? node.posX.value ?? 0;
            const nodeY = node.posY.targetValue ?? node.posY.value ?? 0;
            const nodeW = node.width.targetValue ?? node.width.value ?? 0;
            const nodeH = node.height.targetValue ?? node.height.value ?? 0;

            const productCenterX = nodeX + nodeW / 2;
            const productCenterY = nodeY + nodeH / 2;

            renderer.selectedProduct = this.state.selectedProduct;
            renderer.selectedProductAnchor = { x: productCenterX, y: productCenterY };
            // Pass the same node bounds to ensure consistency
            renderer.selectedProductBounds = { x: nodeX, y: nodeY, width: nodeW, height: nodeH };

            // Setting overlay for product
          } else {
            console.warn('[App] Node not found for selected product:', this.state.selectedProduct.id);
          }
        } else if (!this.state.selectedProduct) {
          // No selection in ANY mode: clear. The old "keep in react mode"
          // guard left renderer.selectedProduct set after closing/back —
          // the hero backdrop word kept drawing behind the grid (120551).
          renderer.selectedProduct = null;
          renderer.selectedProductAnchor = null;
          renderer.selectedProductBounds = null;
        }
      }
    }

    // Update trim bounds for Hero Mode text positioning
    if (prevState.heroProductTrimBounds !== this.state.heroProductTrimBounds) {
      const renderer = this.controller.getRenderer();
      if (renderer) {
        renderer.heroProductTrimBounds = this.state.heroProductTrimBounds;
        console.log('[App] Updated renderer trim bounds:', this.state.heroProductTrimBounds);
      }
    }

  }

  private handleResize = () => {
    const canvas = this.canvasRef.current;
    const footer = this.footerRef.current;

    if (canvas && footer) {
      const footerPosition = this.state.footerPosition;
      const isMobile = window.innerWidth < 768;
      const effectivePosition = isMobile && (footerPosition === 'left' || footerPosition === 'right')
        ? 'bottom' : footerPosition;

      // Set canvas insets ONLY for footer sidebar modes (not for padding config)
      // This prevents products from going under the footer panel
      if (effectivePosition === 'left' || effectivePosition === 'right') {
        const footerWidth = footer.offsetWidth;

        if (effectivePosition === 'left') {
          canvas.style.left = `${footerWidth}px`;
          canvas.style.right = '0px';
        } else if (effectivePosition === 'right') {
          canvas.style.left = '0px';
          canvas.style.right = `${footerWidth}px`;
        }
      } else {
        // Bottom/floating modes - no insets needed
        canvas.style.left = '0px';
        canvas.style.right = '0px';
      }

      // Never set top/bottom insets (those are controlled by padding config in layout)
      canvas.style.top = '0px';
      canvas.style.bottom = '0px';
    }

    // Controller's handleResize will read CSS insets and adjust canvas accordingly
    this.controller.handleResize();
  };

  private handleOrientationChange = () => {
    const orientation = this.computePivotOrientation();
    if (orientation !== this.state.pivotOrientation) {
      this.controller.setPivotOrientation(orientation);
      this.setState({ pivotOrientation: orientation });
    }
  };

  // Dialog callbacks (as class methods to prevent re-creation on each render)
  private handleDialogPositionChange = (pos: { x: number; y: number }) => {
    // Only update if position actually changed
    const current = this.state.dialogPosition;
    if (!current || current.x !== pos.x || current.y !== pos.y) {
      this.setState({ dialogPosition: pos });
    }
  };

  /**
   * 1300 px gallery images already fetched for the open card, by storage id.
   * Fed by the background preload below and by handleDialogImageSelect's
   * on-demand loads; read by the card's auto-cycle so it only ever advances
   * to an image that is fully downloaded.
   */
  private heroHiResCache = new Map<number, HTMLImageElement>();

  /** Queue 1300 px loads for the card's gallery (perspectives of the active variant). */
  private preloadDialogGallery = () => {
    const product = this.state.selectedProduct as any;
    if (!product) return;
    const variant = this.state.selectedVariant || getPrimaryVariant(product);
    if (!variant) return;
    if (this.heroHiResCache.size > 80) this.heroHiResCache.clear();
    const images = getImagesForVariant(product, variant).filter(i => i.storageId);
    images.forEach((im, i) => {
      const sid = im.storageId as number;
      if (this.heroHiResCache.has(sid)) return;
      const url = buildMediaUrl({ storageId: sid, width: 1300, quality: 85, trim: true });
      this.imageLoadQueue.add({
        id: `dialog-hires-${sid}`,
        url,
        group: 'dialog-hires',
        priority: 150 + i, // behind the selected hero (0) and alternatives (100+)
      }).then(r => { this.heroHiResCache.set(sid, r.image); }).catch(() => {});
    });
  };

  /** Is the 1300 px version of this gallery image already in memory? */
  /** Mitte und Unterkante des gewaehlten Produkts in Bildschirmpixeln. */
  private getStageAnchor = (): StageAnchor | null => {
    const product = this.state.selectedProduct;
    const canvas = this.canvasRef.current;
    const anchor = product && canvas ? this.controller.getProductStageAnchor(String(product.id)) : null;
    if (!anchor || !canvas) return null;
    const box = canvas.getBoundingClientRect();
    return { centerX: box.left + anchor.centerX, bottom: box.top + anchor.bottom };
  };

  private getDockInset = (productId: string, cardWidth: number): number | null =>
    this.controller.getDockInset(productId, cardWidth);

  private isHiResReady = (storageId: number): boolean => {
    const ready = (i?: HTMLImageElement | null) => !!(i && i.complete && i.naturalWidth > 0);
    if (ready(this.heroHiResCache.get(storageId))) return true;
    const renderer = this.controller.getRenderer();
    return ready(renderer?.alternativeImages?.find(a => a.storageId === storageId)?.loadedImage);
  };

  private handleDialogImageSelect = (storageId: number, thumbnailImage?: HTMLImageElement) => {
    const renderer = this.controller.getRenderer();
    if (!renderer) return;

    // The alternative images are preloaded at 1300 px the moment a product
    // is selected (see the spread-animation loader above). Use that copy:
    // no intermediate state at all for the common case. Before, this handler
    // ignored the cache, showed the 130 px dialog thumbnail stretched to
    // ~900 px and re-fetched the large file (owner report 2026-08-23,
    // storage 120467).
    const preloaded = this.heroHiResCache.get(storageId)
      ?? renderer.alternativeImages?.find(a => a.storageId === storageId)?.loadedImage;
    if (preloaded && preloaded.complete && preloaded.naturalWidth > 0) {
      renderer.selectedVariantHeroImage = preloaded;
      return;
    }

    // Kein 130-px-Vorschaubild als Zwischenstand: auf ~900 px hochgezogen
    // wirkte es verzerrt und matschig (owner 2026-10-21, media 131830). Das
    // bisherige Bild bleibt stehen, bis das grosse da ist, dann blendet der
    // Renderer ueber.
    void thumbnailImage;

    // Same crop as the thumbnail (trim) — a trimmed 130 px placeholder
    // replaced by an untrimmed 1300 px image made the product visibly
    // shrink when the large one arrived. That jump was the "lame" part.
    const src = buildMediaUrl({ storageId, width: 1300, quality: 85, trim: true });
    const img = new Image();
    img.onload = () => {
      this.heroHiResCache.set(storageId, img);
      if (renderer) {
        renderer.selectedVariantHeroImage = img;
      }
    };
    img.src = src;
  };

  private handleDialogVariantChange = (variant: any) => {
    // Only update if variant actually changed
    const currentVariant = this.state.selectedVariant;
    const newVariantId = variant?.sku || variant?.id || variant?.name || '';
    const currentVariantId = currentVariant?.sku || currentVariant?.id || currentVariant?.name || '';
    if (newVariantId !== currentVariantId) {
      this.setState({ selectedVariant: variant });
    }
  };

  /** Visible chip selection only; never project a SKU or arbitrary product content. */
  private getRealtimeSelectedVariant = (): { size?: string; color?: string } | null => {
    return getRealtimeVariantContext(this.state.selectedVariant);
  };

  // Footer drag functionality
  private footerDragOffset: { x: number; y: number } | null = null;

  private handleFooterDragStart = (e: React.MouseEvent) => {
    if (this.state.footerPosition !== 'floating') return;

    // Calculate offset from mouse to footer top-left
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    this.footerDragOffset = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    // Initialize position if not set
    if (!this.state.footerFloatingPosition) {
      this.setState({
        footerFloatingPosition: {
          x: rect.left,
          y: rect.top,
        },
      });
    }

    document.addEventListener('mousemove', this.handleFooterDrag);
    document.addEventListener('mouseup', this.handleFooterDragEnd);
  };

  private handleFooterDrag = (e: MouseEvent) => {
    if (!this.footerDragOffset) return;

    const newX = e.clientX - this.footerDragOffset.x;
    const newY = e.clientY - this.footerDragOffset.y;

    // Keep within viewport bounds
    const maxX = window.innerWidth - 320; // Footer width
    const maxY = window.innerHeight - 200; // Min footer height

    this.setState({
      footerFloatingPosition: {
        x: Math.max(0, Math.min(newX, maxX)),
        y: Math.max(30, Math.min(newY, maxY)), // Below header
      },
    });
  };

  private handleFooterDragEnd = () => {
    this.footerDragOffset = null;
    document.removeEventListener('mousemove', this.handleFooterDrag);
    document.removeEventListener('mouseup', this.handleFooterDragEnd);
  };
  
  private computePivotOrientation(): Orientation {
    const { innerWidth, innerHeight } = window;
    return innerWidth >= innerHeight ? 'columns' : 'rows';
  }
  
  private syncPivotUI = () => {
    this.clearKeyboardFocus();
    const currentDim = this.controller.getPivotDimension();
    const availableDims = this.controller.getAvailablePivotDimensions();
    const definitions = this.controller.getPivotDimensionDefinitions();
    const preferredOrder = definitions.map(def => def.key);
    // Keep a stable order based on analyzer definitions. Do not reorder chips dynamically.
    const dims: GroupDimension[] = [...preferredOrder];
    const sequence = this.controller.getDisplayOrder().map(p => p.id);
    // Filter out weight dimension (not useful for pivoting)
    const filteredDims = dims.filter(dim => dim !== 'attribute:weight');
    this.setState({
      pivotBreadcrumbs: this.controller.getPivotBreadcrumbs(),
      pivotDimension: currentDim,
      pivotDimensions: filteredDims,
      pivotDefinitions: definitions,
      pivotOrientation: this.controller.getPivotOrientation(),
      pivotGroups: this.controller.getPivotGroups(),
      modalSequence: sequence,
      isPivotHeroMode: this.controller.isPivotHeroMode(),
      heroPosition: this.controller.getHeroPosition(),
    });
    this.maybeAutoOpenSingleHero();
  };

  /**
   * A hero leaf with exactly one product behaves as if that product were
   * already clicked: the card opens by itself (issue #1309). Guarded per
   * breadcrumb path so closing the card does not reopen it; leaving the
   * leaf clears the guard.
   */
  private autoOpenedLeafKey: string | null = null;

  private maybeAutoOpenSingleHero = () => {
    const crumbKey = this.controller.getPivotBreadcrumbs().join('>');
    const order = this.controller.getDisplayOrder();
    // Any path change re-arms the auto-open; only closing the card while
    // STAYING on the leaf keeps it shut.
    if (this.autoOpenedLeafKey && this.autoOpenedLeafKey !== crumbKey) this.autoOpenedLeafKey = null;
    // Auch am Kategorie-Root: EIN Produkt braucht keine Gruppen-Overview —
    // direkt in den Hero mit Karte (owner 2026-08-25, media 120660/120661;
    // der fruehere Root-Guard stammte aus #1309, wo es nur um Drill-Ebenen
    // ging).
    const eligible = this.controller.isPivotHeroMode()
      && order.length === 1;
    if (!eligible) return;
    if (this.autoOpenedLeafKey === crumbKey || this.state.selectedProduct) return;
    this.autoOpenedLeafKey = crumbKey;
    // Let the hero layout settle before centring + docking the card.
    setTimeout(() => {
      if (this.state.selectedProduct) return;
      if (this.controller.getPivotBreadcrumbs().join('>') !== crumbKey) return;
      const only = this.controller.getDisplayOrder()[0];
      if (only) this.openProductDetails(only, { pushHistory: false });
    }, 450);
  };

  private startFPSCounter = () => {
    this.fpsLastSample = performance.now();
    this.fpsFrameCount = 0;
    const tick = (now: number) => {
      this.fpsFrameCount += 1;
      if (now - this.fpsLastSample >= 500) {
        const elapsed = now - this.fpsLastSample;
        const fps = Math.round((this.fpsFrameCount * 1000) / elapsed);
        const zoom = this.controller.getZoom();

        // Only setState when something actually changed — the unconditional
        // 500ms setState re-rendered the whole app shell forever (issue #256).
        const zoomChanged = Math.abs(zoom - this.state.zoom) > 0.01;
        const fpsChanged = fps !== this.state.fps;
        // Hero counter ("01 / 04") follows swipes, which bypass setState.
        const hp = this.state.isPivotHeroMode ? this.controller.getHeroPosition() : null;
        const heroChanged = (hp?.index ?? -1) !== (this.state.heroPosition?.index ?? -1)
          || (hp?.count ?? 0) !== (this.state.heroPosition?.count ?? 0);
        if (zoomChanged && heroChanged) {
          this.setState({ fps, zoom, heroPosition: hp });
        } else if (zoomChanged) {
          this.setState({ fps, zoom });
        } else if (heroChanged) {
          this.setState({ fps, heroPosition: hp });
        } else if (fpsChanged) {
          this.setState({ fps });
        }
        // Desktop hero dock: the card belongs to the product in focus. When a
        // swipe, arrow or dot moves the focus, the open card follows — else
        // it kept showing "BLACK / PINK" next to the orange helmet.
        if (heroChanged) {
          this.syncHeroCardToFocus();
          // Quest-style slide feedback; direction from the index delta.
          // NUR beim echten Durchsteppen (count stabil): ein Ebenenwechsel
          // aendert count und feuerte den Whoosh faelschlich mitten in der
          // Drill-Transition (owner 2026-08-25, 'Audio-Geraeusch').
          const prev = this.state.heroPosition?.index ?? -1;
          const prevCount = this.state.heroPosition?.count ?? -1;
          if (prev >= 0 && hp && hp.count === prevCount && hp.index !== prev) {
            soundService.whoosh(hp.index >= prev ? 1 : -1);
          }
        }

        this.fpsFrameCount = 0;
        this.fpsLastSample = now;
      }
      this.fpsRaf = requestAnimationFrame(tick);
    };
    this.fpsRaf = requestAnimationFrame(tick);
  };

  private stopFPSCounter = () => {
    if (this.fpsRaf !== null) {
      cancelAnimationFrame(this.fpsRaf);
      this.fpsRaf = null;
    }
  };

  private handleDevSettingsChange = (newSettings: DeveloperSettings) => {
    this.setState({ devSettings: newSettings });
    // Apply settings to controller/layout
    this.controller.updateGridConfig(newSettings.gridConfig);
    this.controller.setAnimationDuration(newSettings.animationDuration);
    this.controller.setPriceBucketConfig(newSettings.priceBucketMode, newSettings.priceBucketCount);
    this.controller.setCellSizeOverride(newSettings.cellSizeOverride);
    this.controller.setMinCellSize(newSettings.minCellSize);
    const renderer = this.controller.getRenderer();
    if (renderer) {
      renderer.rectMode = newSettings.rectMode;
      renderer.showBoundsDebug = newSettings.showBoundsDebug;
    }
    this.controller.setIgnoreBounds(newSettings.ignoreBounds);
    const orientation = this.computePivotOrientation();
    this.controller.setPivotOrientation(orientation);
  };

  /**
   * Zurück zur vorigen Übersicht (owner 2026-09-22, media 125867): Pfeil links
   * auf dem ersten Hero-Produkt und Esc. Kam man per Klick aus der Übersicht
   * derselben Ebene in die Hero-Reihe, geht es dorthin zurück; sonst eine
   * Ebene hoch wie beim Brotkrumen.
   */
  private heroBack = () => {
    if (this.controller.isHeroPresentation()) {
      this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
      this.controller.exitHeroPresentation();
      this.syncPivotUI();
      return;
    }
    const crumbs = this.state.pivotBreadcrumbs.length;
    if (crumbs > 1) this.handleBreadcrumbClick(crumbs - 2);
  };

  private handleBreadcrumbClick = (index: number) => {
    const { pivotBreadcrumbs } = this.state;
    if (index < 0 || index >= pivotBreadcrumbs.length) return;

    // The root crumb is a persistent Home action when you are already at the
    // root. From a deeper level it goes back like every other crumb and keeps
    // the root's grouping and view (RAINWEAR > Groesse > S > zurueck landete
    // sonst ungruppiert, owner 2026-10-22).
    if (index === 0 && pivotBreadcrumbs.length <= 1) {
      this.resetToInitialView();
      return;
    }

    if (index === pivotBreadcrumbs.length - 1) return; // current non-root level

    // Close dialog immediately on pivot navigation
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });

    const levelsToRemove = pivotBreadcrumbs.length - 1 - index;
    for (let i = 0; i < levelsToRemove; i++) {
      this.controller.drillUpPivot();
    }
    this.syncPivotUI();
  };

  /**
   * Explorer-Dropdown (owner 2026-08-25): im Breadcrumb direkt auf die
   * Geschwister-Alternative der Ebene wechseln, ohne zurueckzugehen.
   */
  /**
   * Markenwechsel aus dem Breadcrumb-Dropdown (owner 2026-08-25): Sport +
   * Kategorie BLEIBEN in der URL — hat die Ziel-Marke die Kategorie nicht,
   * verwirft das Kategorie-Gate sie automatisch (count==0 -> category=null)
   * und zeigt die passende Auswahl.
   */
  private handleBrandSwitch = (brandName: string) => {
    if (brandName === this.props.brand) return;
    const next = buildBrandUrl(window.location.href, brandName, { clearDependents: false });
    window.history.pushState({ brand: brandName }, '', next);
    window.dispatchEvent(new Event('cataloglocationchange'));
  };

  private handleBreadcrumbSwitch = (index: number, siblingLabel: string) => {
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
    this.controller.switchPivotBreadcrumb(index, siblingLabel);
    this.syncPivotUI();
  };

  /**
   * Pointer-Steuerung der Crumb-Menues: CSS-:hover greift nur, wenn der
   * Browser sich als hover-faehig meldet — der Quest-Browser (Hand-Ray)
   * meldet das je nach Version nicht (owner 2026-08-25). Deshalb oeffnen
   * pointerenter-Events jedes NICHT-Touch-Pointers (mouse/pen/Ray) das
   * Menue zusaetzlich per Klasse; Touch-Taps navigieren weiter direkt.
   */
  /**
   * Breadcrumb-Leiste bei wenig Breite (owner 2026-10-23, media 132113): sie
   * ist begrenzt und scrollt waagrecht; die aktuelle Ebene steht rechts
   * sichtbar, aeltere verschwinden links. Ziehen mit der Maus oder das
   * Mausrad holt sie zurueck; ein Ziehen loest keinen Klick aus.
   */
  private crumbsRef = React.createRef<HTMLDivElement>();
  private crumbDrag: { x: number; left: number; moved: boolean } | null = null;
  private crumbDragged = false;

  private updateCrumbFade = () => {
    const el = this.crumbsRef.current;
    if (el) el.classList.toggle('pf-crumbs-scrolled', el.scrollLeft > 2);
  };

  private scrollCrumbsToEnd = () => {
    const el = this.crumbsRef.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    this.updateCrumbFade();
  };

  private crumbBarProps() {
    return {
      ref: this.crumbsRef,
      onScroll: this.updateCrumbFade,
      onWheel: (e: React.WheelEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        if (el.scrollWidth <= el.clientWidth) return;
        el.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      },
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        this.crumbDrag = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
        this.crumbDragged = false;
      },
      onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
        const drag = this.crumbDrag;
        if (!drag) return;
        const dx = e.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) < 5) return;
        drag.moved = true;
        e.currentTarget.scrollLeft = drag.left - dx;
      },
      onPointerUp: () => {
        this.crumbDragged = !!this.crumbDrag?.moved;
        this.crumbDrag = null;
      },
      onPointerLeave: () => { this.crumbDrag = null; },
      // Nach einem Ziehen den Klick auf den Breadcrumb verschlucken
      onClickCapture: (e: React.MouseEvent<HTMLDivElement>) => {
        if (this.crumbDragged) { e.stopPropagation(); e.preventDefault(); this.crumbDragged = false; }
      },
    };
  }

  private crumbWrapProps() {
    return {
      onPointerEnter: (e: React.PointerEvent<HTMLSpanElement>) => {
        // Menue fest am Crumb: die scrollende Leiste wuerde es sonst abschneiden
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--crumb-x', `${Math.round(rect.left - 6)}px`);
        e.currentTarget.style.setProperty('--crumb-y', `${Math.round(rect.bottom)}px`);
        if (e.pointerType !== 'touch') e.currentTarget.classList.add('pf-crumb-open');
      },
      onPointerLeave: (e: React.PointerEvent<HTMLSpanElement>) => {
        e.currentTarget.classList.remove('pf-crumb-open');
      },
    };
  }

  /** Hover-Menue eines Breadcrumbs (Desktop; Touch hat kein Hover). */
  private renderCrumbMenu(items: Array<{ label: string; active: boolean; onSelect: () => void }>): React.ReactNode {
    if (items.length < 2) return null;
    return (
      <div className="pf-crumb-menu" role="menu">
        {items.map(item => (
          <button
            type="button"
            role="menuitem"
            key={item.label}
            className={`pf-crumb-menu-item ${item.active ? 'active' : ''}`}
            onClick={item.onSelect}
          >
            {uiGroupLabel(item.label, this.props.locale)}
          </button>
        ))}
      </div>
    );
  }

  /**
   * Header trail: the entry category IS the pivot root, so the former
   * "Alle" crumb is gone (it sat mid-trail and read like a level of its
   * own). Drilled in → the category crumb returns to the category's
   * overview; at the root → it opens the category selection.
   */
  /**
   * Closing the card: on the phone the tap had zoomed the product into the
   * band above the sheet — zoom back out to the fitted overview, else the
   * stage stayed stuck at the top with a white gap below (120528).
   */
  private handleProductDialogClose = () => {
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
    if (this.isMobileLayout()) {
      const vt = this.controller.getViewportTransform();
      // Scale 1 = the grid's own CSS-pixel layout; the clamp centres a
      // short grid and top-aligns a long one.
      vt?.setPosition(0, 0, 1);
    }
  };

  /**
   * Breadcrumb semantics (issue #1311): a crumb goes to ITS page — the one
   * you saw after choosing it. O'Neal -> sport selection, MOTO -> category
   * selection, MX HELMETS -> this category's pivot root. Clicking the
   * category crumb never opens the selection list (that is MOTO's page).
   */
  private handleCategoryCrumbClick = () => {
    if (this.state.pivotBreadcrumbs.length > 1) {
      this.handleBreadcrumbClick(0);
      return;
    }
    // Bereits am Kategorie-Root: Klick faehrt nur die Kamera in die
    // Startposition zurueck (owner 2026-08-25, media 120645) — offene
    // Karte schliessen, Hero-Praesentation verlassen, Viewport reset.
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
    this.controller.exitHeroPresentation();
    this.controller.resetViewport();
    this.controller.handleResize();
  };

  /** Zustand fuer das Klickprotokoll: was der Tester gerade sieht. */
  private traceSnapshot = (): Record<string, unknown> => {
    const c = this.controller;
    const buckets = c.getCurrentBuckets();
    const product = this.state.selectedProduct;
    return {
      crumbs: c.getPivotBreadcrumbs(),
      category: this.props.categoryLabel || undefined,
      dimension: c.getPivotDimension(),
      view: c.isOutfitActive() ? 'outfit' : c.isHeroRootOverview() ? 'grouped' : c.isPivotHeroMode() ? 'hero' : 'pivot',
      viewOverride: c.getViewOverride(),
      groups: buckets.slice(0, 15).map(b => `${b.label}:${b.objectIds.length}`),
      groupCount: buckets.length,
      products: c.getDisplayOrder().length,
      product: product ? `${product.id} ${product.name}` : undefined,
      dialog: product ? (this.state.shouldShowV4Dialog ? 'expanded' : 'card') : undefined,
      search: this.state.searchFilterTerm || undefined,
      smartSearch: this.state.aiFilterProductIds.length || undefined,
      sizeFilter: c.getSizeFilter().size || undefined,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      url: window.location.pathname + window.location.search,
    };
  };

  private resetToInitialView = () => {
    const initialState = createInitialState();
    this.controller.clearAiFilterProductIds();
    this.controller.resetPivot();
    this.setState({
      sortMode: initialState.sortMode,
      pivotBreadcrumbs: initialState.pivotBreadcrumbs,
      selectedProduct: null,
      selectedVariant: null,
      dialogPosition: null,
      shouldShowV4Dialog: false,
      aiFilterProductIds: [],
      aiLastResultCount: null,
      outfitImage: null,
      aiPrompt: '',
      searchFilterTerm: null,
      footerSearchTerm: '',
      mobilePivotOpen: false,
      cartPanelOpen: false,
    }, () => this.syncPivotUI());
  };

  private handleDimensionClick = (dimension: GroupDimension) => {
    if (dimension === this.state.pivotDimension) return;

    // Close dialog immediately on dimension change
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });

    this.controller.setPivotDimension(dimension);
    this.syncPivotUI();
  };

  private handleGroupSelect = (groupKey: string) => {
    // Close dialog immediately on group drill down
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });

    this.controller.drillDownGroup(groupKey);
    this.syncPivotUI();
    // History entry comes from controller.drillDownGroup - pushing here too
    // meant TWO entries per drill and back only undid half a step.
  };

  /**
   * Global product search — independent of current pivot/filter state.
   * Space-separated terms are OR-combined; a product matches if ANY term
   * matches name / SKU / product_code.
   * `limit = 0` returns all matches (used by the filter action).
   */
  private searchAllProducts(term: string, limit = 8): Product[] {
    const tokens = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    const all = this.controller.getCatalogAllProducts();
    // Owner 2026-09-13 (media 125018): „3srs solid" lieferte 1SRS-Helme und
    // 3SRS-Stiefel, weil die Tokens ODER-verknüpft waren. Jetzt: ALLE Tokens
    // müssen treffen (Name, SKU, Artikelcode, Design, Farbe, Kategorie);
    // erst wenn das nichts ergibt, fällt die Suche auf Teiltreffer zurück,
    // sortiert nach Anzahl getroffener Tokens.
    const haystack = (product: Product): string => {
      const raw = (product.raw as any) || {};
      return [
        product.name, product.sku, raw.product_code, raw.design_group, raw.color_name,
        raw.category, raw.product_line, product.displayName,
      ].filter(Boolean).join(' ').toLowerCase();
    };
    const scored: Array<{ product: Product; hits: number }> = [];
    for (const product of all) {
      const text = haystack(product);
      const hits = tokens.reduce((n, t) => n + (text.includes(t) ? 1 : 0), 0);
      if (hits > 0) scored.push({ product, hits });
    }
    const full = scored.filter(x => x.hits === tokens.length).map(x => x.product);
    const ranked = full.length > 0
      ? full
      : scored.sort((a, b) => b.hits - a.hits).map(x => x.product);
    return limit > 0 ? ranked.slice(0, limit) : ranked;
  }

  private filterFooterSearchResults(term: string): Product[] {
    // Matrix-Pane (owner 2026-08-26): bis zu 60 Kacheln statt 8 Zeilen.
    return this.searchAllProducts(term, 60);
  }

  private handleFooterSearchChange = (value: string) => {
    this.setState({ footerSearchTerm: value });
  };

  private handleFooterSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      // Shift+Enter (or Ctrl/Cmd+Enter) → apply as filter chip
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        event.preventDefault();
        this.applySearchFilter(this.state.footerSearchTerm);
        return;
      }
      // Enter = alle Treffer im Finder (owner 2026-10-22). Nur bei genau
      // einem Treffer oeffnet Enter das Produkt direkt.
      const matches = this.filterFooterSearchResults(this.state.footerSearchTerm);
      if (matches.length === 1) {
        this.handleFooterSearchSelect(matches[0].id);
      } else if (matches.length > 1) {
        event.preventDefault();
        this.applySearchFilter(this.state.footerSearchTerm);
      }
    }
    if (event.key === 'Escape') {
      this.setState({ footerSearchTerm: '' });
    }
  };

  private applySearchFilter = (term: string) => {
    const trimmed = term.trim();
    if (!trimmed) return;
    const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.some(t => t.length < 2)) {
      console.warn('[searchFilter] ignored — token < 2 chars:', tokens);
      return;
    }
    const matches = this.searchAllProducts(trimmed, 0);
    const total = this.controller.getCatalogAllProducts().length;
    console.log('[searchFilter] term=', trimmed, 'matches=', matches.length, '/', total);
    if (matches.length === 0 || matches.length === total) {
      console.warn('[searchFilter] no-op — matches everything or nothing');
      return;
    }
    // GLOBAL: the working set becomes the matches across the whole catalog
    // — the category gate no longer caps the search (owner 2026-08-24).
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
    this.controller.setGlobalSearchProducts(matches);
    this.setState({
      searchFilterTerm: trimmed,
      footerSearchTerm: '',
    }, () => this.syncPivotUI());
  };

  private clearSearchFilter = () => {
    this.controller.setGlobalSearchProducts(null);
    this.setState({ searchFilterTerm: null }, () => this.syncPivotUI());
  };

  private handleFooterSearchSelect = (productId: string) => {
    const inCategory =
      this.controller.getAllProducts().find((p) => p.id === productId) ||
      this.state.filteredProducts.find((p) => p.id === productId) ||
      this.controller.getDisplayOrder().find((p) => p.id === productId);
    if (inCategory) {
      this.openProductDetails(inCategory);
      this.setState({ footerSearchTerm: '' });
      return;
    }
    // Outside the current category: switch to global search mode with the
    // current term, then select the product in the new view.
    const global = this.controller.getCatalogAllProducts().find((p) => p.id === productId);
    if (!global) return;
    const term = this.state.footerSearchTerm.trim() || global.name;
    const matches = this.searchAllProducts(term, 0);
    this.controller.setGlobalSearchProducts(matches.length ? matches : [global]);
    this.setState({ searchFilterTerm: term, footerSearchTerm: '' }, () => {
      this.syncPivotUI();
      setTimeout(() => {
        const target = this.controller.getDisplayOrder().find((p) => p.id === productId);
        if (target) this.openProductDetails(target, { pushHistory: false });
      }, 600);
    });
  };

  private handleRealtimeSelectionProjected = (productId: string, count: number) => {
    // Owner 2026-08-27 (Log 14:06, „zeig mir die fünf besten Helme"): Bei
    // mehreren Treffern zeigt der Finder die Gruppen-Übersicht — das erste
    // Produkt zu öffnen setzte ungefragt einen Fokus und überschrieb sie.
    // Nur bei genau EINEM Treffer wird das Produkt geöffnet (Zahl kommt aus
    // der Projektion, nicht aus der evtl. noch nicht aktualisierten Anzeige).
    if (count !== 1) return;
    const product = this.controller.getCatalogAllProducts().find(item => item.id === productId);
    if (!product) return;
    this.openProductDetails(product, { pushHistory: false });
  };

  private getVariantKeyFromPayload(payload: { product: Product; variant?: any; variantLabel?: string }): string {
    const variant = payload.variant;
    const key = variant?.sku || variant?.id || payload.variantLabel || 'base';
    return String(key);
  }

  private getRealtimeCartContext(): ProductFinderCartContext | null {
    if (this.realtimeCartSource !== this.state.cartItems) {
      this.realtimeCartSource = this.state.cartItems;
      this.realtimeCartContext = buildProductFinderCartContext(this.state.cartItems);
    }
    return this.realtimeCartContext;
  }

  private handleProductBuy = (payload: {
    product: Product;
    variant?: any;
    priceText?: string;
    imageUrl?: string;
    variantLabel?: string;
    quantity?: number;
    size?: string;
    availableSizes?: string[];
  }) => {
    const delta = payload.quantity ?? 1;
    if (delta === 0) return;
    const variantKey = this.getVariantKeyFromPayload(payload);
    const itemId = `${payload.product.id}-${variantKey}`;

    this.setState((prev) => {
      const existingIndex = prev.cartItems.findIndex(item => item.id === itemId);
      let cartItems = [...prev.cartItems];

      // Helmet sizes carry head circumference ("XS (53/54)") — as matrix
      // column keys that made six extra-wide, alphabetically sorted columns
      // (issue #1312). The bracket part is display detail, not a size key.
      const cleanSize = (x: string) => x.replace(/\s*\(.*\)\s*$/, '').trim();
      const chosenSize = cleanSize(payload.size
        || payload.variant?.size || payload.variant?.option2
        || payload.availableSizes?.[0] || 'One Size');

      if (existingIndex >= 0) {
        const existing = cartItems[existingIndex];
        const priceEur = resolveProductPriceEur(payload.product, payload.variant);
        const sizes = { ...(existing.sizes || {}) };
        const nextSizeQty = (sizes[chosenSize] || 0) + delta;
        if (nextSizeQty <= 0) delete sizes[chosenSize];
        else sizes[chosenSize] = nextSizeQty;
        const newQuantity = Object.values(sizes).reduce((sum, q) => sum + (q || 0), 0);
        if (newQuantity <= 0) {
          cartItems.splice(existingIndex, 1);
        } else {
          cartItems[existingIndex] = {
            ...existing,
            sizes,
            quantity: newQuantity,
            ...(priceEur !== null ? { priceEur } : {}),
          };
        }
      } else if (delta > 0) {
        // Extract available colors and sizes from product variants
        const variants = payload.product.variants || [];
        const colors = Array.from(new Set(variants.map((v: any) =>
          v.color || v.option1 || v.name).filter(Boolean))) as string[];
        const sizes = Array.from(new Set(variants.map((v: any) =>
          v.size || v.option2).filter(Boolean))) as string[];

        const currentColor = payload.variant?.color || payload.variant?.option1 ||
          payload.variantLabel || payload.variant?.name || colors[0] || '';

        const newItem: CartItem = {
          id: itemId,
          productId: payload.product.id,
          variantKey,
          name: payload.product.name,
          variantLabel: payload.variantLabel || payload.variant?.name || payload.variant?.sku,
          priceText: payload.priceText,
          priceEur: resolveProductPriceEur(payload.product, payload.variant) ?? undefined,
          imageUrl: payload.imageUrl,
          quantity: delta,
          articleNumber: payload.product.sku || (payload.product.raw as any)?.product_code || '',
          color: currentColor,
          availableColors: colors.length > 0 ? colors : [currentColor],
          availableSizes: Array.from(new Set((payload.availableSizes?.length
            ? payload.availableSizes
            : (sizes.length > 0 ? sizes : [chosenSize])).map(cleanSize))),
          // Quantity lives in the size matrix — an empty map rendered as
          // "1 Position · 0 Stk." with a dead 0 cell (issue #1303).
          sizes: { [chosenSize]: delta },
        };
        cartItems = [newItem, ...cartItems];
      }

      return { cartItems };
    });
  };

  // === New tabular cart adapters ===
  private handleCartSetQuantity = (itemId: string, size: string, qty: number) => {
    this.setState(prev => {
      const cartItems = prev.cartItems.map(item => {
        if (item.id !== itemId) return item;
        const sizes = { ...(item.sizes || {}) };
        if (qty <= 0) delete sizes[size];
        else sizes[size] = qty;
        const totalQty = Object.values(sizes).reduce((s, q) => s + (q || 0), 0);
        return { ...item, sizes, quantity: totalQty };
      });
      return { cartItems };
    });
  };

  private handleCartChangeColor = (itemId: string, newColor: string) => {
    this.setState(prev => ({
      cartItems: prev.cartItems.map(item =>
        item.id === itemId ? (() => {
          const product = this.controller.getCatalogAllProducts()
            .find(candidate => candidate.id === item.productId);
          const variant = product?.variants?.find(candidate => (
            candidate.color || candidate.option1 || candidate.name
          ) === newColor);
          const priceEur = product
            ? resolveProductPriceEur(product, variant ?? null)
            : null;
          return {
            ...item,
            color: newColor,
            ...(priceEur !== null ? { priceEur } : {}),
          };
        })() : item
      ),
    }));
  };

  private handleCartRemoveItem = (itemId: string) => {
    this.setState(prev => ({
      cartItems: prev.cartItems.filter(item => item.id !== itemId),
    }));
  };

  private handleCartSearchProducts = async (query: string): Promise<ProductSearchResult[]> => {
    return this.searchAllProducts(query, 8).map(p => ({
      productId: p.id,
      name: p.name,
      articleNumber: p.sku || (p.raw as any)?.product_code || '',
      imageUrl: p.imageUrl,
      color: (p.raw as any)?.color_name,
    }));
  };

  private handleCartAddProduct = (result: ProductSearchResult) => {
    const product = this.controller.getAllProducts().find(p => p.id === result.productId);
    if (!product) return;
    this.handleProductBuy({
      product,
      variant: getPrimaryVariant(product),
      priceText: product.priceText,
      imageUrl: product.imageUrl,
      quantity: 1,
    });
  };

  private handleCartUploadB2B = async (checkout?: CheckoutOptions) => {
    if (this.state.orderSubmitting) return;
    const items = this.state.cartItems.flatMap(item => {
      const price = item.priceText ? parseFloat(item.priceText.replace(/[^0-9.,]/g, '').replace(',', '.')) : undefined;
      const base = {
        product_id: item.productId,
        product_code: item.articleNumber || undefined,
        product_name: item.name,
        color: item.color || item.variantLabel || undefined,
        price_gross: Number.isFinite(price) ? price : undefined,
      };
      const sizeEntries = Object.entries(item.sizes || {}).filter(([, q]) => (q || 0) > 0);
      if (sizeEntries.length > 0) {
        return sizeEntries.map(([size, qty]) => ({ ...base, size, quantity: qty as number }));
      }
      return item.quantity > 0 ? [{ ...base, quantity: item.quantity }] : [];
    });
    if (items.length === 0) return;

    this.setState({ orderSubmitting: true, orderResult: null, orderError: null });
    try {
      const session = this.state.b2bSession;
      if (session) {
        // Angemeldeter Händler: Übergabe an den B2B-Shop über Veloconnect.
        await this.ensureB2BVariants();
        const { lines, unresolved, bySku } = this.resolveB2BOrderLines();
        if (unresolved.length > 0) {
          throw new Error(`Keine Artikelnummer für: ${unresolved.join(', ')}`);
        }
        // Checkout-Angaben strukturiert (Vertrag 1.1.0, Codex 1d80452):
        // Wunschtermin → DeliveryDate je Zeile, Bestellnummer → Note-Präfix im
        // BFF, frachtfrei/Vororder → Pseudo-Artikel des Shops.
        const note = (checkout?.note || '').slice(0, 2000) || undefined;
        // Testmodus ist Default (fail-safe); Referenz bleibt über Wieder-
        // holungen stabil, damit der BFF Doppel-Sends erkennt.
        const send = () => b2bCreateOrder(session, lines, {
          isTest: !B2B_LIVE_ORDERS, externalRef: getOrCreateCheckoutRef(session.customerNumber), note,
          deliveryDate: checkout?.deliveryDate ?? null,
          customerOrderNumber: checkout?.customerOrderNumber || undefined,
          freightFree: checkout?.freightFree || false,
          preorder: checkout?.preorder || false,
        });
        let result;
        try {
          result = await send();
        } catch (e: any) {
          // Referenz gehört zu einem früheren, anders befüllten Versuch (z. B. nach
          // entfernten Artikeln) → neue Referenz und genau ein automatischer Neuversuch.
          if (e?.code !== 'b2b_order_conflict') throw e;
          clearCheckoutRef();
          result = await send();
        }
        if (result.status !== 'finished') {
          throw new Error('Der B2B-Shop hat die Bestellung nicht abgeschlossen.');
        }
        clearCheckoutRef();
        const label = result.orderId ? `B2B ${result.orderId}` : `B2B ${result.transactionId ?? ''}`.trim();
        const itemById = new Map(this.state.cartItems.map(i => [i.id, i]));
        const confirmation: OrderConfirmation = {
          orderId: result.orderId,
          transactionId: result.transactionId,
          customerNumber: session.customerNumber,
          isTest: !B2B_LIVE_ORDERS,
          submittedAt: new Date().toISOString(),
          options: checkout ?? { deliveryDate: null, note: '', customerOrderNumber: '', freightFree: false, preorder: false },
          lines: lines.map(l => {
            const r = result.lines.find(x => x.sku === l.sku);
            const item = itemById.get((bySku[l.sku] || [])[0]);
            const size = Object.entries(item?.sizes || {}).find(([sz]) => this.skuForItemSize(item, sz) === l.sku)?.[0];
            return { sku: l.sku, quantity: l.quantity, unitPrice: r?.unitPrice ?? this.state.b2bPrices[l.sku]?.dealerPrice ?? null, name: item?.name, size };
          }),
          dealerTotal: lines.reduce<number | null>((acc, l) => {
            const unit = result.lines.find(x => x.sku === l.sku)?.unitPrice ?? this.state.b2bPrices[l.sku]?.dealerPrice ?? null;
            return acc === null || unit === null ? null : acc + unit * l.quantity;
          }, 0),
        };
        this.setState({
          orderSubmitting: false,
          orderResult: B2B_LIVE_ORDERS ? label : `${label} (TEST)`,
          orderConfirmation: confirmation,
          cartItems: [],
          b2bPrices: {},
          cartBundles: [],
          preorderMode: false,
        });
        return;
      }
      // Kein Gastpfad mehr (owner 2026-09-15): ohne Händler-Login gibt es keine
      // Übergabe — der alte Orders-Endpunkt hatte keinen Empfänger.
      this.setState({ orderSubmitting: false, b2bLoginOpen: true });
    } catch (e: any) {
      this.setState({ orderSubmitting: false, orderError: String(e?.message || e) });
    }
  };

  // === Händler-Login / Veloconnect (Post #4851, Section „Veloconnect-Integration") ===

  /** Varianten eines Warenkorb-Produkts: aus dem Produkt selbst oder dem Detail-Cache. */
  private variantsForCartItem = (productId: string): ProductVariant[] | undefined => {
    // Synchroner Cache zuerst: setState wirkt erst im naechsten Render, dadurch
    // fand die Preisabfrage direkt nach ensureB2BVariants() keine SKUs und brach
    // still ab — HEK und Verfuegbarkeit erschienen erst nach einer zweiten
    // Aktion (owner 2026-09-16).
    const fresh = this.b2bVariantsCache.get(productId);
    if (fresh?.length) return fresh;
    const cached = this.state.b2bVariantsById[productId];
    if (cached?.length) return cached;
    const product = this.controller.getAllProducts().find(p => p.id === productId);
    return product?.variants?.length ? product.variants : undefined;
  };

  private b2bVariantFetches = new Map<string, Promise<void>>();
  /** Varianten synchron verfuegbar, unabhaengig vom setState-Takt. */
  private b2bVariantsCache = new Map<string, ProductVariant[]>();

  /** Fehlende Varianten für alle Warenkorb-Produkte nachladen (Detail-Endpunkt). */
  private ensureB2BVariants = async (): Promise<void> => {
    const wanted = this.state.cartItems.map(i => i.productId);
    if (this.state.selectedProduct) wanted.push(String(this.state.selectedProduct.id));
    const missing = Array.from(new Set(wanted.filter(id => !this.variantsForCartItem(id))));
    await Promise.all(missing.map(id => {
      let inflight = this.b2bVariantFetches.get(id);
      if (!inflight) {
        inflight = fetchProductById(id).then(detail => {
          const variants = detail?.variants || [];
          this.b2bVariantsCache.set(id, variants);
          this.setState(prev => ({ b2bVariantsById: { ...prev.b2bVariantsById, [id]: variants } }));
        }).finally(() => { this.b2bVariantFetches.delete(id); });
        this.b2bVariantFetches.set(id, inflight);
      }
      return inflight;
    }));
  };

  /** SKU einer Warenkorb-Zeile für eine bestimmte Größe (Farbe der Zeile). */
  private skuForItemSize = (item: CartItem | undefined, size: string): string | undefined => {
    if (!item) return undefined;
    const r = resolveCartLineSkus({ articleNumber: item.articleNumber, color: item.color, sizes: { [size]: 1 } }, this.variantsForCartItem(item.productId));
    return r.lines[0]?.sku;
  };

  /** CSV „Artikel-Nr;Anzahl" für den Datenimport des B2B-Shops (Post #4969). */
  /** „Meine Bestellungen" laden (BFF-Audit; bis Codex #1896 liefert, meldet der BFF 404/405). */
  private loadB2BOrders = async () => {
    const session = this.state.b2bSession;
    if (!session || this.state.b2bOrdersLoading) return;
    this.setState({ b2bOrdersLoading: true, b2bOrdersError: null });
    try {
      const orders = await b2bListOrders(session);
      this.setState({ b2bOrders: orders, b2bOrdersLoading: false });
    } catch (e: any) {
      const notYet = e instanceof B2BError && (e.status === 404 || e.status === 405 || e.status === 501);
      this.setState({
        b2bOrdersLoading: false,
        b2bOrders: this.state.b2bOrders ?? [],
        b2bOrdersError: notYet
          ? 'Die Bestellliste ist im B2B-Backend noch nicht freigeschaltet — bis dahin bitte „Offene Aufträge" im Shop nutzen.'
          : String(e?.message || e),
      });
    }
  };

  private handleCartExportCsv = async () => {
    await this.ensureB2BVariants();
    const { lines, unresolved } = this.resolveB2BOrderLines();
    if (lines.length === 0) { this.setState({ orderError: 'Keine Artikelnummern für den Export gefunden.' }); return; }
    const csv = lines.map(l => `${l.sku};${l.quantity};`).join('\r\n') + '\r\n';
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const customer = this.state.b2bSession?.customerNumber ?? 'gast';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `bestellung_PF_${stamp}_${customer}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (unresolved.length > 0) this.setState({ orderError: `Nicht exportiert (keine Artikelnummer): ${unresolved.join(', ')}` });
  };

  /** Alle Warenkorb-Zeilen auf Varianten-SKUs auflösen (Produkt aus dem Katalog). */
  private resolveB2BOrderLines = (): { lines: Array<{ sku: string; quantity: number }>; unresolved: string[]; bySku: Record<string, string[]> } => {
    const lines: Array<{ sku: string; quantity: number }> = [];
    const unresolved: string[] = [];
    const bySku: Record<string, string[]> = {};
    for (const item of this.state.cartItems) {
      const r = resolveCartLineSkus(item, this.variantsForCartItem(item.productId));
      for (const l of r.lines) {
        const existing = lines.find(x => x.sku === l.sku);
        if (existing) existing.quantity += l.quantity; else lines.push({ sku: l.sku, quantity: l.quantity });
        (bySku[l.sku] ||= []).push(item.id);
      }
      for (const u of r.unresolved) unresolved.push(`${item.name} ${item.color || ''} ${u.size}`.trim());
    }
    return { lines, unresolved, bySku };
  };

  private b2bPriceRefreshTimer: number | null = null;

  /** Händlerpreise für den aktuellen Warenkorb nachladen (entprellt). */
  private scheduleB2BPriceRefresh = () => {
    if (!this.state.b2bSession) return;
    if (this.b2bPriceRefreshTimer) window.clearTimeout(this.b2bPriceRefreshTimer);
    this.b2bPriceRefreshTimer = window.setTimeout(() => {
      this.b2bPriceRefreshTimer = null;
      void this.refreshB2BPrices();
    }, 300);
  };

  private refreshB2BPrices = async () => {
    const session = this.state.b2bSession;
    if (!session) return;
    await this.ensureB2BVariants();
    if (!this.state.b2bSession) return;
    const skus = new Set<string>();
    for (const item of this.state.cartItems) {
      // Alle Varianten der gewählten Farbe — damit die Preise schon da sind,
      // wenn der Händler weitere Größen einträgt.
      for (const v of this.variantsForCartItem(item.productId) || []) {
        const vColor = (v.color || v.option1 || '').trim().toLowerCase();
        if (v.sku && (!item.color || !vColor || vColor === item.color.trim().toLowerCase())) skus.add(v.sku);
      }
    }
    // Geöffnete Produktkarte: alle Varianten, damit HEK + Verfügbarkeit je
    // Größe direkt auf der Karte stehen (owner 2026-09-11).
    if (this.state.selectedProduct) {
      for (const v of this.variantsForCartItem(String(this.state.selectedProduct.id)) || []) if (v.sku) skus.add(v.sku);
    }
    const missing = Array.from(skus).filter(sku => !(sku in this.state.b2bPrices));
    if (missing.length === 0) return;
    this.setState({ b2bPricesPending: true });
    try {
      const prices = await b2bFetchPrices(session, missing);
      this.setState(prev => ({ b2bPrices: { ...prev.b2bPrices, ...prices }, b2bPricesPending: false }));
    } catch (e: any) {
      const status = typeof e?.status === 'number' ? e.status : 0;
      // Sitzung abgelaufen → abmelden, alles andere still (Preise bleiben UVP).
      if (status === 401) this.setState({ b2bSession: null, b2bPrices: {}, b2bPricesPending: false });
      else this.setState({ b2bPricesPending: false });
    }
  };

  private toggleHideDealerPrices = () => {
    const next = !this.state.hideDealerPrices;
    try { localStorage.setItem('pf.hideDealerPrices', next ? '1' : '0'); } catch { /* privat: nur diese Sitzung */ }
    this.setState({ hideDealerPrices: next, b2bMenuOpen: false });
  };

  private handleB2BLogin = async (customerNumber: string, password: string) => {
    if (this.state.b2bLoginPending) return;
    this.setState({ b2bLoginPending: true, b2bLoginError: null });
    try {
      const session = await b2bLogin(customerNumber, password);
      this.setState({ b2bSession: session, b2bLoginPending: false, b2bPrices: {}, b2bLoginOpen: false }, () => { void this.refreshB2BPrices(); });
    } catch (e: any) {
      this.setState({ b2bLoginPending: false, b2bLoginError: String(e?.message || e) });
    }
  };

  private handleB2BLogout = async () => {
    const session = this.state.b2bSession;
    this.setState({ b2bSession: null, b2bPrices: {}, b2bLoginError: null, b2bOrders: null, b2bOrdersOpen: false, b2bOrdersError: null,
      b2bShopView: null, shopFlags: null, preorderMode: false });
    if (this.state.idFilterLabel) this.clearAiFilter();
    await b2bLogout(session);
  };

  /** Beim Start: gespeicherte Händler-Sitzung gegen den BFF prüfen. */
  private validateB2BSessionOnBoot = async () => {
    const session = this.state.b2bSession;
    if (!session) return;
    const fresh = await b2bValidateSession(session);
    if (!fresh) this.setState({ b2bSession: null, b2bPrices: {} });
    else if (fresh !== session) this.setState({ b2bSession: fresh });
  };

  private buildCartB2BState = (): CartB2BState => {
    const { lines, bySku } = this.state.b2bSession ? this.resolveB2BOrderLines() : { lines: [], bySku: {} as Record<string, string[]> };
    const unitPrices: CartB2BState['unitPrices'] = {};
    let dealerTotal: number | null = 0;
    for (const line of lines) {
      const price = this.state.b2bPrices[line.sku];
      for (const itemId of bySku[line.sku] || []) {
        if (!unitPrices[itemId]) {
          unitPrices[itemId] = {
            unit: price?.dealerPrice ?? null,
            currency: price?.currency || 'EUR',
            unknown: Boolean(price?.unknown),
          };
        }
      }
      if (dealerTotal !== null) {
        if (price?.dealerPrice === null || price?.dealerPrice === undefined) dealerTotal = null;
        else dealerTotal += price.dealerPrice * line.quantity;
      }
    }
    const availabilityBySize: NonNullable<CartB2BState['availabilityBySize']> = {};
    // Bestellte Größen, die der Shop nicht kennt (ItemUnknown, 2026-09-13 Auftrag 3:
    // 0625-051/052/053) — sie blockieren die Übergabe statt erst beim Shop zu scheitern.
    const notOrderable: NonNullable<CartB2BState['notOrderable']> = [];
    if (this.state.b2bSession) {
      for (const item of this.state.cartItems) {
        const row: Record<string, { code: string | null; qty: number | null; unknown: boolean }> = {};
        for (const size of item.availableSizes || []) {
          const sku = this.skuForItemSize(item, size);
          const p = sku ? this.state.b2bPrices[sku] : undefined;
          if (p) row[size] = { code: p.availabilityCode, qty: p.availableQuantity, unknown: p.unknown };
        }
        availabilityBySize[item.id] = row;
        const ordered = Object.entries(item.sizes || {}).filter(([, q]) => (q || 0) > 0).map(([sz]) => sz);
        const sizesToCheck = ordered.length > 0 ? ordered : (item.quantity > 0 ? [null] : []);
        for (const size of sizesToCheck) {
          const sku = size ? this.skuForItemSize(item, size) : (item.articleNumber || null);
          const p = sku ? this.state.b2bPrices[sku] : undefined;
          if (p?.unknown) notOrderable.push({ itemId: item.id, name: `${item.name}${item.color ? ` ${item.color}` : ''}`, size, sku: sku ?? null });
        }
      }
    }
    return {
      availabilityBySize,
      notOrderable,
      onCheckout: (opts) => { void this.handleCartUploadB2B(opts); },
      onExportCsv: () => { void this.handleCartExportCsv(); },
      confirmation: this.state.orderConfirmation,
      onDismissConfirmation: () => this.setState({ orderConfirmation: null, orderResult: null, orderError: null }),
      customerNumber: this.state.b2bSession?.customerNumber ?? null,
      loginPending: this.state.b2bLoginPending,
      loginError: this.state.b2bLoginError,
      unitPrices,
      pricesPending: this.state.b2bPricesPending,
      dealerTotal: lines.length ? dealerTotal : null,
      hideDealerPrices: this.state.hideDealerPrices,
      hiddenHint: this.ui.dealerPricesHiddenHint,
      testMode: !B2B_LIVE_ORDERS,
      onLogin: (c, pw) => { void this.handleB2BLogin(c, pw); },
      onLogout: () => { void this.handleB2BLogout(); },
      onOpenLogin: () => this.setState({ b2bLoginOpen: true }),
      preorderMode: this.state.preorderMode,
      bundleNote: this.state.cartBundles.length
        ? this.shopUi.bundleNote(this.state.cartBundles.map(b => `${b.number} ${b.name}`).join('; '))
        : null,
    };
  };

  private toCartViewItems = (): CartViewItem[] => {
    const cleanSize = (x: string) => x.replace(/\s*\(.*\)\s*$/, '').trim();
    const cleanSizes = (m: Record<string, number> | undefined) => {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(m || {})) {
        const key = cleanSize(k);
        out[key] = (out[key] || 0) + (v || 0);
      }
      return out;
    };
    return this.state.cartItems.map(item => ({
      id: item.id,
      productId: item.productId,
      productName: item.name,
      productImageUrl: item.imageUrl,
      articleNumber: item.articleNumber || '',
      color: item.color || item.variantLabel || '',
      availableColors: item.availableColors || [item.color || ''],
      availableSizes: Array.from(new Set((item.availableSizes || ['One Size']).map(cleanSize))),
      sizes: Object.keys(item.sizes || {}).length
        ? cleanSizes(item.sizes)
        : (item.quantity > 0 ? { [cleanSize(item.availableSizes?.[0] || 'One Size')]: item.quantity } : {}),
    }));
  };

  private handleCartItemQuantityChange = (itemId: string, delta: number) => {
    if (!delta) return;
    this.setState(prev => {
      const index = prev.cartItems.findIndex(item => item.id === itemId);
      if (index === -1) return null;
      const cartItems = [...prev.cartItems];
      const target = cartItems[index];
      const newQuantity = target.quantity + delta;
      if (newQuantity <= 0) {
        cartItems.splice(index, 1);
      } else {
        cartItems[index] = { ...target, quantity: newQuantity };
      }
      return { cartItems };
    });
  };

  private showRelativeProduct = (delta: number) => {
    const { filteredProducts, selectedIndex, modalSequence } = this.state;
    if (selectedIndex < 0 || modalSequence.length === 0) return;
    const nextIndex = selectedIndex + delta;
    if (nextIndex < 0 || nextIndex >= modalSequence.length) return;
    const nextId = modalSequence[nextIndex];
    const nextProduct = filteredProducts.find(p => p.id === nextId) || this.controller.getDisplayOrder().find(p => p.id === nextId);
    if (!nextProduct) return;
    this.setState({ selectedProduct: nextProduct, selectedIndex: nextIndex, modalDirection: Math.sign(delta) });
    // Bring the product into view as well — a card that changes while the
    // stage stays put is exactly what made the old arrows feel broken.
    if (!this.state.isPivotHeroMode || this.controller.isHeroRootOverview()) this.controller.centerOnProduct(nextProduct);
    soundService.whoosh(delta >= 0 ? 1 : -1);
  };

  /**
   * Desktop hero dock: keep the open card on the product in focus. Called
   * after every focus move (arrow, dot, swipe via the FPS tick). Silently
   * does nothing when no card is open or the focus did not change.
   */
  private syncHeroCardToFocus = () => {
    if (!this.state.isPivotHeroMode || !this.state.selectedProduct) return;
    if (this.controller.isHeroRootOverview()) return;
    const hp = this.controller.getHeroPosition();
    if (!hp) return;
    const focused = this.controller.getHeroProductAt(hp.index);
    if (focused && focused.id !== this.state.selectedProduct.id) {
      this.setState({ selectedProduct: focused, selectedVariant: null, heroPosition: hp });
    }
  };

  private openProductDetails(product: Product, options: { pushHistory?: boolean; keepExpanded?: boolean } = {}) {
    const tapStage = resolveProductTapStage(this.state.selectedProduct?.id, product.id);
    const primaryVariant = getPrimaryVariant(product);
    // Establish selection ownership before the camera movement can trigger the
    // periodic LOD scan. Otherwise that scan may start a duplicate 1300px load.
    const renderer = this.controller.getRenderer();
    if (renderer) {
      renderer.selectedProduct = product;
      const heroStorageId = primaryVariant
        ? getImagesForVariant(product, primaryVariant)[0]?.storageId
        : undefined;
      if (heroStorageId) renderer.beginSelectedHeroImageLoad(1300);
    }
    this.controller.centerOnProduct(product);

    // Sibling sequence for the card's prev/next: the column the product
    // sits in, in display order. Was never set on the mouse path, which
    // left the old arrows dead (selectedIndex -1).
    const groupKey = this.controller.getGroupKeyForProduct(product);
    // Category-root overview: the siblings are ALL products of the
    // category, not just the colour group — else the arrows counted 01/02
    // inside a 22-product overview.
    const sequence = (this.controller.isHeroRootOverview() || this.controller.isPivotHeroMode()
      ? this.controller.getDisplayOrder()
      : this.controller.getDisplayOrderForGroup(groupKey)).map(p => p.id);
    const seqIndex = sequence.indexOf(product.id);

    if (!this.state.selectedProduct) soundService.pop();

    this.setState({
      selectedProduct: product,
      selectedVariant: primaryVariant,
      // Farbwechsel im grossen Dialog: Kamera faehrt zum Produkt, der Dialog
      // bleibt gross statt zu- und klein wieder aufzugehen (owner 2026-10-21,
      // media 131810).
      shouldShowV4Dialog: options.keepExpanded ? this.state.shouldShowV4Dialog : tapStage === 'detail',
      modalSequence: sequence,
      selectedIndex: seqIndex,
      modalDirection: 0,
    });

    const storageId = this.getProductStorageId(product);
    if (storageId) {
      fetchAnnotations(storageId).then((annotations) => {
        const renderer = this.controller.getRenderer();
        if (renderer) {
          renderer.heroImageAnnotations = annotations;
        }
      });
    } else {
      const renderer = this.controller.getRenderer();
      if (renderer) {
        renderer.heroImageAnnotations = null;
      }
    }

    if (options.pushHistory !== false && tapStage === 'preview') {
      this.pushHistoryState({ type: 'productSelect', productId: product.id });
    }
  }

  /**
   * Tastatur-Markierung (gruener Rahmen) gilt nur, solange per Tastatur
   * navigiert wird: Maus und Ebenenwechsel heben sie auf (owner 2026-10-21,
   * media 131763 — der Rahmen blieb nach einem Pfeiltasten-Druck stehen).
   */
  private clearKeyboardFocus = () => {
    if (this.state.focusedIndex !== -1) this.setState({ focusedIndex: -1 });
  };

  private handleCanvasClick = (e: MouseEvent) => {
    this.clearKeyboardFocus();
    const canvas = this.canvasRef.current;
    if (!canvas) return;

    // Suppress click after a drag/pan gesture
    const vt = this.controller.getViewportTransform();
    if (vt?.consumeDrag()) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    // Check for overlay clicks first (if overlay is visible and in canvas mode)
    if (this.state.overlayMode === 'canvas' && this.state.selectedProduct && this.state.devSettings.heroDisplayMode === 'overlay') {
      const renderer = this.controller.getRenderer();
      const overlayClick = renderer?.checkOverlayClick(x, y);

      if (overlayClick === 'close') {
        // Close the overlay
        this.setState({ selectedProduct: null, selectedVariant: null, shouldShowV4Dialog: false });
        return;
      } else if (overlayClick === 'view') {
        // Open product on O'Neal website
        const product = this.state.selectedProduct;

        // Use product_url from meta if available (direct link from API)
        const productUrl = product.meta?.product_url;

        if (productUrl && typeof productUrl === 'string') {
          window.open(productUrl, '_blank');
          // Opening product on website
        } else {
          // Fallback: construct URL from SKU or ID
          const identifier = product.sku || product.id;
          const url = `https://www.oneal.eu/de-de/product/${encodeURIComponent(identifier)}`;
          window.open(url, '_blank');
          // Opening product on website (fallback)
        }
        return;
      } else if (overlayClick === 'cart') {
        // Handle add to cart button
        // Add to Cart clicked
        // TODO: Implement add to cart
        return;
      } else if (overlayClick === 'background') {
        // Clicked on overlay background - consume the click (do nothing)
        return;
      }
      // If overlayClick is null, continue with normal click handling
    }

    // Check for group header click (in pivot mode)
    const groupHeaderClicked = this.controller.handleGroupHeaderClick(x, y);
    if (groupHeaderClicked) {
      this.syncPivotUI();
      return;
    }

    // Grouped-View: Klick auf einen Poster-Header drillt in die Gruppe
    if (this.controller.handlePosterHeaderClick(x, y)) {
      this.syncPivotUI();
      return;
    }

    // Otherwise check for product click
    const product = this.controller.hitTest(x, y);
    if (product && this.controller.isOutfitActive()) {
      // Outfit: Alternative anklicken = anziehen; getragenes Teil = Karte
      // Getauschtes Teil: neues Bild, der Stapel ist bis dahin Platzhalter
      if (this.controller.wearOutfitAlternative(product)) this.startOutfitImage([]);
      else this.openProductDetails(product);
      return;
    }
    if (product) {
      // Grouped-View: Produkt-Klick = Filter auf seine Gruppe (Pivot-Action,
      // media 120646) — erst wenn die Ebene nicht weiter splittet, oeffnet
      // der Klick das Produkt selbst.
      if (this.controller.isHeroRootOverview() && this.controller.drillIntoProductGroup(product)) {
        this.syncPivotUI();
        return;
      }
      this.openProductDetails(product);
    } else {
      this.navigateBack();
    }
  };

  /**
   * Zurueck, gemeinsam fuer Klick ins Leere und Backspace (owner 2026-10-20,
   * media 131624): erst eine offene Karte schliessen, sonst eine Ebene hoch
   * wie der Brotkrumen bzw. aus der Hero-Reihe zur Uebersicht, auf der
   * obersten Ebene zur Kategorie-Auswahl.
   */
  private navigateBack = () => {
    if (this.state.selectedProduct) {
      this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
      return;
    }
    if (this.controller.isHeroPresentation() || this.state.pivotBreadcrumbs.length > 1) {
      this.heroBack();
      return;
    }
    this.props.onRequestCategorySelection();
  };

  /**
   * Alle Farben des Designs (gleiche Marke und Designgruppe) aus dem
   * Katalog, mit Hauptbild je Farbe. Die Produkt-API liefert keine
   * Geschwister; der Farbwechsel im Dialog zeigte deshalb nur die eigene
   * Farbe (owner 2026-10-21, media 131797).
   */
  private colorOptionsFor(product: Product): Array<{ id: string | number; colorName: string; storageId?: number }> {
    const designOf = (p: Product) => String(getProductValue(p, 'design_group') ?? (p as any).raw?.design_group ?? '').trim();
    const design = designOf(product);
    if (!design) return [];
    const brand = product.brand ?? '';
    const colorOf = (p: Product) => String((p as any).raw?.color_name ?? getProductValue(p, 'color_name') ?? '').trim();
    return this.controller.getCatalogAllProducts()
      .filter(p => (p.brand ?? '') === brand && designOf(p) === design)
      .sort((a, b) => colorOf(a).localeCompare(colorOf(b)))
      .map(p => ({ id: p.id, colorName: colorOf(p) || p.name, storageId: p.primaryImage?.storage_id }));
  }

  private loadRestockRequests = () => {
    const session = this.state.b2bSession;
    if (!session) { if (this.state.restockRequests.length) this.setState({ restockRequests: [] }); return; }
    restockList(session).then(list => this.setState({ restockRequests: list })).catch(() => {});
  };

  /** Benachrichtigung an/aus; ohne Haendler-Login erst anmelden. */
  private toggleRestock = async (productId: number) => {
    const session = this.state.b2bSession;
    if (!session) { this.setState({ b2bLoginOpen: true }); return; }
    const open = this.state.restockRequests.find(r => r.product_id === productId && r.status === 'open' && !r.size);
    try {
      if (open) await restockDelete(session, open.id);
      else await restockCreate(session, productId);
    } catch { /* Fehler: Liste neu laden zeigt den echten Stand */ }
    this.loadRestockRequests();
  };

  private handleCanvasMouseMove = (e: MouseEvent) => {
    this.clearKeyboardFocus();
    const canvas = this.canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const product = this.controller.hitTest(x, y);
    
    if (product !== this.state.hoveredProduct) {
      this.setState({
        hoveredProduct: product,
        mousePos: product ? { x: e.clientX, y: e.clientY } : null
      });
      canvas.style.cursor = product ? 'pointer' : 'default';
    } else if (product) {
      // Only update mousePos if it has actually changed to prevent infinite re-renders
      const currentPos = this.state.mousePos;
      if (!currentPos || currentPos.x !== e.clientX || currentPos.y !== e.clientY) {
        this.setState({ mousePos: { x: e.clientX, y: e.clientY } });
      }
    }
  };

  private handleCanvasMouseLeave = () => {
    const canvas = this.canvasRef.current;
    if (canvas) canvas.style.cursor = 'default';
    this.setState({ hoveredProduct: null, mousePos: null });
  };

  private handleCanvasTouchEnd = (e: TouchEvent) => {
    e.preventDefault();

    const canvas = this.canvasRef.current;
    if (!canvas) return;

    // Suppress tap after a touch pan/drag gesture
    const vt = this.controller.getViewportTransform();
    if (vt?.consumeDrag()) return;

    const touch = e.changedTouches[0];
    if (!touch) return;

    const rect = canvas.getBoundingClientRect();
    const x = touch.clientX - rect.left;
    const y = touch.clientY - rect.top;

    // Check for overlay clicks first (if overlay is visible and in canvas mode)
    if (this.state.overlayMode === 'canvas' && this.state.selectedProduct && this.state.devSettings.heroDisplayMode === 'overlay') {
      const renderer = this.controller.getRenderer();
      const overlayClick = renderer?.checkOverlayClick(x, y);

      if (overlayClick === 'close') {
        this.setState({ selectedProduct: null, selectedVariant: null, shouldShowV4Dialog: false });
        return;
      } else if (overlayClick === 'view') {
        const product = this.state.selectedProduct;
        const productUrl = product.meta?.product_url;
        if (productUrl && typeof productUrl === 'string') {
          window.open(productUrl, '_blank');
        } else {
          const identifier = product.sku || product.id;
          const url = `https://www.oneal.eu/de-de/product/${encodeURIComponent(identifier)}`;
          window.open(url, '_blank');
        }
        return;
      } else if (overlayClick === 'cart') {
        return;
      } else if (overlayClick === 'background') {
        return;
      }
    }

    // Check for group header click (in pivot mode)
    const groupHeaderClicked = this.controller.handleGroupHeaderClick(x, y);
    if (groupHeaderClicked) {
      this.syncPivotUI();
      return;
    }

    // Grouped-View: Klick auf einen Poster-Header drillt in die Gruppe
    if (this.controller.handlePosterHeaderClick(x, y)) {
      this.syncPivotUI();
      return;
    }

    // Otherwise check for product click
    const product = this.controller.hitTest(x, y);
    if (product) {
      this.openProductDetails(product);
    } else {
      this.setState({ selectedProduct: null, selectedVariant: null, shouldShowV4Dialog: false });
    }
  };

  private handleCanvasTouchMove = (_e: TouchEvent) => {
    // No hover/tooltip on touch - only tap to select
    if (this.state.hoveredProduct) {
      this.setState({ hoveredProduct: null, mousePos: null });
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    // Esc in der Hero-Ansicht (owner 2026-09-22): erst eine offene Karte
    // schließen (das beendet auch die Hero-Präsentation), sonst zurück zur
    // vorigen Übersicht. Andere Dialoge regeln Esc selbst — dann nichts tun.
    if (e.key === 'Escape' && this.getSeriesGate()) {
      e.preventDefault();
      this.props.onRequestCategorySelection();
      return;
    }
    if (e.key === 'Escape') {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const otherOverlay = this.state.isQuickSearchOpen || this.state.cartPanelOpen
        || this.state.b2bLoginOpen || this.state.b2bMenuOpen || this.state.mobilePivotOpen;
      if (!typing && !otherOverlay) {
        if (this.state.selectedProduct) {
          e.preventDefault();
          this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
          return;
        }
        if (this.state.isPivotHeroMode && !this.controller.isHeroRootOverview()) {
          e.preventDefault();
          this.heroBack();
          return;
        }
      }
    }
    // Backspace ohne Fokus in einem Eingabefeld = zurueck, wie Klick ins Leere.
    if (e.key === 'Backspace') {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'
        || el.tagName === 'SELECT' || el.isContentEditable);
      const otherOverlay = this.state.isQuickSearchOpen || this.state.cartPanelOpen
        || this.state.b2bLoginOpen || this.state.b2bMenuOpen || this.state.mobilePivotOpen;
      if (!typing && !otherOverlay) {
        e.preventDefault();
        this.navigateBack();
      }
      return;
    }
    // Pfeil links/rechts in der Hero-Reihe wie die Pfeil-Buttons, auch bei
    // offener Karte (owner 2026-10-20, media 131615). Vorher brach der Handler
    // bei offener Karte ab und bewegte sonst nur den alten Raster-Fokus.
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && this.state.isPivotHeroMode
      && !this.controller.isHeroRootOverview()) {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const otherOverlay = this.state.isQuickSearchOpen || this.state.cartPanelOpen
        || this.state.b2bLoginOpen || this.state.b2bMenuOpen || this.state.mobilePivotOpen
        || this.state.shouldShowV4Dialog;
      if (!typing && !otherOverlay && (this.state.heroPosition?.count ?? this.controller.getDisplayOrder().length) > 1) {
        e.preventDefault();
        this.stepHeroRow(e.key === 'ArrowRight' ? 1 : -1);
        return;
      }
    }
    // Don't handle if modal is open or typing in input
    if (this.state.selectedProduct || (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') {
      return;
    }

    const { filteredProducts, focusedIndex } = this.state;
    if (filteredProducts.length === 0) return;

    let newIndex = focusedIndex;

    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        newIndex = focusedIndex < 0 ? 0 : Math.min(focusedIndex + 1, filteredProducts.length - 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        newIndex = focusedIndex < 0 ? 0 : Math.max(focusedIndex - 1, 0);
        break;
      case 'Home':
        e.preventDefault();
        newIndex = 0;
        break;
      case 'End':
        e.preventDefault();
        newIndex = filteredProducts.length - 1;
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < filteredProducts.length) {
          const product = filteredProducts[focusedIndex];
          const groupKey = this.controller.getGroupKeyForProduct(product);
          const sequence = this.controller.getDisplayOrderForGroup(groupKey).map(p => p.id);
          const seqIndex = sequence.indexOf(product.id);
          this.setState({ selectedProduct: product, selectedIndex: seqIndex, modalDirection: 0, modalSequence: sequence });
        }
        return;
      default:
        return;
    }

    if (newIndex !== focusedIndex) {
      this.setState({ focusedIndex: newIndex });
    }
  };

  private handleQuickSearchHotkey = (event: KeyboardEvent) => {
    if (event.key === 'F3') {
      event.preventDefault();
    this.setState(prev => {
      const nextOpen = !prev.isQuickSearchOpen;
      let nextPosition = prev.quickSearchPosition;
      if (nextOpen && !nextPosition && typeof window !== 'undefined') {
        nextPosition = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      }
      return {
        isQuickSearchOpen: nextOpen,
        quickSearchError: null,
        quickSearchPosition: nextPosition,
      };
    });
    }

    if (event.key === 'Escape' && this.state.isQuickSearchOpen) {
      event.preventDefault();
      this.closeQuickSearch();
    }

    if ((event.key === 'M' || event.key === 'm') && event.ctrlKey && event.shiftKey) {
      event.preventDefault();
      this.setState(prev => ({
        layoutMode: prev.layoutMode === 'poster' ? 'pivot' : 'poster',
      }));
    }

    // Cycle through footer positions with Ctrl+Shift+F
    if ((event.key === 'F' || event.key === 'f') && event.ctrlKey && event.shiftKey) {
      event.preventDefault();
      const positions: FooterPosition[] = ['bottom', 'right', 'left', 'floating'];
      const currentIndex = positions.indexOf(this.state.footerPosition);
      const nextIndex = (currentIndex + 1) % positions.length;
      const nextPosition = positions[nextIndex];

      // Initialize floating position if switching to floating mode
      const floatingPos =
        nextPosition === 'floating' && !this.state.footerFloatingPosition
          ? { x: FOOTER_CONFIG.floating.defaultPosition.x, y: FOOTER_CONFIG.floating.defaultPosition.y }
          : this.state.footerFloatingPosition;

      this.setState({
        footerPosition: nextPosition,
        footerFloatingPosition: floatingPos,
      }, () => {
        // Trigger resize to recalculate layout with new canvas bounds
        requestAnimationFrame(() => this.handleResize());
      });
    }
  };

  private handleRealtimeDemoHotkey = (event: KeyboardEvent) => {
    if (!this.props.realtimeDemoAvailable
      || !event.ctrlKey
      || !event.shiftKey
      || event.key.toLowerCase() !== 'v') return;
    event.preventDefault();
    this.setState(prev => ({
      realtimeShortcutEnabled: !prev.realtimeShortcutEnabled,
    }));
  };

  private handleQuickSearchPromptChange = (value: string) => {
    this.setState({ quickSearchPrompt: value });
  };

  private closeQuickSearch = () => {
    if (this.state.quickSearchLoading) return;
    this.setState({ isQuickSearchOpen: false, quickSearchError: null });
  };

  private clearAiFilter = () => {
    this.controller.setGlobalSearchProducts(null);
    this.outfitImageToken++;
    this.setState({ aiFilterProductIds: [], aiLastResultCount: null, outfitImage: null, aiMissingCount: 0, idFilterLabel: null }, () => this.syncPivotUI());
  };

  // === B2B-Shop-Funktionen (Alex 26.11.2026, Punkte 2, 3, 5, 6, 7) ===

  private get shopUi() { return b2bShopTexts(this.props.locale); }

  private loadShopFlags = () => {
    const session = this.state.b2bSession;
    if (!session) { this.setState({ shopFlags: null }); return; }
    shopCatalogFlags(session).then(flags => {
      if (this.state.b2bSession?.token === session.token) this.setState({ shopFlags: flags });
    }).catch(() => this.setState({ shopFlags: null }));
  };

  /** Produkt-IDs wie ein Suchergebnis zeigen, mit eigener Beschriftung im Chip. */
  private applyIdFilter = (productIds: string[], label: string) => {
    const matched = this.applyAiResult(productIds);
    this.setState({ aiFilterProductIds: matched, aiLastResultCount: matched.length, aiMissingCount: 0,
      idFilterLabel: matched.length ? label : null, b2bMenuOpen: false, cartPanelOpen: false, b2bShopView: null });
  };

  private showInStock = () => {
    const ids = this.controller.getCatalogAllProducts()
      // Die Katalogliste liefert keine Varianten, nur Größen mit Lagerbestand
      .filter(p => {
        const inStock = (p.raw as any)?.sizes_in_stock;
        if (typeof inStock === 'number') return inStock > 0;
        return (p.variants || []).some((v: any) => typeof v.stock_available === 'number' && v.stock_available > 0);
      })
      .map(p => String(p.id));
    this.applyIdFilter(ids, this.shopUi.menuInStock);
  };

  private showFlagged = (kind: 'special' | 'new') => {
    const flags = this.state.shopFlags;
    if (!flags) return;
    const cutoff = Date.now() - flags.newArrivalDays * 86400000;
    const ids = Array.from(new Set(flags.variants
      .filter(v => kind === 'special' ? v.specialPrice !== null
        : !!v.lastArrivalAt && new Date(`${v.lastArrivalAt}T00:00:00`).getTime() >= cutoff)
      .map(v => v.productId)));
    this.applyIdFilter(ids, kind === 'special' ? this.shopUi.menuSpecial : this.shopUi.menuNew);
  };

  private openShopView = (view: B2BShopView) => {
    this.setState({ b2bMenuOpen: false, cartPanelOpen: true, b2bOrdersOpen: false, b2bShopView: view });
  };

  private openProductById = (productId: string) => {
    const product = this.controller.getCatalogAllProducts().find(p => String(p.id) === String(productId));
    this.setState({ cartPanelOpen: false, b2bShopView: null });
    if (product) { window.setTimeout(() => this.openProductDetails(product), 60); return; }
    // Nicht im gezeigten Katalog (z. B. Zubehör eines Bundles): direkt die große Karte
    void this.loadExtraProduct(productId).then(extra => {
      if (extra) this.setState({ selectedProduct: extra, selectedVariant: null, shouldShowV4Dialog: true });
    });
  };

  private loadExtraProduct = async (productId: string): Promise<Product | null> => {
    const known = this.recommendationExtras.get(productId);
    if (known) return known;
    const fetched = await fetchProductById(productId).catch(() => null);
    if (fetched) this.recommendationExtras.set(productId, fetched);
    return fetched;
  };

  /** Bundle-Artikel einzeln in den Warenkorb; die Bundle-Nummer geht als Anmerkung mit. */
  private handleAddBundle = async (bundle: ShopBundle): Promise<boolean> => {
    const byId = new Map(this.controller.getCatalogAllProducts().map(p => [String(p.id), p]));
    let added = 0;
    for (const item of bundle.items) {
      if (!item.productId) continue;
      // Zubehör außerhalb der Kollektion (z. B. QUIN-Sensor) einzeln nachladen
      const product = byId.get(item.productId) ?? await this.loadExtraProduct(item.productId);
      if (!product) continue;
      const variant = (product.variants || []).find((v: any) => v.sku === item.sku);
      this.handleProductBuy({ product, variant, quantity: item.quantity, size: (variant as any)?.size || item.size || undefined });
      added++;
    }
    if (!added) return false;
    this.setState(prev => prev.cartBundles.some(b => b.number === bundle.bundleNumber) ? null
      : { cartBundles: [...prev.cartBundles, { number: bundle.bundleNumber, name: bundle.name.replace(/^BUNDLE:\s*/i, '') }] });
    return true;
  };

  /** Sonderpreis / Neu-eingetroffen einer Variante (für die Produktkarte). */
  private shopFlagsBySku = (): Record<string, { specialPrice: number | null; specialUntil: string | null; lastArrivalAt: string | null }> => {
    const flags = this.state.shopFlags;
    if (!flags) return {};
    if (this.shopFlagCache?.src === flags) return this.shopFlagCache.map;
    const map: Record<string, { specialPrice: number | null; specialUntil: string | null; lastArrivalAt: string | null }> = {};
    for (const v of flags.variants) map[v.sku] = { specialPrice: v.specialPrice, specialUntil: v.specialUntil, lastArrivalAt: v.lastArrivalAt };
    this.shopFlagCache = { src: flags, map };
    return map;
  };
  private shopFlagCache: { src: ShopCatalogFlags; map: Record<string, { specialPrice: number | null; specialUntil: string | null; lastArrivalAt: string | null }> } | null = null;

  /**
   * Outfit-Wunsch (Outfit-Layout aktiv): Bild im Hintergrund erzeugen lassen,
   * der Stapel bleibt Platzhalter (owner 2026-10-22). Eine neue Suche macht
   * die alte Anfrage ueber das Token ungueltig.
   */
  private outfitImageToken = 0;
  /**
   * Nur anbieten, nicht von selbst erzeugen (owner 2026-10-23): ein Knopf
   * "Ausruestung mit KI zeigen" startet das Bild. Nach dem Layout kennt das
   * Outfit-Layout die getragenen Teile; das Bild zeigt genau diese, dasselbe
   * Outfit = derselbe Cache-Eintrag.
   */
  private outfitImageIds: string[] = [];
  private startOutfitImage = (ids: string[]) => {
    const token = ++this.outfitImageToken;
    window.setTimeout(() => {
      if (token !== this.outfitImageToken) return;
      if (!this.controller.isOutfitActive()) { this.setState({ outfitImage: null }); return; }
      const worn = this.controller.getOutfitWornIds();
      this.outfitImageIds = worn.length >= 3 ? worn : ids;
      const saved = this.pendingSavedOutfit;
      this.pendingSavedOutfit = null;
      if (saved) {
        this.outfitImageIds = saved.ids;
        this.setState({ outfitImage: { status: 'done', url: outfitImageUrl(saved.hash), show: true } });
        return;
      }
      this.setState({ outfitImage: { status: 'idle', show: false } });
    }, 0);
  };

  private requestCurrentOutfitImage = () => {
    this.requestOutfitImage(this.outfitImageIds, this.outfitImageToken);
  };

  private setOutfitBackground = (background: OutfitBackground) => {
    try { localStorage.setItem('pf-outfit-background', background); } catch { /* nur Komfort */ }
    this.setState({ outfitBackground: background });
    // Bild schon da: gleich in der anderen Variante (eigener Cache-Eintrag)
    if (this.state.outfitImage?.status === 'done') {
      this.outfitImageToken++;
      this.requestOutfitImage(this.outfitImageIds, this.outfitImageToken, background);
    }
  };

  /** Suchtext, aus dem das aktuelle Outfit stammt (fuer "Meine Outfits"). */
  private lastOutfitQuery = '';
  /** Beim Oeffnen eines gespeicherten Outfits: dessen Bild statt des Knopfs zeigen. */
  private pendingSavedOutfit: SavedOutfit | null = null;

  private savedOutfitOwner = () => outfitOwner(this.state.b2bSession);

  private loadSavedOutfits = () => {
    void SavedOutfitService.list(this.savedOutfitOwner()).then(list => this.setState({ savedOutfits: list }));
  };

  private openSavedOutfit = (entry: SavedOutfit) => {
    const byId = new Map(this.controller.getCatalogAllProducts().map(p => [String(p.id), p]));
    if (!entry.ids.some(id => byId.has(String(id)))) return;
    this.pendingSavedOutfit = entry;
    this.lastOutfitQuery = entry.query || '';
    this.setState({ savedOutfitsOpen: false, outfitBackground: entry.background === 'studio' ? 'studio' : 'transparent' });
    const matched = this.applyAiResult(entry.ids);
    this.setState({ aiFilterProductIds: matched, aiLastResultCount: matched.length });
  };

  /**
   * UI-Werkzeuge des Sprachberaters (Stufe 2, Post #5634): jede Antwort sagt
   * nur, was wirklich passiert ist; das Modell meldet Erfolg allein daraus.
   */
  private realtimeUiTools: FinderUiToolPort = {
    setGrouping: (dimension) => {
      if (this.controller.getPivotDimension() === dimension) return { ok: true, dimension };
      if (!this.controller.getAvailablePivotDimensions().includes(dimension as GroupDimension)) {
        return { error: 'dimension_nicht_verfuegbar' };
      }
      this.handleDimensionClick(dimension as GroupDimension);
      return this.controller.getPivotDimension() === dimension ? { ok: true, dimension } : { error: 'dimension_nicht_verfuegbar' };
    },
    toggleFavorite: () => {
      const product = this.state.selectedProduct;
      if (!product) return { error: 'kein_produkt_geoeffnet' };
      const id = String(product.id);
      const favorite = !this.state.favoriteIds.includes(id);
      this.toggleFavorite(id);
      return { favorite };
    },
    openMySelection: () => {
      this.setState({ savedOutfitsOpen: true });
      return { ok: true, favorites: this.state.favoriteIds.length, outfits: this.state.savedOutfits.length };
    },
    showOutfitImage: () => {
      if (this.state.outfitImage?.status === 'pending') return { error: 'laeuft_bereits' };
      // Outfit-Layout aktiv: die getragenen Teile, sonst die aktuelle Trefferliste
      const worn = this.controller.isOutfitActive() ? this.controller.getOutfitWornIds() : [];
      const shown = this.controller.getDisplayOrder();
      // Liste nach Produktart mischen: sonst sind die ersten 40 einer Ebene
      // oft nur Helme und die Szene hat ein Teil ("nur 1 Teile", Test 16:34)
      const byType = new Map<string, string[]>();
      for (const p of shown) {
        const type = p.getAttributeValue<string>('product_type') ?? '';
        byType.set(type, [...(byType.get(type) ?? []), String(p.id)]);
      }
      const lanes = [...byType.values()];
      const mixed: string[] = [];
      for (let i = 0; mixed.length < shown.length; i++) lanes.forEach(lane => { if (lane[i]) mixed.push(lane[i]); });
      const ids = worn.length ? worn
        : this.state.aiFilterProductIds.length ? this.state.aiFilterProductIds
        : mixed;
      if (!ids.length) return { error: 'keine_trefferliste' };
      if (ids.length < 3 || (!worn.length && !this.state.aiFilterProductIds.length && byType.size < 3)) return { error: 'zu_wenige_teile' };
      this.outfitImageIds = ids.slice(0, 40);
      this.requestOutfitImage(this.outfitImageIds, ++this.outfitImageToken);
      return { started: true };
    },
  };

  private loadFavorites = () => {
    void FavoriteProductService.list(this.savedOutfitOwner()).then(ids => this.setState({ favoriteIds: ids }));
  };

  private toggleFavorite = (productId: string) => {
    const id = String(productId);
    const liked = this.state.favoriteIds.includes(id);
    // sofort zeigen, Server bestaetigt
    this.setState(prev => ({ favoriteIds: liked ? prev.favoriteIds.filter(f => f !== id) : [id, ...prev.favoriteIds] }));
    const call = liked ? FavoriteProductService.remove(this.savedOutfitOwner(), id) : FavoriteProductService.add(this.savedOutfitOwner(), id);
    void call.then(ids => { if (ids) this.setState({ favoriteIds: ids }); });
  };

  /**
   * "Passt dazu" in der Produktkarte (owner 2026-11-04, Post #5768): Klick
   * zeigt das Ausgangsprodukt mit seiner Empfehlungsgruppe im Finder (wie ein
   * Suchergebnis) und oeffnet das gewaehlte Produkt.
   */
  /** Empfohlene Produkte ausserhalb des geladenen Katalogs (Ersatzteile, A**-Artikel) */
  private recommendationExtras = new Map<string, Product>();

  private recommendationPort = {
    load: async (product: Product, group?: 'spare_parts') => {
      const groups = await RecommendationService.load(
        product,
        // Empfehlungstexte in der gewaehlten Sprache (de/en/fr/it, sonst Englisch, #2645)
        (this.props.locale || 'de').toLowerCase().slice(0, 2),
        this.controller.getCatalogAllProducts(),
        group ? 40 : 16,
        group,
      );
      // Ersatzteile stehen meist nicht in Katalog 2028: einzeln nachladen,
      // sonst fielen sie in der Karte still weg (owner 2026-11-04, media 132941)
      const catalog = new Set(this.controller.getCatalogAllProducts().map(p => String(p.id)));
      const missing = [...new Set(groups.flatMap(g => g.items.map(i => i.id)))]
        .filter(id => !catalog.has(id) && !this.recommendationExtras.has(id))
        .slice(0, 40);
      const fetched = await Promise.all(missing.map(id => fetchProductById(id).catch(() => null)));
      fetched.forEach((p, i) => { if (p) this.recommendationExtras.set(missing[i], p); });
      return groups;
    },
    resolve: (id: string) => this.controller.getCatalogAllProducts().find(p => String(p.id) === id) ?? this.recommendationExtras.get(id),
    open: (id: string, groupIds: string[]) => {
      const inCatalog = this.controller.getCatalogAllProducts().find(p => String(p.id) === id);
      if (!inCatalog) {
        // Nicht im Finder (Ersatzteil): direkt die grosse Karte zeigen
        const extra = this.recommendationExtras.get(id);
        if (extra) this.setState({ selectedProduct: extra, selectedVariant: null, shouldShowV4Dialog: true });
        return;
      }
      const anchor = this.state.selectedProduct ? String(this.state.selectedProduct.id) : null;
      const ids = [...new Set([...(anchor ? [anchor] : []), ...groupIds])];
      const matched = this.applyAiResult(ids);
      this.setState({ aiFilterProductIds: matched, aiLastResultCount: matched.length });
      window.setTimeout(() => this.openProductDetails(inCatalog), 60);
    },
  };

  /** Oberflaechentexte in der gewaehlten Sprache (owner 2026-11-04, media 132948) */
  private get ui() { setDisplayLocale(this.props.locale); return appTexts(this.props.locale); }

  /** Lieblingsprodukt oeffnen: Merkliste im Finder zeigen, dann die Karte. */
  private openFavorite = (product: Product) => {
    this.showFavorites();
    window.setTimeout(() => this.openProductDetails(product), 60);
  };

  /** Alle Lieblingsprodukte im Finder zeigen (wie ein Suchergebnis). */
  private showFavorites = () => {
    if (!this.state.favoriteIds.length) return;
    this.setState({ savedOutfitsOpen: false });
    const matched = this.applyAiResult(this.state.favoriteIds);
    this.setState({ aiFilterProductIds: matched, aiLastResultCount: matched.length });
  };

  private deleteSavedOutfit = (hash: string) => {
    void SavedOutfitService.remove(this.savedOutfitOwner(), hash).then(list => { if (list) this.setState({ savedOutfits: list }); });
  };

  private requestOutfitImage = (ids: string[], token: number, background: OutfitBackground = this.state.outfitBackground) => {
    this.setState({ outfitImage: { status: 'pending', show: true } });
    OutfitImageService.generate(ids, () => token === this.outfitImageToken, background)
      .then(result => {
        if (token !== this.outfitImageToken) return;
        this.setState({ outfitImage: result.status === 'done' && result.url
          ? { status: 'done', url: result.url, show: true }
          : { status: 'failed', show: false } });
        // Meine Outfits: jedes fertige Bild landet in der Liste des Nutzers
        if (result.status === 'done') {
          void SavedOutfitService.save(this.savedOutfitOwner(), {
            hash: result.hash, ids, background, query: this.lastOutfitQuery || null,
          }).then(list => { if (list) this.setState({ savedOutfits: list }); });
        }
      })
      .catch(() => { if (token === this.outfitImageToken) this.setState({ outfitImage: { status: 'failed', show: false } }); });
  };

  /**
   * Smart-Search-Treffer ueber den GANZEN Katalog der Marke, wie die
   * Freitextsuche und der Sprachberater: Der Agent sucht in allen
   * Kategorien ("blaue Ausruestung" = Helm, Jersey, Hose ...), der Abgleich
   * nur gegen die offene Kategorie meldete "IDs passen nicht" (owner
   * 2026-10-21, media 131708). Reihenfolge wie vom Agenten geliefert.
   */
  private applyAiResult = (productIds: string[]): string[] => {
    const byId = new Map(this.controller.getCatalogAllProducts().map(p => [String(p.id), p]));
    const products = productIds.map(id => byId.get(String(id))).filter((p): p is Product => Boolean(p));
    // Treffer ausserhalb des gezeigten Katalogs (andere Marke) nicht still
    // verschlucken: der Nutzer sah eine Ausruestung ohne Jersey und Hose
    const missing = productIds.length - products.length;
    this.setState({ aiMissingCount: missing > 0 ? missing : 0 });
    if (!products.length) return [];
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false, searchFilterTerm: null });
    this.controller.applyAgentProducts(products);
    this.syncPivotUI();
    return products.map(p => String(p.id));
  };

  private handleQuickSearchAutoPosition = (position: { x: number; y: number }) => {
    this.setState({ quickSearchPosition: position });
  };

  private handleQuickSearchDrag = (position: { x: number; y: number }) => {
    this.setState({ quickSearchPosition: position });
  };

  /**
   * Smart Search im Hintergrund (owner 2026-10-23): das Fenster schliesst
   * sofort, die Suche (ca. 1 Min.) laeuft weiter, eine animierte Pille zeigt
   * den Stand. Das Ergebnis wird erst auf Klick angewendet, damit es dem
   * Nutzer nicht mitten im Arbeiten die Ansicht wegzieht.
   */
  private smartJobToken = 0;
  private handleQuickSearchSubmit = async () => {
    const query = this.state.quickSearchPrompt.trim();
    if (!query) {
      this.setState({ quickSearchError: 'Bitte gib eine Suchbeschreibung ein.' });
      return;
    }
    const token = ++this.smartJobToken;
    this.setState({
      isQuickSearchOpen: false,
      quickSearchPrompt: '',
      quickSearchError: null,
      smartJob: { query, status: 'running' },
    });
    try {
      const { productIds } = await AiProductQueryService.queryProducts(query, { brand: this.props.brand });
      if (token !== this.smartJobToken) return;
      if (!productIds.length) {
        this.setState({ smartJob: { query, status: 'error', message: this.ui.noMatchingProducts } });
        return;
      }
      this.setState({ smartJob: { query, status: 'done', productIds } });
    } catch (error) {
      if (token !== this.smartJobToken) return;
      const message = error instanceof Error ? error.message : this.ui.aiSearchFailed;
      this.setState({ smartJob: { query, status: 'error', message } });
    }
  };

  private applySmartJob = () => {
    const job = this.state.smartJob;
    if (!job || job.status !== 'done' || !job.productIds) return;
    this.lastOutfitQuery = job.query;
    const matchedIds = this.applyAiResult(job.productIds);
    if (!matchedIds.length) {
      this.setState({ smartJob: { ...job, status: 'error', message: this.ui.notInBrand } });
      return;
    }
    const historyEntry = { query: job.query, productIds: matchedIds, resultCount: matchedIds.length };
    const newHistory = [historyEntry, ...this.state.aiSearchHistory.filter(h => h.query !== job.query)].slice(0, 10);
    this.setState({
      smartJob: null,
      aiFilterProductIds: matchedIds,
      aiLastResultCount: matchedIds.length,
      aiSearchHistory: newHistory,
    });
  };

  private dismissSmartJob = () => {
    this.smartJobToken++;
    this.setState({ smartJob: null });
  };

  private handleAIPromptSubmit = async () => {
    if (this.state.aiPromptLoading) return;
    const query = this.state.aiPrompt.trim();
    if (!query) {
      this.setState({ aiPromptError: 'Please enter a search query' });
      return;
    }

    this.setState({ aiPromptLoading: true, aiPromptError: null });

    try {
      const { productIds } = await AiProductQueryService.queryProducts(query, { brand: this.props.brand });
      if (!productIds.length) {
        this.setState({
          aiPromptLoading: false,
          aiPromptError: 'No products found. Try a different query.',
        });
        return;
      }
      const matchedIds = this.applyAiResult(productIds);

      if (!matchedIds.length) {
        this.setState({
          aiPromptLoading: false,
          aiPromptError: 'AI returned IDs but they don\'t match loaded products.',
        });
        return;
      }

      this.setState({
        aiPrompt: '', // Clear input after successful query
        aiPromptLoading: false,
        aiPromptError: null,
        aiFilterProductIds: matchedIds,
        aiLastResultCount: matchedIds.length,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI search failed';
      this.setState({ aiPromptLoading: false, aiPromptError: message });
    }
  };

  render() {
    const { loading, error, selectedProduct, hoveredProduct, mousePos } = this.state;
    const {
      search,
      category,
      season,
      priceMin,
      priceMax,
      weightMin,
      weightMax,
      sortMode,
      layoutMode,
      showOnlyFavorites,
      showFilters,
      pivotDimension,
      pivotBreadcrumbs,
      pivotDimensions,
      pivotDefinitions,
      isPivotHeroMode,
      isQuickSearchOpen,
      quickSearchPrompt,
      quickSearchLoading,
      quickSearchError,
      aiFilterProductIds,
      aiLastResultCount,
    footerSearchTerm,
    searchFilterTerm,
    cartItems,
    cartPanelOpen,
    cartFullOverlay,
    } = this.state;

    // Compute availability live but keep chip order stable
    const availableDimsNow = this.controller.getAvailablePivotDimensions();

    const cats = this.controller.getUniqueCategories();
    const seasons = this.controller.getUniqueSeasons();
    const totalCartQuantity = cartItems.reduce((sum, item) => sum + item.quantity, 0);
    const ungrouped = this.controller.isPivotUngrouped();
    const getDimensionLabel = (dim: GroupDimension) => {
      // Ohne gewaehlte Dimension stand hier "Category" (owner 2026-10-22, RAINWEAR)
      if (dim === '__taxonomy__') return ungrouped ? this.ui.group : this.ui.category;
      return uiDimLabel(pivotDefinitions.find(d => d.key === dim)?.label ?? dim, this.props.locale);
    };
    const footerSearchResults = this.filterFooterSearchResults(footerSearchTerm);

    // Storage URLs from environment
    const STORAGE_API_BASE = CENTRAL_STORAGE_BASE;
    const logoUrl = `${STORAGE_API_BASE}/storage/media/6615?variant=thumbnail&height=25&trim=true`;

    if (error) return <div className="container"><div className="error">{error}</div></div>;

    const seriesGate = this.getSeriesGate();

    return (
      <div className="pf-root">
        {seriesGate && (
          <SeriesSelectionGate
            locale={this.props.locale}
            catalogYear={this.props.catalogYear}
            brand={this.props.brand}
            sportLabel={this.props.sportLabel}
            categoryLabel={this.props.categoryLabel}
            series={seriesGate.entries}
            totalCount={seriesGate.total}
            onSelect={this.handleSeriesSelect}
            onShowAll={() => this.setState({ seriesGateDismissed: true })}
            onRequestCategorySelection={this.props.onRequestCategorySelection}
            onRequestSportSelection={this.props.onRequestSportSelection}
            onRequestLanding={this.props.onRequestCatalogLanding}
          />
        )}
        <QuickSearchCommandPalette
          isOpen={isQuickSearchOpen}
          prompt={quickSearchPrompt}
          onPromptChange={this.handleQuickSearchPromptChange}
          onSubmit={this.handleQuickSearchSubmit}
          onClose={this.closeQuickSearch}
          isLoading={quickSearchLoading}
          errorMessage={quickSearchError}
          lastResultCount={aiLastResultCount}
        position={this.state.quickSearchPosition ?? undefined}
        onAutoPosition={this.handleQuickSearchAutoPosition}
        onDrag={this.handleQuickSearchDrag}
        />
        {/* KI-Filter steht als Chip in der Breadcrumb-Leiste (owner 2026-10-23,
            media 132131): der alte schwebende Kasten lag ueber dem Header */}
        {/* Primary toolbar intentionally hidden to maximize canvas area. Developer overlay remains accessible via F1. */}

        {/* Header bar with logo and title */}
        <div className="pf-header">
          <div className="pf-header-left">
            <div className="pf-header-logo">
              <img src={logoUrl} alt="O'NEAL" height="25" />
            </div>
            <div className="pf-header-breadcrumbs" {...this.crumbBarProps()}>
              <span
                role="button"
                tabIndex={0}
                className="pf-header-breadcrumb pf-catalog-breadcrumb"
                onClick={this.props.onRequestCatalogLanding}
                onKeyDown={evt => {
                  if (evt.key === 'Enter' || evt.key === ' ') {
                    evt.preventDefault();
                    this.props.onRequestCatalogLanding();
                  }
                }}
              >
                Catalog {this.props.catalogYear}
              </span>
              {/* Flow-Varianten: übersprungene Gate-Stufen erscheinen nicht als Crumb */}
              {this.props.brand && <>
              <span className="pf-header-breadcrumb-sep">›</span>
              <span className="pf-crumb-wrap" {...this.crumbWrapProps()}>
              <span
                role={this.props.canChangeBrand ? 'button' : undefined}
                tabIndex={this.props.canChangeBrand ? 0 : -1}
                className={`pf-header-breadcrumb pf-brand-breadcrumb ${this.props.canChangeBrand ? 'changeable' : ''}`}
                onClick={this.props.onRequestSportSelection}
                onKeyDown={evt => {
                  if (this.props.canChangeBrand && (evt.key === 'Enter' || evt.key === ' ')) {
                    evt.preventDefault();
                    this.props.onRequestSportSelection();
                  }
                }}
                title={this.props.canChangeBrand ? 'Change brand' : `Brand: ${this.props.brand}`}
              >
                {this.props.brand}
              </span>
              {this.renderCrumbMenu(this.state.availableBrands.map(item => ({
                label: item.name,
                active: item.name === this.props.brand,
                // Aktive Marke: wie ueberall Kamera-Reset; andere: Marke im
                // KONTEXT wechseln (Sport+Kategorie bleiben, Gate faellt bei
                // leerer Kategorie automatisch zurueck).
                onSelect: item.name === this.props.brand
                  ? this.handleCategoryCrumbClick
                  : () => this.handleBrandSwitch(item.name),
              })))}
              </span>
              </>}
              {this.props.sportLabel && !this.controller.isGlobalSearchActive() && <>
              <span className="pf-header-breadcrumb-sep">›</span>
              <span className="pf-crumb-wrap" {...this.crumbWrapProps()}>
              <span
                role="button"
                tabIndex={0}
                className="pf-header-breadcrumb pf-catalog-breadcrumb"
                onClick={this.props.onRequestCategorySelection}
                onKeyDown={evt => {
                  if (evt.key === 'Enter' || evt.key === ' ') {
                    evt.preventDefault();
                    this.props.onRequestCategorySelection();
                  }
                }}
              >
                {this.props.sportLabel}
              </span>
              {this.renderCrumbMenu(CATALOG_ENTRY_CONFIG.sports.filter(item => item.enabled).map(item => ({
                label: getLocalizedLabel(item.labels, this.props.locale),
                active: item.id === this.props.entrySelection?.sportId,
                // Aktiver Eintrag = Kamera zurueck in die Startposition
                onSelect: item.id === this.props.entrySelection?.sportId
                  ? this.handleCategoryCrumbClick
                  : () => writeCatalogUrl({ sport: item.id, category: null }),
              })))}
              </span>
              </>}
              {this.props.categoryLabel && !this.controller.isGlobalSearchActive() && <>
              <span className="pf-header-breadcrumb-sep">›</span>
              <span className="pf-crumb-wrap" {...this.crumbWrapProps()}>
              <span
                role="button"
                tabIndex={0}
                className="pf-header-breadcrumb pf-catalog-breadcrumb"
                onClick={this.handleCategoryCrumbClick}
                onKeyDown={evt => {
                  if (evt.key === 'Enter' || evt.key === ' ') {
                    evt.preventDefault();
                    this.handleCategoryCrumbClick();
                  }
                }}
              >
                {this.props.categoryLabel}
              </span>
              {this.renderCrumbMenu((CATALOG_ENTRY_CONFIG.categoriesBySport[this.props.entrySelection?.sportId ?? ''] ?? []).map(item => ({
                label: getLocalizedLabel(item.labels, this.props.locale),
                active: item.id === this.props.entrySelection?.categoryId,
                // Aktiver Eintrag = Kamera zurueck in die Startposition
                onSelect: item.id === this.props.entrySelection?.categoryId
                  ? this.handleCategoryCrumbClick
                  : () => writeCatalogUrl({ category: item.id }),
              })))}
              </span>
              </>}
              {this.controller.isGlobalSearchActive() && <>
              <span className="pf-header-breadcrumb-sep">›</span>
              <span
                role="button"
                tabIndex={0}
                className="pf-header-breadcrumb pf-catalog-breadcrumb"
                title={this.ui.searchWholeCatalog}
                onClick={this.clearSearchFilter}
                onKeyDown={evt => { if (evt.key === 'Enter' || evt.key === ' ') { evt.preventDefault(); this.clearSearchFilter(); } }}
              >
                Alle Produkte
              </span>
              </>}
              {(() => { const crumbSiblings = this.controller.getPivotBreadcrumbSiblings();
              return pivotBreadcrumbs.slice(1).map((crumb, j) => { const i = j + 1;
                const rawSiblings = crumbSiblings[i] ?? [];
                return (
                <React.Fragment key={`header-${crumb}-${i}`}>
                  <span className="pf-header-breadcrumb-sep">›</span>
                  <span className="pf-crumb-wrap" {...this.crumbWrapProps()}>
                  <span
                    role="button"
                    tabIndex={i === 0 || i < pivotBreadcrumbs.length - 1 ? 0 : -1}
                    className={`pf-header-breadcrumb ${i === pivotBreadcrumbs.length - 1 ? 'active' : ''} ${i === 0 ? 'home' : ''}`}
                    onClick={() => this.handleBreadcrumbClick(i)}
                    onKeyDown={evt => {
                      if (evt.key === 'Enter' || evt.key === ' ') {
                        evt.preventDefault();
                        this.handleBreadcrumbClick(i);
                      }
                    }}
                  >
                    {uiGroupLabel(crumb, this.props.locale)}
                  </span>
                  {this.renderCrumbMenu(rawSiblings.map(label => ({
                    label,
                    active: label === (this.controller.getPivotBreadcrumbs()[i] ?? crumb),
                    onSelect: () => this.handleBreadcrumbSwitch(i, label),
                  })))}
                  </span>
                </React.Fragment>
              ); }); })()}
              {aiFilterProductIds.length > 0 && (
                <span className="pf-search-filter-chip pf-ai-filter-chip"
                  title={`Smart-Search-Ergebnis: ${aiFilterProductIds.length} Produkte${this.state.aiMissingCount > 0 ? ` · ${this.state.aiMissingCount} Treffer anderer Marke nicht gezeigt` : ''}`}>
                  <span className="pf-search-filter-chip-icon" aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/></svg>
                  </span>
                  <span className="pf-search-filter-chip-text">
                    {this.state.idFilterLabel ?? 'KI'} · {aiFilterProductIds.length}{this.state.aiMissingCount > 0 ? ` (+${this.state.aiMissingCount} andere Marke)` : ''}
                  </span>
                  <button type="button" className="pf-search-filter-chip-close" onClick={this.clearAiFilter} aria-label={this.ui.resetAiFilter}>×</button>
                </span>
              )}
              {searchFilterTerm && (
                <span className="pf-search-filter-chip" title={searchFilterTerm}>
                  <span className="pf-search-filter-chip-icon"><Icon name="search" /></span>
                  <span className="pf-search-filter-chip-text">{searchFilterTerm}</span>
                  <button
                    type="button"
                    className="pf-search-filter-chip-close"
                    onClick={this.clearSearchFilter}
                    aria-label="Remove search filter"
                  >×</button>
                </span>
              )}
            </div>
          </div>
          <div className="pf-header-search">
            <div className="pf-header-search-inner">
              <svg className="pf-header-search-icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
              <input
                type="text"
                className="pf-header-search-input"
                placeholder="Search products…"
                value={footerSearchTerm}
                onChange={(e) => this.handleFooterSearchChange(e.target.value)}
                onKeyDown={this.handleFooterSearchKeyDown}
              />
              {footerSearchTerm.trim().length > 0 && createPortal((() => {
                // Suchergebnis als MATRIX ueber die volle Seitenbreite (owner
                // 2026-08-26): Bild + Name + Preis pro Kachel, unter dem
                // Header, statt einer schmalen 8-Zeilen-Liste. Portal, weil
                // backdrop-filter im Header ein fixed-Element einfangen wuerde.
                const header = typeof document !== 'undefined' ? document.querySelector('.pf-header') : null;
                const top = header ? Math.round(header.getBoundingClientRect().bottom) + 8 : 64;
                const total = this.searchAllProducts(footerSearchTerm, 0).length;
                return (
                  <div className="pf-search-panel" style={{ top }} role="dialog" aria-label={this.ui.searchResult}>
                    <div className="pf-search-panel-head">
                      <span className="pf-search-panel-title">
                        {total === 0 ? this.ui.noHits : this.ui.hits(total)}
                        {total > footerSearchResults.length && <span className="pf-search-panel-sub"> · erste {footerSearchResults.length}</span>}
                        <span className="pf-search-panel-term"> für „{footerSearchTerm.trim()}"</span>
                      </span>
                      <div className="pf-search-panel-actions">
                        {total > 0 && (
                          <button type="button" className="pf-search-panel-apply" onClick={() => this.applySearchFilter(footerSearchTerm)} title={this.ui.showAllHits}>
                            Alle {total} im Finder zeigen
                          </button>
                        )}
                        <button type="button" className="pf-search-panel-close" onClick={() => this.setState({ footerSearchTerm: '' })} aria-label={this.ui.close}>×</button>
                      </div>
                    </div>
                    {total > 0 && (
                      <div className="pf-search-panel-grid">
                        {footerSearchResults.map((product) => (
                          <button
                            type="button"
                            key={`search-tile-${product.id}`}
                            className="pf-search-tile"
                            onClick={() => this.handleFooterSearchSelect(product.id)}
                            title={product.name}
                          >
                            <span className="pf-search-tile-img"><img src={product.imageUrl} alt="" loading="lazy" /></span>
                            <span className="pf-search-tile-cat">{(product as any).raw?.properties?.product_type || (product as any).raw?.category || ''}</span>
                            <span className="pf-search-tile-name">{product.name}</span>
                            {product.price?.formatted && <span className="pf-search-tile-price">{product.price.formatted}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })(), document.body)}
            </div>
          </div>
          <div className="pf-header-actions">
            {(layoutMode === 'pivot' || layoutMode === 'lanes') && (
              <>
                <div className="pf-header-select-group">
                  <CustomSelect
                    className="pf-header-select pf-header-dimension-select"
                    title={this.ui.groupBy}
                    menuMinWidth={210}
                    icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>}
                    value={pivotDimension}
                    onChange={(value) => this.handleDimensionClick(value as GroupDimension)}
                    options={[
                      ...(!pivotDimensions
                        .filter(dim => availableDimsNow.includes(dim))
                        .includes(pivotDimension)
                        ? [{ value: pivotDimension, label: getDimensionLabel(pivotDimension), icon: <FacetIcon iconKey={dimensionIconKey(pivotDimension)} /> }]
                        : []),
                      ...pivotDimensions
                        .filter(dim => availableDimsNow.includes(dim))
                        // Icon je Dimension (Post #5627); ohne Icon ein leerer Platz, damit die Texte buendig stehen
                        .map(dim => ({ value: dim, label: getDimensionLabel(dim), icon: <FacetIcon iconKey={dimensionIconKey(dim)} /> })),
                    ]}
                  />
                </div>
                {/* Groessenfilter entfernt (owner 2026-10-23: "finde ich komisch");
                    Groesse bleibt als Gruppierung waehlbar. */}
                <div className="pf-header-select-group">
                  <CustomSelect
                    className="pf-header-select pf-header-sort-select"
                    title={this.ui.sort}
                    menuMinWidth={180}
                    icon={<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4v16M3 16l4 4 4-4"/><path d="M17 20V4M13 8l4-4 4 4"/></svg>}
                    value={sortMode}
                    onChange={(value) => this.setState({
                      sortMode: value as SortMode,
                      selectedProduct: null,
                      selectedVariant: null,
                      dialogPosition: null,
                      shouldShowV4Dialog: false,
                    })}
                    options={[
                      // Without the "SORT" caption the field must name itself
                      { value: 'none', label: this.ui.sort },
                      { value: 'name-asc', label: `${this.ui.name} ↑` },
                      { value: 'name-desc', label: `${this.ui.name} ↓` },
                      { value: 'price-asc', label: `${this.ui.price} ↑` },
                      { value: 'price-desc', label: `${this.ui.price} ↓` },
                      { value: 'weight-asc', label: `${this.ui.weight} ↑` },
                      { value: 'weight-desc', label: `${this.ui.weight} ↓` },
                      { value: 'color-asc', label: `${this.ui.color} ↑` },
                      { value: 'color-desc', label: `${this.ui.color} ↓` },
                    ]}
                  />
                </div>
              </>
            )}
            {(() => { const grouped = this.controller.isHeroRootOverview();
            return (
            <div className="pf-view-switch" role="group" aria-label={this.ui.view}>
              <button
                type="button"
                className={`pf-header-btn ${!grouped ? 'active' : ''}`}
                disabled={grouped && !this.controller.canShowPivotColumns()}
                onClick={() => {
                  if (grouped) {
                    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
                    this.controller.exitHeroPresentation();
                    this.controller.setViewOverride('pivot');
                    this.syncPivotUI();
                  }
                }}
                title="Pivot-Spalten"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M5 20V9M12 20V4M19 20v-7"/><path d="M3 20h18"/>
                </svg>
              </button>
              <button
                type="button"
                className={`pf-header-btn ${grouped ? 'active' : ''}`}
                onClick={() => {
                  if (!grouped) {
                    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
                    this.controller.exitHeroPresentation();
                    this.controller.setViewOverride('grouped');
                    this.syncPivotUI();
                  }
                }}
                title="Grouped View"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>
                </svg>
              </button>
            </div>
            ); })()}
            {/* Desktop: the right pane is gone (owner, 2026-08-23 — it only took
                space; back is the breadcrumb, dimension/sort already live here).
                Its two functions move up: AI search and the cart. */}
            {/* Händler-Login im Header (owner 2026-09-11): Konto-Zustand sichtbar,
                Dialog statt Formular im Warenkorb. */}
            {/* Vollmodus (owner 2026-09-22): geführt starten, aber jederzeit
                in den vollen Finder mit allen Produkten — und zurück. */}
            {(() => { const targetFull = !isFullFinderMode(); return (
            <a
              className={`pf-header-btn pf-header-full-mode-btn ${!targetFull ? 'active' : ''}`}
              href={fullModeHref(targetFull)}
              title={`${fullModeLabel(targetFull)}: ${targetFull ? 'Finder mit allen Produkten öffnen' : 'Zurück zur geführten Auswahl'}`}
              aria-label={fullModeLabel(targetFull)}
            >
              {/* Nur Symbol (owner 2026-10-23): der Text steht im Tooltip */}
              <FullModeIcon full={targetFull} />
            </a>
            ); })()}
            <button
              type="button"
              className={`pf-header-btn pf-header-dealer-btn ${this.state.b2bSession ? 'active' : ''}`}
              onClick={() => (this.state.b2bSession
                ? this.setState(prev => ({ b2bMenuOpen: !prev.b2bMenuOpen }))
                : this.setState({ b2bLoginOpen: true }))}
              title={this.state.b2bSession
                ? `Händlerkonto: Kunde ${this.state.b2bSession.customerNumber}${this.state.b2bSession.customerClass ? ` · ${this.state.b2bSession.customerClass}` : ''}`
                : this.ui.dealerLoginShop}
              aria-label={this.state.b2bSession ? this.ui.dealerAccount : this.ui.dealerLogin}
            >
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l1-5h16l1 5"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-5h4v5"/></svg>
            </button>
            {/* Am Handy startet das Personen-Icon den Sprachberater, am
                Desktop der Knopf "Sprechen" neben Smart Search. */}
            {this.isMobileLayout() && (
              <button
                type="button"
                className={`pf-header-btn pf-header-voice-btn ${this.state.realtimeShortcutEnabled ? 'active' : ''}`}
                onClick={() => this.setState(prev => ({ realtimeShortcutEnabled: !prev.realtimeShortcutEnabled }))}
                title={this.state.realtimeShortcutEnabled ? 'Sprachberater ausblenden' : 'Sprachberater starten'}
                aria-pressed={this.state.realtimeShortcutEnabled}
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
              </button>
            )}
            {!this.isMobileLayout() && (
              <>
                {/* Smart Search (tippen) und Sprechen (Sprachberater) getrennt
                    (owner 2026-10-21, media 131707): ein "Ask AI" mit beidem
                    vermischte zwei Funktionen. */}
                <button
                  type="button"
                  className={`pf-header-btn pf-header-ai-btn ${this.state.smartJob?.status === 'running' ? 'pf-smart-running' : ''}`}
                  onClick={() => this.setState({ isQuickSearchOpen: true })}
                  title="Smart Search — beschreiben, was du suchst (F3)"
                  aria-label="Smart Search"
                >
                  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>
                </button>
                {this.props.realtimeDemoAvailable && (
                  <button
                    type="button"
                    className={`pf-header-btn pf-header-ai-btn pf-header-speak-btn ${this.state.realtimeShortcutEnabled ? 'active' : ''}`}
                    onClick={() => this.setState(prev => ({ realtimeShortcutEnabled: !prev.realtimeShortcutEnabled }))}
                    title={this.state.realtimeShortcutEnabled ? 'Sprachberater beenden' : 'Sprachberater starten — mit der KI sprechen'}
                    aria-pressed={this.state.realtimeShortcutEnabled}
                    aria-label="Sprechen"
                  >
                    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5"/></svg>
                  </button>
                )}
                <ThemeSwitch className="pf-header-btn pf-theme-switch" />
                <button
                  type="button"
                  className={`pf-header-btn pf-header-saved-btn ${this.state.savedOutfitsOpen ? 'active' : ''}`}
                  onClick={() => this.setState(prev => ({ savedOutfitsOpen: !prev.savedOutfitsOpen }))}
                  title={`${this.ui.mySelection}: ${this.state.savedOutfits.length} ${this.ui.outfits}, ${this.state.favoriteIds.length} ${this.ui.favorites}`}
                  aria-label={this.ui.mySelection}
                >
                  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                  {this.state.savedOutfits.length + this.state.favoriteIds.length > 0 && <span className="pf-header-cart-count">{this.state.savedOutfits.length + this.state.favoriteIds.length}</span>}
                </button>
                <button
                  type="button"
                  className={`pf-header-btn pf-header-cart-btn ${cartItems.length ? 'has-items' : ''}`}
                  onClick={() => this.setState({ cartPanelOpen: true })}
                  title={cartItems.length ? this.ui.positions(cartItems.length) : this.ui.cartEmpty}
                >
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>
                  {/* Stueckzahl statt Positionen: jedes Add to Cart zaehlt sichtbar hoch */}
                  {cartItems.length > 0 && (() => {
                    const units = cartItems.reduce((sum, it) => sum + Object.values(it.sizes || {}).reduce((a, b) => a + (Number(b) || 0), 0), 0);
                    return <span key={units} className="pf-header-cart-count pf-cart-count-pop">{units || cartItems.length}</span>;
                  })()}
                </button>
              </>
            )}
          </div>
          {/* Mobile: hamburger menu + gear */}
          <div className="pf-mobile-icons">
            <button type="button" className="pf-mobile-icon-btn" onClick={() => this.setState({ mobilePivotOpen: !this.state.mobilePivotOpen })}>
              <i className="fa-solid fa-bars"></i>
            </button>
            {/* Warenkorb am Handy (owner 2026-09-07, media 123668): vorher nur ueber
                die Desktop-Bottom-Bar erreichbar. */}
            <button
              type="button"
              className={`pf-mobile-icon-btn pf-mobile-cart-btn ${cartItems.length > 0 ? 'has-items' : ''}`}
              aria-label={cartItems.length ? `${this.ui.orderOverview}, ${this.ui.positions(cartItems.length)}` : this.ui.orderOverview}
              onClick={() => this.setState({ cartPanelOpen: true, mobilePivotOpen: false })}
            >
              <i className="fa-solid fa-cart-shopping"></i>
              {cartItems.length > 0 && <span className="pf-mobile-cart-badge">{cartItems.length}</span>}
            </button>
            <button
              type="button"
              className={`pf-mobile-icon-btn pf-mobile-voice-btn ${this.state.realtimeShortcutEnabled ? 'active' : ''}`}
              aria-label={this.state.realtimeShortcutEnabled ? 'Sprachberater ausblenden' : 'Sprachberater starten'}
              onClick={() => this.setState(prev => ({ realtimeShortcutEnabled: !prev.realtimeShortcutEnabled, mobilePivotOpen: false }))}
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
            </button>
          </div>
        </div>

        {/* Mobile: breadcrumbs get their own row so the primary header stays usable. */}
        <nav className="pf-mobile-breadcrumb-row" aria-label="Product navigation">
          <div className="pf-mobile-breadcrumb-scroll">
            <span
              role="button"
              tabIndex={0}
              className="pf-header-breadcrumb pf-catalog-breadcrumb"
              onClick={this.props.onRequestCatalogLanding}
              onKeyDown={evt => {
                if (evt.key === 'Enter' || evt.key === ' ') {
                  evt.preventDefault();
                  this.props.onRequestCatalogLanding();
                }
              }}
            >
              Catalog {this.props.catalogYear}
            </span>
            {this.props.brand && <>
            <span className="pf-header-breadcrumb-sep">›</span>
            <span
              role={this.props.canChangeBrand ? 'button' : undefined}
              tabIndex={this.props.canChangeBrand ? 0 : -1}
              className={`pf-header-breadcrumb pf-brand-breadcrumb ${this.props.canChangeBrand ? 'changeable' : ''}`}
              onClick={this.props.onRequestSportSelection}
              onKeyDown={evt => {
                if (this.props.canChangeBrand && (evt.key === 'Enter' || evt.key === ' ')) {
                  evt.preventDefault();
                  this.props.onRequestSportSelection();
                }
              }}
            >
              {this.props.brand}
            </span>
            </>}
            {this.props.sportLabel && !this.controller.isGlobalSearchActive() && <>
            <span className="pf-header-breadcrumb-sep">›</span>
            <span
              role="button"
              tabIndex={0}
              className="pf-header-breadcrumb pf-catalog-breadcrumb"
              onClick={this.props.onRequestCategorySelection}
              onKeyDown={evt => {
                if (evt.key === 'Enter' || evt.key === ' ') {
                  evt.preventDefault();
                  this.props.onRequestCategorySelection();
                }
              }}
            >
              {this.props.sportLabel}
            </span>
            </>}
            {this.props.categoryLabel && !this.controller.isGlobalSearchActive() && <>
            <span className="pf-header-breadcrumb-sep">›</span>
            <span
              role="button"
              tabIndex={0}
              className="pf-header-breadcrumb pf-catalog-breadcrumb"
              onClick={this.handleCategoryCrumbClick}
              onKeyDown={evt => {
                if (evt.key === 'Enter' || evt.key === ' ') {
                  evt.preventDefault();
                  this.handleCategoryCrumbClick();
                }
              }}
            >
              {this.props.categoryLabel}
            </span>
            </>}
            {this.controller.isGlobalSearchActive() && <>
            <span className="pf-header-breadcrumb-sep">›</span>
            <span role="button" tabIndex={0} className="pf-header-breadcrumb pf-catalog-breadcrumb" onClick={this.clearSearchFilter}>{this.ui.allProducts}</span>
            </>}
            {pivotBreadcrumbs.slice(1).map((crumb, j) => { const i = j + 1; return (
              <React.Fragment key={`mobile-header-${crumb}-${i}`}>
                <span className="pf-header-breadcrumb-sep">›</span>
                <span
                  role="button"
                  tabIndex={i === 0 || i < pivotBreadcrumbs.length - 1 ? 0 : -1}
                  className={`pf-header-breadcrumb ${i === pivotBreadcrumbs.length - 1 ? 'active' : ''} ${i === 0 ? 'home' : ''}`}
                  onClick={() => this.handleBreadcrumbClick(i)}
                  onKeyDown={evt => {
                    if (evt.key === 'Enter' || evt.key === ' ') {
                      evt.preventDefault();
                      this.handleBreadcrumbClick(i);
                    }
                  }}
                >
                  {uiGroupLabel(crumb, this.props.locale)}
                </span>
              </React.Fragment>
            ); })}
            {searchFilterTerm && (
              <span className="pf-search-filter-chip" title={searchFilterTerm}>
                <span className="pf-search-filter-chip-icon"><Icon name="search" /></span>
                <span className="pf-search-filter-chip-text">{searchFilterTerm}</span>
                <button
                  type="button"
                  className="pf-search-filter-chip-close"
                  onClick={this.clearSearchFilter}
                  aria-label="Remove search filter"
                >×</button>
              </span>
            )}
          </div>
        </nav>

        {/* Mobile Pivot Overlay */}
        {this.state.mobilePivotOpen && (
          <div className="pf-mobile-pivot-overlay" onClick={(e) => { if (e.target === e.currentTarget) this.setState({ mobilePivotOpen: false }); }}>
           <div className="pf-mobile-sheet" role="dialog" aria-label={this.ui.menu}>
            <div className="pf-mobile-sheet-handle" aria-hidden="true" />
            <div className="pf-mobile-pivot-header">
              <span>{this.ui.menu}</span>
              <button type="button" className="pf-mobile-search-close" aria-label={this.ui.close} onClick={() => this.setState({ mobilePivotOpen: false })}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {/* Sprachberater (owner 2026-08-27, Handy): Start direkt aus dem Menü. */}
            <button
              type="button"
              className={`pf-mobile-voice-cta ${this.state.realtimeShortcutEnabled ? 'active' : ''}`}
              onClick={() => this.setState(prev => ({ realtimeShortcutEnabled: !prev.realtimeShortcutEnabled, mobilePivotOpen: false }))}
            >
              <span className="pf-mobile-voice-cta-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg>
              </span>
              <span className="pf-mobile-voice-cta-text">
                <strong>{this.state.realtimeShortcutEnabled ? 'Sprachberater beenden' : 'Sprachberater starten'}</strong>
                <small>{this.state.realtimeShortcutEnabled ? 'Sitzung läuft — tippen zum Ausblenden' : 'Sprechen statt tippen · Testphase, Gespräch wird gespeichert'}</small>
              </span>
            </button>

            {/* Ansicht: gleicher Pivot/Grouped-Switch wie der Desktop-Header
                (owner 2026-08-25, media 120666 — Handy und Desktop sollen
                dieselben Optionen bieten; Family-Grouping- und Lanes-Buttons
                sind wie am Desktop entfallen). */}
            <button
              type="button"
              className="pf-mobile-sheet-row"
              onClick={() => (this.state.b2bSession
                ? (() => { this.setState({ mobilePivotOpen: false }); void this.handleB2BLogout(); })()
                : this.setState({ b2bLoginOpen: true, mobilePivotOpen: false }))}
            >
              <i className="fa-solid fa-store" aria-hidden="true"></i>
              <span>{this.state.b2bSession ? this.ui.customer(String(this.state.b2bSession.customerNumber)) : this.ui.dealerLogin}</span>
              <span className="pf-mobile-sheet-row-meta">{this.state.b2bSession ? 'Abmelden' : 'B2B-Shop'}</span>
            </button>
            {this.state.b2bSession && (
              // B2B-Shop-Funktionen am Handy (Alex 26.11.2026): dasselbe Konto-Menü wie am Desktop
              <button type="button" className="pf-mobile-sheet-row" onClick={() => this.setState({ mobilePivotOpen: false, b2bMenuOpen: true })}>
                <i className="fa-solid fa-briefcase" aria-hidden="true"></i>
                <span>{this.shopUi.title}</span>
                <span className="pf-mobile-sheet-row-meta">{this.shopUi.menuOrders}</span>
              </button>
            )}
            <button
              type="button"
              className="pf-mobile-sheet-row"
              onClick={() => this.setState({ cartPanelOpen: true, mobilePivotOpen: false })}
            >
              <i className="fa-solid fa-cart-shopping" aria-hidden="true"></i>
              <span>{this.ui.orderOverview}</span>
              <span className="pf-mobile-sheet-row-meta">{cartItems.length ? `${cartItems.length} ${cartItems.length === 1 ? 'Position' : 'Positionen'}` : 'leer'}</span>
            </button>
            <div className="pf-mobile-pivot-label">Ansicht</div>
            <div className="pf-mobile-pivot-dims" style={{ marginBottom: 20 }}>
              {(() => { const grouped = this.controller.isHeroRootOverview() || this.controller.isPivotHeroMode();
              return (<>
              <button type="button" className={`pf-mobile-pivot-dim ${!grouped ? 'active' : ''}`}
                disabled={grouped && !this.controller.canShowPivotColumns()}
                onClick={() => {
                  if (grouped) {
                    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false, mobilePivotOpen: false });
                    this.controller.exitHeroPresentation();
                    this.controller.setViewOverride('pivot');
                    this.syncPivotUI();
                  }
                }}>
                <i className="fa-solid fa-chart-column" style={{ marginRight: 6 }}></i>Pivot-Spalten
              </button>
              <button type="button" className={`pf-mobile-pivot-dim ${grouped ? 'active' : ''}`}
                onClick={() => {
                  if (!grouped) {
                    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false, mobilePivotOpen: false });
                    this.controller.exitHeroPresentation();
                    this.controller.setViewOverride('grouped');
                    this.syncPivotUI();
                  }
                }}>
                <i className="fa-solid fa-grip" style={{ marginRight: 6 }}></i>Grouped View
              </button>
              </>); })()}
            </div>

            {/* Sortierung: gleiche Optionen wie das Desktop-SORT-Dropdown */}
            <div className="pf-mobile-pivot-label">{this.ui.sortNone}</div>
            <div className="pf-mobile-pivot-dims" style={{ marginBottom: 20 }}>
              {([
                ['none', 'Standard'],
                ['name-asc', 'Name ↑'], ['name-desc', 'Name ↓'],
                ['price-asc', 'Price ↑'], ['price-desc', 'Price ↓'],
                ['weight-asc', 'Weight ↑'], ['weight-desc', 'Weight ↓'],
                ['color-asc', 'Color ↑'], ['color-desc', 'Color ↓'],
              ] as Array<[SortMode, string]>).map(([value, label]) => (
                <button type="button" key={`mobile-sort-${value}`}
                  className={`pf-mobile-pivot-dim ${this.state.sortMode === value ? 'active' : ''}`}
                  onClick={() => this.setState({ sortMode: value, selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false })}>
                  {label}
                </button>
              ))}
            </div>

            {/* Breadcrumbs */}
            <div className="pf-mobile-pivot-label">Navigation · {getDimensionLabel(pivotDimension)}</div>
            <div className="pf-mobile-pivot-breadcrumbs">
              {pivotBreadcrumbs.map((crumb, i) => (
                <button type="button" key={`mobile-crumb-${crumb}-${i}`}
                  className={`pf-mobile-pivot-crumb ${i === pivotBreadcrumbs.length - 1 ? 'active' : ''}`}
                  onClick={() => { this.handleBreadcrumbClick(i); this.setState({ mobilePivotOpen: false }); }}>
                  {uiGroupLabel(crumb, this.props.locale)}
                </button>
              ))}
            </div>

            {/* Dimension Picker */}
            <div className="pf-mobile-pivot-label">Dimension</div>
            <div className="pf-mobile-pivot-dims">
              {pivotDimensions
                .filter(dim => availableDimsNow.includes(dim))
                .map(dim => (
                  <button type="button" key={`mobile-dim-${dim}`}
                    className={`pf-mobile-pivot-dim ${dim === pivotDimension ? 'active' : ''}`}
                    onClick={() => { this.handleDimensionClick(dim); this.setState({ mobilePivotOpen: false }); }}>
                    {getDimensionLabel(dim)}
                  </button>
                ))}
            </div>
            <ThemePicker />
            <div className="pf-mobile-pivot-label" style={{ marginTop: 20 }}>Entwickler</div>
            <div className="pf-mobile-pivot-dims">
              <button type="button" className="pf-mobile-pivot-dim" onClick={() => { this.setState({ mobilePivotOpen: false }); window.dispatchEvent(new Event('pf-toggle-dev-overlay')); }}>
                <i className="fa-solid fa-gear" style={{ marginRight: 6 }}></i>Dev-Overlay
              </button>
            </div>
           </div>
          </div>
        )}

        <div className={`pf-stage pf-stage-${this.state.footerPosition} ${selectedProduct ? 'pf-stage-card-open' : ''}`}>
          {this.useArcturianRenderer() ? (
            <Suspense fallback={<div className="pf-canvas" style={{ background: '#fff' }} />}>
              <ArcturianRendererComponent
                getNodes={() => this.controller.getLayoutEngine()?.all() ?? []}
                getViewport={() => this.controller.getViewportTransform()}
                getSize={() => {
                  // The input canvas itself, not the stage: CSS insets (e.g. the
                  // 300 px sidebar) shrink the canvas but not its parent, and
                  // the layout + viewport are computed for the canvas box.
                  const el = this.canvasRef.current;
                  return { width: el?.clientWidth || window.innerWidth, height: el?.clientHeight || window.innerHeight };
                }}
              />
            </Suspense>
          ) : null}
          {/* GPU mode: this canvas stays full-size and ON TOP. It is the input
              surface (pinch, drag, click, hit-testing), the layout measures
              itself by its clientWidth/Height, and it still draws the pivot
              headers, hover and selection. Only the product images move to
              the WebGL layer beneath, which mirrors this canvas' transform. */}
          <canvas ref={this.canvasRef} className="pf-canvas" style={this.useArcturianRenderer() ? { zIndex: 2, background: 'transparent' } : undefined} />
          {/* White fade under the docked card (issue #1307). Lives INSIDE
              .pf-stage: the stage is a stacking context (z-index: 0), so an
              outside overlay would cover the hero arrows no matter their
              z-index (media 120610) — inside, canvas < scrim < arrows works. */}
          {this.usesHeroDock() && selectedProduct && !this.state.shouldShowV4Dialog && (
            <div className="pf-hero-dock-scrim" aria-hidden="true" />
          )}
          {/* Hero mode on phones: previous/next arrows. Swiping works too, but
              a flick between bildfüllend products is easy to overshoot; the
              arrows share the snap targets with the swipe (stepHeroProduct). */}
          {/* Bei offener grosser Karte keine Pfeile und kein Zaehler dahinter:
              sie schauten am Rand hervor (owner 2026-11-04, media 132944) */}
          {this.state.isPivotHeroMode && (!this.isMobileLayout() || this.state.selectedProduct)
            && !this.state.shouldShowV4Dialog
            && !this.controller.isHeroRootOverview()
            && (this.state.heroPosition?.count ?? this.controller.getDisplayOrder().length) > 1 && (
            <>
              {/* Auf dem ersten Produkt führt „‹“ zurück zur vorigen Übersicht
                  statt ins Leere (owner 2026-09-22, media 125867). */}
              <button type="button" className="pf-hero-arrow pf-hero-arrow-prev"
                aria-label={(this.state.heroPosition?.index ?? 0) === 0 ? this.ui.backToOverview : this.ui.prevProduct}
                title={(this.state.heroPosition?.index ?? 0) === 0 ? this.ui.backToOverview : undefined}
                onClick={() => this.stepHeroRow(-1)}><Icon name="arrowLeft" size={24} /></button>
              <button type="button" className="pf-hero-arrow pf-hero-arrow-next" aria-label={this.ui.nextProduct}
                onClick={() => this.stepHeroRow(1)}><Icon name="arrowRight" size={24} /></button>
              {/* "01 / 04" — position within the hero row, desktop only; the
                  phone has no room below the product for it. */}
              {!this.isMobileLayout() && this.state.heroPosition && (
                <>
                  {/* Zaehler unten links unter dem Pfeil (storage 120473). Die
                      Punkte in der Mitte wechseln die Ansicht des Produkts und
                      kommen aus der Karte (owner 2026-12-15, media 141328). */}
                  <div className="pf-hero-counter" aria-live="polite">
                    <b>{String(this.state.heroPosition.index + 1).padStart(2, '0')}</b>
                    <span> / {String(this.state.heroPosition.count).padStart(2, '0')}</span>
                  </div>
                </>
              )}
            </>
          )}

          {/* Sibling navigation while a card is docked outside hero mode
              (pivot grid). Same footer arrows as the hero presentation; the
              old centre-right squares only swapped the card content without
              moving the viewport, which read as broken. In hero mode the
              hero arrows above already cover this. */}
          {selectedProduct && !this.state.shouldShowV4Dialog && (!this.state.isPivotHeroMode || this.controller.isHeroRootOverview()) && this.state.modalSequence.length > 1 && (
            <>
              <button type="button" className="pf-hero-arrow pf-hero-arrow-prev" aria-label={this.ui.prevProduct}
                disabled={this.state.selectedIndex <= 0}
                onClick={() => this.showRelativeProduct(-1)}><Icon name="arrowLeft" size={24} /></button>
              <button type="button" className="pf-hero-arrow pf-hero-arrow-next" aria-label={this.ui.nextProduct}
                disabled={this.state.selectedIndex >= this.state.modalSequence.length - 1}
                onClick={() => this.showRelativeProduct(1)}><Icon name="arrowRight" size={24} /></button>
              {!this.isMobileLayout() && (
                <div className="pf-hero-counter">
                  {String(this.state.selectedIndex + 1).padStart(2, '0')} / {String(this.state.modalSequence.length).padStart(2, '0')}
                </div>
              )}
            </>
          )}

          {/* Force labels overlay (only for force-labels mode) - rendered as HTML */}
          {isPivotHeroMode && selectedProduct && this.state.devSettings.heroDisplayMode === 'force-labels' && this.canvasRef.current && (() => {
            const canvas = this.canvasRef.current!;
            const node = this.controller.getProductNode(selectedProduct.id);
            if (!node) return null;

            const viewport = this.controller.getViewportTransform();
            if (!viewport) return null;

            const nodeX = node.posX.targetValue ?? node.posX.value ?? 0;
            const nodeY = node.posY.targetValue ?? node.posY.value ?? 0;
            const nodeWidth = node.width.targetValue ?? node.width.value ?? 0;
            const nodeHeight = node.height.targetValue ?? node.height.value ?? 0;

            // Calculate anchor point and dimensions from trim bounds (if available)
            // Trim bounds are normalized (0-1), scale them to node dimensions
            const trimBounds = this.state.heroProductTrimBounds;

            let anchorX, anchorY, productWidth, productHeight;

            if (trimBounds) {
              // Use trim bounds center as anchor
              anchorX = nodeX + (trimBounds.x + trimBounds.width / 2) * nodeWidth;
              anchorY = nodeY + (trimBounds.y + trimBounds.height / 2) * nodeHeight;
              productWidth = trimBounds.width * nodeWidth;
              productHeight = trimBounds.height * nodeHeight;
            } else {
              // Fallback to image center
              anchorX = nodeX + nodeWidth / 2;
              anchorY = nodeY + nodeHeight / 2;
              productWidth = undefined;
              productHeight = undefined;
            }

            return (
              <ProductAnnotations
                product={selectedProduct}
                anchorX={anchorX}
                anchorY={anchorY}
                productWidth={productWidth}
                productHeight={productHeight}
                canvasWidth={canvas.clientWidth}
                canvasHeight={canvas.clientHeight}
                viewportScale={viewport.getTargetScale()}
                viewportOffsetX={viewport.getTargetOffset().x}
                viewportOffsetY={viewport.getTargetOffset().y}
                forceConfig={this.state.devSettings.forceLabelsConfig}
              />
            );
          })()}
        </div>

        {/* Desktop: no side pane (owner, 2026-08-23). Its functions sit in
            the header (Ask AI, cart) and the breadcrumbs (back/reset). With
            no footer element mounted, handleResize leaves the canvas inset
            at 0 and the grid gets the full width. Phones keep the bottom bar. */}
        {this.isMobileLayout() && <div
          ref={this.footerRef}
          className={`pf-bottom-bar pf-footer-${this.state.footerPosition} ${this.state.mobileFooterExpanded ? 'expanded' : 'collapsed'}`}
          style={
            this.state.footerPosition === 'floating' && this.state.footerFloatingPosition
              ? {
                  '--footer-floating-x': `${this.state.footerFloatingPosition.x}px`,
                  '--footer-floating-y': `${this.state.footerFloatingPosition.y}px`,
                } as React.CSSProperties
              : undefined
          }
          onMouseDown={this.state.footerPosition === 'floating' ? this.handleFooterDragStart : undefined}
        >
          {/* Desktop: AI Search section */}
          <div className="pf-bottom-section pf-bottom-left pf-bottom-desktop-section">
            <button
              type="button"
              className="pf-ai-search-btn"
              onClick={() => this.setState({ isQuickSearchOpen: true })}
              title="Smart Search (F3)"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              Smart Search
            </button>
            {this.state.aiFilterProductIds.length > 0 && (
              <button type="button" className="pf-ai-clear-btn" onClick={this.clearAiFilter} title={this.ui.resetFilter}>
                {this.state.aiLastResultCount} Treffer &times;
              </button>
            )}
            {this.state.aiSearchHistory.length > 0 && (
              <div className="pf-ai-history">
                {this.state.aiSearchHistory.map((entry, idx) => (
                  <button
                    key={`ai-hist-${idx}`}
                    type="button"
                    className="pf-ai-history-item"
                    onClick={() => {
                      const ids = this.applyAiResult(entry.productIds);
                      this.setState({
                        aiFilterProductIds: ids,
                        aiLastResultCount: ids.length,
                      });
                    }}
                    title={`${entry.resultCount} Treffer`}
                  >
                    {entry.query}
                    <span className="pf-ai-history-count">{entry.resultCount}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pf-bottom-section pf-bottom-right pf-bottom-desktop-section">
            <label className="pf-bottom-label">Cart</label>
            <button
              type="button"
              onClick={() => this.setState({ cartPanelOpen: true })}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                background: cartItems.length > 0 ? 'rgba(63,185,80,0.15)' : 'rgba(255,255,255,0.05)',
                border: cartItems.length > 0 ? '1px solid rgba(63,185,80,0.3)' : '1px solid rgba(255,255,255,0.1)',
                color: '#fff', padding: '10px 16px', borderRadius: 8,
                cursor: 'pointer', fontFamily: 'inherit', fontSize: 13,
                width: '100%', justifyContent: 'space-between',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="9" cy="21" r="1"></circle>
                  <circle cx="20" cy="21" r="1"></circle>
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>
                </svg>
                {cartItems.length === 0 ? this.ui.cartEmpty : this.ui.positions(cartItems.length)}
              </span>
              {totalCartQuantity > 0 && (
                <span style={{
                  background: '#3fb950', color: '#fff', borderRadius: 12,
                  padding: '2px 8px', fontSize: 11, fontWeight: 700,
                }}>{totalCartQuantity}</span>
              )}
            </button>
          </div>

          {/* Desktop: RESET button (always visible) */}
          <div className="pf-bottom-section pf-bottom-right pf-bottom-desktop-section">
            <label className="pf-bottom-label">Reset</label>
            <button
              className="pf-reset-button"
              onClick={() => {
                // Navigate back one level in breadcrumbs
                if (pivotBreadcrumbs.length > 1) {
                  this.handleBreadcrumbClick(pivotBreadcrumbs.length - 2);
                } else {
                  this.resetToInitialView();
                }
              }}
              title={pivotBreadcrumbs.length > 1 ? `Zurück zu ${pivotBreadcrumbs[pivotBreadcrumbs.length - 2]}` : 'Reset to start view'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>
                <polyline points="9 22 9 12 15 12 15 22"></polyline>
              </svg>
              {pivotBreadcrumbs.length > 1
                ? `Zurück zu ${pivotBreadcrumbs[pivotBreadcrumbs.length - 2]}`
                : 'START'}
            </button>
          </div>

          {/* Mobile: Collapsed summary view */}
          {!this.state.mobileFooterExpanded && (
            <div className="pf-bottom-bar-collapsed">
              <div className="pf-bottom-collapsed-content">
                <div className="pf-bottom-collapsed-row">
                  <span className="pf-bottom-label">DIMENSIONS</span>
                </div>
                <div className="pf-bottom-collapsed-row">
                  <span className="pf-bottom-summary-text">
                    {getDimensionLabel(pivotDimension)}: {pivotBreadcrumbs[pivotBreadcrumbs.length - 1]}
                  </span>
                </div>
                {cartItems.length > 0 && (
                <div className="pf-bottom-collapsed-row">
                  <span className="pf-bottom-summary-text">Cart: {totalCartQuantity}</span>
                </div>
              )}
                {sortMode !== 'none' && (
                  <div className="pf-bottom-collapsed-row">
                    <span className="pf-bottom-summary-text">
                      Sort: {sortMode}
                    </span>
                  </div>
                )}
              </div>
              <button
                className="pf-bottom-toggle-btn"
                onClick={() => this.setState({ mobileFooterExpanded: true })}
                aria-label="Expand filters"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="18 15 12 9 6 15"></polyline>
                </svg>
              </button>
            </div>
          )}

          {/* Mobile: Expanded view with all filters */}
          {this.state.mobileFooterExpanded && (
            <>
              <div className="pf-bottom-bar-mobile-top">
                <span className="pf-bottom-label">DIMENSIONS</span>
                <button
                  className="pf-bottom-toggle-btn"
                  onClick={() => this.setState({ mobileFooterExpanded: false })}
                  aria-label="Collapse filters"
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9"></polyline>
                  </svg>
                </button>
              </div>

              <div className="pf-bottom-section pf-bottom-right pf-bottom-mobile-section">
                <label className="pf-bottom-label" htmlFor="pf-bottom-sort-mobile">SORT</label>
                <CustomSelect
                  value={sortMode}
                  onChange={(value) => this.setState({ sortMode: value as SortMode, selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false })}
                  options={[
                    { value: 'none', label: 'None' },
                    { value: 'name-asc', label: 'Name (A-Z)' },
                    { value: 'name-desc', label: 'Name (Z-A)' },
                    { value: 'price-asc', label: 'Price (Low-High)' },
                    { value: 'price-desc', label: 'Price (High-Low)' },
                    { value: 'weight-asc', label: 'Weight (Light-Heavy)' },
                    { value: 'weight-desc', label: 'Weight (Heavy-Light)' },
                    { value: 'color-asc', label: 'Color (A-Z)' },
                    { value: 'color-desc', label: 'Color (Z-A)' },
                  ]}
                />
              </div>

              <div className="pf-bottom-section pf-bottom-center pf-bottom-mobile-section">
                <div className="pf-bottom-dimensions">
                  {(layoutMode === 'pivot' || layoutMode === 'lanes') ? (
                    <div className="pf-bottom-dimension-row">
                      {pivotDimensions
                        .filter(dim => availableDimsNow.includes(dim))
                        .map(dim => (
                          <button
                            type="button"
                            key={dim}
                            className={`pf-pivot-chip ${dim === pivotDimension ? 'active' : ''}`}
                            onClick={() => this.handleDimensionClick(dim)}
                            aria-current={dim === pivotDimension}
                          >
                            {getDimensionLabel(dim)}
                          </button>
                        ))}
                    </div>
                  ) : (
                    <span className="pf-bottom-placeholder">Dimensions available in Pivot layout</span>
                  )}
                </div>
              </div>

              <div className="pf-bottom-section pf-bottom-left pf-bottom-mobile-section">
                <span className="pf-bottom-label">PATH</span>
                <div className="pf-bottom-crumbs">
                  {pivotBreadcrumbs.map((crumb, i) => (
                    <React.Fragment key={`${crumb}-${i}`}>
                      {i > 0 && <span className="pf-pivot-sep">›</span>}
                      <span
                        role="button"
                        tabIndex={i === pivotBreadcrumbs.length - 1 ? -1 : 0}
                        className={`pf-bottom-crumb ${i === pivotBreadcrumbs.length - 1 ? 'active' : ''}`}
                        onClick={() => this.handleBreadcrumbClick(i)}
                        onKeyDown={evt => {
                          if (evt.key === 'Enter' || evt.key === ' ') {
                            evt.preventDefault();
                            this.handleBreadcrumbClick(i);
                          }
                        }}
                      >
                        {uiGroupLabel(crumb, this.props.locale)}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="pf-bottom-section pf-bottom-right pf-bottom-mobile-section">
                <span className="pf-bottom-label">CART</span>
                {cartItems.length === 0 ? (
                  <div className="pf-cart-empty">Cart is empty</div>
                ) : (
                  <div className="pf-cart-list">
                    {cartItems.map((item) => (
                      <div key={`mobile-cart-${item.id}`} className="pf-cart-item">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} className="pf-cart-thumb" />
                        ) : (
                          <div className="pf-cart-thumb pf-cart-thumb-placeholder">?</div>
                        )}
                        <div className="pf-cart-item-info">
                          <div className="pf-cart-item-name">{item.name}</div>
                          {item.variantLabel && <div className="pf-cart-item-variant">{item.variantLabel}</div>}
                          <div className="pf-cart-item-bottom">
                            {item.priceText && <div className="pf-cart-item-price">{item.priceText}</div>}
                            <div className="pf-cart-qty">
                              <button type="button" onClick={() => this.handleCartItemQuantityChange(item.id, -1)} aria-label="Decrease quantity">
                                −
                              </button>
                              <span>{item.quantity}</span>
                              <button type="button" onClick={() => this.handleCartItemQuantityChange(item.id, 1)} aria-label="Increase quantity">
                                +
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>}

        {/* React Product Info Panel (fixed right side OR zoom-based V4 Dialog with Video) */}
        <AnimatePresence>
          {this.state.overlayMode === 'react' && selectedProduct && (() => {
            // Determine video based on product sport (MTB vs MX)
            const sportValue = this.getProductSport(selectedProduct).toLowerCase();
            const isMotocross = sportValue.includes('motocross') || sportValue.includes('mx') || sportValue.includes('moto');

            // Video IDs:
            // - Mountainbike (MTB): 6623
            // - Motocross (MX): 6629
            const videoStorageId = isMotocross ? 6629 : 6623;

            // Kein Stimmungsbild mehr hinter dem aufgeklappten Dialog: er liegt
            // gross und zentriert ueber der dunklen Abdeckung (owner
            // 2026-10-21). Vorher Kategorie-Banner bzw. Bildsuche links davon.
            // Stimmungsbild schon mit der Karte unsichtbar einhaengen: Suche und
            // Bild sind fertig, wenn "Mehr Details" aufgeht, und beide blenden
            // im selben Takt ein. Als eigenes, verschluesseltes Kind von
            // AnimatePresence blendet es beim Schliessen aus statt hart zu
            // verschwinden (owner 2026-10-20, Video 131627).
            return [
              <motion.div
                key="pf-hero-bg"
                // Eigene Ebene: beim Ausblenden (opacity < 1) entsteht ein
                // Stapelkontext; ohne z-index fiele das Bild unter Canvas und
                // Kopfleiste. Klicks gehen nur bei aktivem Hintergrund durch.
                style={{ position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none' }}
                initial={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: DIALOG_MORPH_SECONDS, ease: DIALOG_MORPH_EASE } }}
              >
                <HeroVideoBackground
                  storageId={videoStorageId}
                  showMedia={false}
                  backdropOpacity={1}
                  active={this.state.shouldShowV4Dialog}
                  onClose={() => this.setState({ shouldShowV4Dialog: false })}
                >
                  {null}
                </HeroVideoBackground>
              </motion.div>,
              <ProductOverlayModal
                key="pf-product-dialog"
                product={selectedProduct}
                heroDock={this.usesHeroDock() || this.isMobileLayout()}
                expanded={this.state.shouldShowV4Dialog}
                locale={this.props.locale}
                recommendations={this.recommendationPort}
                onCollapse={() => this.setState({ shouldShowV4Dialog: false })}
                onClose={this.handleProductDialogClose}
                onPositionChange={this.handleDialogPositionChange}
                onVariantChange={this.handleDialogVariantChange}
                onImageSelect={this.handleDialogImageSelect}
                isHiResReady={this.isHiResReady}
                getStageAnchor={this.getStageAnchor}
                getDockInset={this.getDockInset}
                onShowDetails={() => this.setState({ shouldShowV4Dialog: true })}
                onStepProduct={this.stepCardProduct}
                stepPosition={this.cardStepPosition()}
                colorOptions={this.colorOptionsFor(selectedProduct)}
                restockState={(() => {
                  const mine = this.state.restockRequests.filter(r => String(r.product_id) === String(selectedProduct.id) && !r.size);
                  return mine.find(r => r.status === 'open') ? 'open' : mine.find(r => r.status === 'fulfilled') ? 'fulfilled' : 'none';
                })()}
                isFavorite={this.state.favoriteIds.includes(String(selectedProduct.id))}
                onToggleFavorite={() => this.toggleFavorite(String(selectedProduct.id))}
                onToggleRestock={Number.isSafeInteger(Number(selectedProduct.id)) ? () => this.toggleRestock(Number(selectedProduct.id)) : undefined}
                onSiblingSelect={(pid) => {
                  const find = () => this.controller.getDisplayOrder().find(pr => String(pr.id) === String(pid));
                  let target = find();
                  // Farbe liegt nicht in dieser Ebene (z. B. ZEBRA red unter
                  // "Nicht lieferbar"): Ebene fuer Ebene zurueck, bis sie zu
                  // sehen ist. Vorher blieben Titel und Buehne beim vorigen
                  // Produkt stehen (owner 2026-10-23, media 132152).
                  let climbed = false;
                  while (!target && this.controller.canDrillUpPivot()) {
                    this.controller.drillUpPivot();
                    climbed = true;
                    target = find();
                  }
                  if (!target) return false;
                  if (!climbed) {
                    this.openProductDetails(target, { pushHistory: false, keepExpanded: true });
                    return true;
                  }
                  const open = target;
                  this.syncPivotUI();
                  // Nach dem Hochgehen erst die neue Buehne aufbauen lassen,
                  // sonst schloss die Ebenen-Aenderung die frisch geoeffnete Karte
                  window.setTimeout(() => this.openProductDetails(open, { pushHistory: false, keepExpanded: true }), 60);
                  return true;
                }}
                onBuy={this.handleProductBuy}
                cartLines={this.state.cartItems
                  .filter(item => String(item.productId) === String(selectedProduct.id))
                  .map(item => ({ color: item.color, sizes: item.sizes || {} }))}
                dealerPrices={this.state.b2bSession ? this.state.b2bPrices : undefined}
                dealerActive={!!this.state.b2bSession}
                dealerPricesPending={this.state.b2bPricesPending}
                hideDealerPrices={this.state.hideDealerPrices}
                shopFlags={this.state.b2bSession ? this.shopFlagsBySku() : undefined}
              />,
            ];
          })()}
        </AnimatePresence>

        {this.state.b2bMenuOpen && this.state.b2bSession && (
          <div className="pf-b2b-menu-backdrop" onClick={() => this.setState({ b2bMenuOpen: false })}>
            <div className="pf-b2b-menu" role="menu" onClick={e => e.stopPropagation()}>
              <div className="pf-b2b-menu-head">Kunde <strong>{this.state.b2bSession.customerNumber}</strong>{this.state.b2bSession.customerClass ? ` · ${this.state.b2bSession.customerClass}` : ''}</div>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.setState({ b2bMenuOpen: false, cartPanelOpen: true, b2bOrdersOpen: false, b2bShopView: null })}>{this.ui.orderOverview}</button>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.setState({ b2bMenuOpen: false, cartPanelOpen: true, b2bOrdersOpen: true, b2bShopView: null })}>{this.ui.myOrders}</button>
              <div className="pf-b2b-menu-sep">{this.shopUi.filterSection}</div>
              <button type="button" className="pf-b2b-menu-item" onClick={this.showInStock}>{this.shopUi.menuInStock}</button>
              <button type="button" className="pf-b2b-menu-item" disabled={!this.state.shopFlags} onClick={() => this.showFlagged('special')}>{this.shopUi.menuSpecial}</button>
              <button type="button" className="pf-b2b-menu-item" disabled={!this.state.shopFlags} onClick={() => this.showFlagged('new')}>{this.shopUi.menuNew}</button>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.openShopView('bundles')}>{this.shopUi.menuBundles}</button>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.openShopView('preorder')}>{this.shopUi.menuPreorder}</button>
              <div className="pf-b2b-menu-sep">{this.shopUi.accountSection}</div>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.openShopView('orders')}>{this.shopUi.menuOrders}</button>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.openShopView('invoices')}>{this.shopUi.menuInvoices}</button>
              <button type="button" className="pf-b2b-menu-item" onClick={() => this.openShopView('account')}>{this.shopUi.menuAccount}</button>
              <button type="button" className="pf-b2b-menu-item" role="menuitemcheckbox" aria-checked={this.state.hideDealerPrices} onClick={this.toggleHideDealerPrices}>{this.state.hideDealerPrices ? this.ui.showDealerPrices : this.ui.hideDealerPrices}</button>
              <button type="button" className="pf-b2b-menu-item pf-b2b-menu-danger" onClick={() => { this.setState({ b2bMenuOpen: false }); void this.handleB2BLogout(); }}>Abmelden</button>
            </div>
          </div>
        )}
        <B2BLoginDialog
          open={this.state.b2bLoginOpen && !this.state.b2bSession}
          customerNumber={this.state.b2bSession?.customerNumber ?? null}
          customerClass={this.state.b2bSession?.customerClass ?? null}
          loginPending={this.state.b2bLoginPending}
          loginError={this.state.b2bLoginError}
          testMode={!B2B_LIVE_ORDERS}
          onLogin={(c, pw) => { void this.handleB2BLogin(c, pw); }}
          onLogout={() => { void this.handleB2BLogout(); this.setState({ b2bLoginOpen: false }); }}
          onClose={() => this.setState({ b2bLoginOpen: false, b2bLoginError: null })}
          onOpenCart={() => this.setState({ cartPanelOpen: true })}
        />
        
        {/* Product hover tooltip removed */}

        <DeveloperOverlay
          settings={this.state.devSettings}
          onSettingsChange={this.handleDevSettingsChange}
          productCount={this.state.filteredProducts.length}
          fps={this.state.fps}
          zoom={this.state.zoom}
          drawTimeMs={this.controller.getRenderer()?.drawTimeMs ?? 0}
          visibleCount={this.controller.getRenderer()?.visibleCount ?? 0}
          culledCount={this.controller.getRenderer()?.culledCount ?? 0}
          productLimit={this.state.productLimit ?? 5000}
          onProductLimitChange={(limit) => {
            this.setState({ productLimit: limit });
            this.controller.setProductLimit(limit);
          }}
        />

        {/* Meine Outfits: Seitenfenster mit den gespeicherten KI-Outfits */}
        {this.state.savedOutfitsOpen && (
          <aside className="pf-saved-panel" aria-label={this.ui.mySelection}>
            <div className="pf-saved-head">
              <h2>{this.ui.mySelection}</h2>
              <button type="button" className="pf-saved-close" onClick={() => this.setState({ savedOutfitsOpen: false })} aria-label={this.ui.close}>×</button>
            </div>
            <p className="pf-saved-owner">{this.state.b2bSession ? `Händlerkonto ${this.state.b2bSession.customerNumber}` : 'In diesem Browser gespeichert'}</p>
            {(() => {
              const byId = new Map(this.controller.getCatalogAllProducts().map(p => [String(p.id), p]));
              const liked = this.state.favoriteIds.map(id => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
              return (
                <section className="pf-saved-section">
                  <div className="pf-saved-subhead">
                    <h3>Lieblingsprodukte <span>{liked.length}</span></h3>
                    {liked.length > 0 && <button type="button" className="pf-saved-showall" onClick={this.showFavorites}>{this.ui.showAll}</button>}
                  </div>
                  {liked.length === 0 ? (
                    <p className="pf-saved-empty">{this.ui.favoritesEmpty}</p>
                  ) : (
                    <div className="pf-fav-grid">
                      {liked.map(p => (
                        <div key={p.id} className="pf-saved-card">
                          <button type="button" className="pf-saved-open pf-fav-open" title={p.name} onClick={() => this.openFavorite(p)}>
                            {p.primaryImage?.storage_id
                              ? <img src={buildMediaUrl({ storageId: p.primaryImage.storage_id, width: 300, quality: 80, trim: true })} alt={p.name} loading="lazy" />
                              : <span className="pf-fav-noimg" />}
                            <span className="pf-saved-meta"><span className="pf-saved-query">{p.name}</span></span>
                          </button>
                          <button type="button" className="pf-saved-delete" onClick={() => this.toggleFavorite(String(p.id))} aria-label={this.ui.removeFavorite} title={this.ui.remove}>×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })()}
            <div className="pf-saved-subhead"><h3>{this.ui.outfits} <span>{this.state.savedOutfits.length}</span></h3></div>
            {this.state.savedOutfits.length === 0 ? (
              <p className="pf-saved-empty">{this.ui.outfitsEmpty}</p>
            ) : (
              <div className="pf-saved-grid">
                {this.state.savedOutfits.map(entry => (
                  <div key={entry.hash} className="pf-saved-card">
                    <button type="button" className="pf-saved-open" onClick={() => this.openSavedOutfit(entry)} title={this.ui.openOutfit}>
                      <img src={outfitImageUrl(entry.hash)} alt={entry.query || this.ui.aiOutfit} loading="lazy" className={entry.background === 'studio' ? '' : 'transparent'} />
                      <span className="pf-saved-meta">
                        <span className="pf-saved-query">{entry.query || this.ui.aiOutfit}</span>
                        <span className="pf-saved-date">{entry.created_at ? new Date(entry.created_at).toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span>
                      </span>
                    </button>
                    <button type="button" className="pf-saved-delete" onClick={() => this.deleteSavedOutfit(entry.hash)} aria-label={this.ui.deleteOutfit} title={this.ui.delete}>×</button>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
        {/* Smart Search im Hintergrund: animierte Pille, Ergebnis auf Klick */}
        {this.state.smartJob && (() => {
          const job = this.state.smartJob!;
          const short = job.query.length > 38 ? `${job.query.slice(0, 36)}…` : job.query;
          const count = job.productIds?.length ?? 0;
          return (
            <div className={`pf-smart-pill ${job.status}`} role="status" aria-live="polite">
              <span className="pf-smart-pill-icon" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>
              </span>
              {job.status === 'running' && <span>Smart Search: »{short}« läuft …</span>}
              {job.status === 'done' && (
                <button type="button" className="pf-smart-pill-action" onClick={this.applySmartJob}>
                  {this.ui.hitsFor(count, short)}
                </button>
              )}
              {job.status === 'error' && <span>Smart Search: {job.message}</span>}
              <button type="button" className="pf-smart-pill-close" onClick={this.dismissSmartJob} aria-label={job.status === 'running' ? this.ui.cancelSearch : this.ui.close} title={job.status === 'running' ? this.ui.cancelSearch : this.ui.close}>×</button>
            </div>
          );
        })()}
        {/* Outfit-Bild der Smart Search: erst der Stapel mit Hinweis, dann das
            KI-Bild ueber der Buehne; umschaltbar zurueck auf die Produkte. */}
        {this.state.outfitImage && this.controller.isOutfitActive() && (() => {
          const outfit = this.state.outfitImage!;
          const pill: React.CSSProperties = { position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 60, padding: '7px 14px', borderRadius: 999, background: 'rgb(var(--c-drawer) / 0.88)', color: 'rgb(var(--c-ink))', font: '600 12px system-ui, sans-serif', border: '1px solid rgb(var(--c-ink) / 0.18)', cursor: 'default' };
          const transparent = this.state.outfitBackground === 'transparent';
          // Geteilter Pillen-Knopf (owner 2026-10-23, media 132130): links die
          // Aktion, Trennstrich, rechts Zahnrad mit den Einstellungen
          const splitPill = (label: string, onMain: () => void, primary: boolean) => (
            <div className={`pf-split-pill ${primary ? 'primary' : ''}`}>
              <button type="button" className="pf-split-pill-main" onClick={onMain}>{label}</button>
              <span className="pf-split-pill-divider" aria-hidden="true" />
              <button type="button" className="pf-split-pill-gear" aria-label="Einstellungen KI-Bild" title="Einstellungen KI-Bild"
                aria-expanded={this.state.outfitSettingsOpen}
                onClick={() => this.setState(prev => ({ outfitSettingsOpen: !prev.outfitSettingsOpen }))}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
              </button>
              {this.state.outfitSettingsOpen && (
                <div className="pf-split-pill-menu" role="menu">
                  <div className="pf-split-pill-menu-title">Hintergrund</div>
                  {([['transparent', 'Transparent (freigestellt)'], ['studio', 'Studio-Hintergrund']] as const).map(([value, text]) => (
                    <button key={value} type="button" role="menuitemradio" aria-checked={this.state.outfitBackground === value}
                      className={`pf-split-pill-option ${this.state.outfitBackground === value ? 'active' : ''}`}
                      onClick={() => { this.setState({ outfitSettingsOpen: false }); if (this.state.outfitBackground !== value) this.setOutfitBackground(value); }}>
                      {this.state.outfitBackground === value && <><Icon name="check" />{' '}</>}{text}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
          if (outfit.status === 'idle' || outfit.status === 'failed') {
            return (
              <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 60 }}>
                {splitPill(outfit.status === 'failed' ? this.ui.aiImageFailed : this.ui.showGearWithAi, this.requestCurrentOutfitImage, true)}
              </div>
            );
          }
          if (outfit.status === 'pending') {
            return <div className="pf-outfit-pending" style={pill}>{this.ui.aiImagePending}</div>;
          }
          if (outfit.status !== 'done' || !outfit.url) return null;
          if (!outfit.show) {
            return (
              <button type="button" className="pf-outfit-toggle" style={{ ...pill, cursor: 'pointer' }}
                onClick={() => this.setState({ outfitImage: { ...outfit, show: true } })}>
                KI-Bild des Outfits ansehen
              </button>
            );
          }
          return (
            <div className="pf-outfit-image" style={{ position: 'fixed', top: 48, left: 0, right: 0, bottom: 0, zIndex: 55, background: transparent ? 'rgb(var(--c-photo-soft))' : 'rgb(var(--c-well))', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
              <div style={{ position: 'relative', height: '100%', display: 'flex', alignItems: 'center' }}>
                <img src={outfit.url} alt="KI-Visualisierung des Outfits" style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain', borderRadius: 10 }} />
                <div style={{ position: 'absolute', left: 12, top: 12, padding: '5px 10px', borderRadius: 6, background: 'rgba(0,0,0,0.6)', color: '#fff', font: '600 11px system-ui, sans-serif' }}>
                  KI-Visualisierung · Logos und Details können vom Produkt abweichen
                </div>
              </div>
              <div style={{ position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)' }}>
                {splitPill(this.ui.showProducts, () => this.setState({ outfitImage: { ...outfit, show: false }, outfitSettingsOpen: false }), false)}
              </div>
            </div>
          );
        })()}
        {/* Nur auf Wunsch (Header-Icon, Ctrl+Shift+V, ?voice=1) — die alte
            Demo-Route blendete die Karte ungefragt ein (owner 2026-08-27,
            media 120886). realtimeDemoEnabled bleibt als Flag, mountet aber
            nichts mehr von selbst. */}
        {this.state.realtimeShortcutEnabled && (
          <ProductFinderRealtimeSurface
            finderController={this.controller}
            autoStart={this.state.realtimeShortcutEnabled}
            onClosed={() => this.setState({ realtimeShortcutEnabled: false })}
            onSelectionProjected={this.handleRealtimeSelectionProjected}
            uiTools={this.realtimeUiTools}
            focusedProductId={selectedProduct
              && Number.isSafeInteger(Number(selectedProduct.id))
              && Number(selectedProduct.id) > 0
              ? Number(selectedProduct.id)
              : null}
            selectedVariant={this.getRealtimeSelectedVariant()}
            cart={this.getRealtimeCartContext()}
            context={{
              brand: this.props.brand,
              brand_open: resolveBrandOpenMintFlag(this.props.brand),
              language: this.props.locale,
              collection_year: this.props.catalogYear,
              model: resolveVoiceModel(),
              finder_ui_tools: true,
              entry_selection: this.props.entrySelection
                ? {
                    sport_id: this.props.entrySelection.sportId,
                    category_id: this.props.entrySelection.categoryId,
                  }
                : null,
            }}
          />
        )}

        {/* Cart Panel — Slide-in from right, optional fullscreen overlay */}
        {cartFullOverlay && cartPanelOpen && (
          <SlidePanelBackdrop
            open={cartPanelOpen}
            onClick={() => this.setState({ cartPanelOpen: false, cartFullOverlay: false })}
          />
        )}
        <SlidePanel
          open={cartPanelOpen}
          width={this.isMobileLayout() ? '100vw' : (cartFullOverlay ? '90vw' : '60vw')}
          side="right"
        >
          <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, minHeight: 0 }}>
              {this.state.b2bShopView && this.state.b2bSession ? (
                <B2BShopPanel
                  session={this.state.b2bSession}
                  locale={this.props.locale}
                  view={this.state.b2bShopView}
                  hideDealerPrices={this.state.hideDealerPrices}
                  preorderMode={this.state.preorderMode}
                  onChangeView={view => this.setState({ b2bShopView: view })}
                  onShowProducts={this.applyIdFilter}
                  onOpenProduct={this.openProductById}
                  onAddBundle={this.handleAddBundle}
                  onStartPreorder={() => this.setState({ preorderMode: true })}
                  onClose={() => this.setState({ cartPanelOpen: false, cartFullOverlay: false, b2bShopView: null })}
                />
              ) : this.state.b2bOrdersOpen && this.state.b2bSession ? (
                <B2BOrdersPanel
                  customerNumber={this.state.b2bSession.customerNumber}
                  orders={this.state.b2bOrders}
                  loading={this.state.b2bOrdersLoading}
                  error={this.state.b2bOrdersError}
                  onRefresh={this.loadB2BOrders}
                  onOpenCart={() => this.setState({ b2bOrdersOpen: false })}
                  onClose={() => this.setState({ cartPanelOpen: false, cartFullOverlay: false, b2bOrdersOpen: false })}
                />
              ) : (
              <CartView
                items={this.toCartViewItems()}
                onSetQuantity={this.handleCartSetQuantity}
                onChangeColor={this.handleCartChangeColor}
                onRemoveItem={this.handleCartRemoveItem}
                onSearchProducts={this.handleCartSearchProducts}
                onAddProduct={this.handleCartAddProduct}
                onUploadB2B={this.handleCartUploadB2B}
                orderSubmitting={this.state.orderSubmitting}
                orderResult={this.state.orderResult}
                orderError={this.state.orderError}
                onDismissOrderStatus={() => this.setState({ orderResult: null, orderError: null })}
                onClose={() => this.setState({ cartPanelOpen: false, cartFullOverlay: false })}
                b2b={this.buildCartB2BState()}
              />
              )}
            </div>
          </div>
        </SlidePanel>
      </div>
    );
  }

  /**
   * Push a new history state for back button navigation
   */
  private pushHistoryState(state: { type: string; [key: string]: any }) {
    history.pushState({ ...(history.state ?? {}), ...state }, '', window.location.href);
  }

  /**
   * Get storage ID from product media
   */
  private getProductStorageId(product: Product): number | null {
    const media = product.media || [];
    const heroMedia = media.find((m) => m.type === 'hero') || media[0];
    return (heroMedia as any)?.storage_id || null;
  }

  private getProductSport(product?: Product | null): string {
    if (!product) return '';
    const attributes = product.attributes || {};
    const sportAttr = attributes['sport'];
    const taxonomyAttr = attributes['taxonomy_sport'];
    const attributeValue = [sportAttr, taxonomyAttr]
      .map((attr) => (typeof attr?.value === 'string' ? attr.value.trim() : ''))
      .find((val) => Boolean(val));
    if (attributeValue) {
      return attributeValue;
    }

    const rawTaxonomy = (product as any)?.derived_taxonomy || product.raw?.derived_taxonomy;
    if (rawTaxonomy?.sport && typeof rawTaxonomy.sport === 'string') {
      return rawTaxonomy.sport.trim();
    }

    const meta = (product.meta || {}) as Record<string, unknown>;
    const metaSport = typeof meta?.sport === 'string' ? meta.sport : undefined;
    const metaSource = typeof meta?.source === 'string' ? meta.source : undefined;
    return (metaSport || metaSource || '').toString().trim();
  }

  private getSportBadge(product?: Product | null): string {
    const sportValue = this.getProductSport(product).toLowerCase();
    if (!sportValue) return '';
    if (sportValue.includes('motocross') || sportValue.includes('mx') || sportValue.includes('moto')) {
      return 'MX';
    }
    if (sportValue.includes('mountain') || sportValue.includes('bike') || sportValue.includes('mtb')) {
      return 'MTB';
    }
    return sportValue.toUpperCase();
  }

  /**
   * Serien-Stufe (Sonja Goldmann / owner 2026-09-22): nach der Kategorie
   * eine Banner-Auswahl der Serien (MX Helme → 1SRS · 2SRS · 3SRS …).
   * Die Serien sind die erste Gruppierungsebene des Finders, wenn die
   * Kategorie mit product_line beginnt — die Stufe ist also nur die
   * Banner-Darstellung der Wurzelebene. Sie steht, solange der Finder auf
   * dieser Ebene ist: Zurück aus einer Serie (Browser, Pfeil, Esc) bringt
   * sie wieder. Keine Stufe, wenn es nichts zu wählen gibt (weniger als
   * zwei Serien oder jede Serie nur ein Produkt) oder eine Suche läuft.
   */
  private getSeriesGate(): { entries: SeriesGateEntry[]; total: number } | null {
    if (this.state.seriesGateDismissed) return null;
    if (!resolveCatalogFlow().gates.includes('series')) return null;
    const selection = this.props.entrySelection;
    if (!selection?.categoryId) return null;
    const category = (CATALOG_ENTRY_CONFIG.categoriesBySport[selection.sportId] ?? [])
      .find(item => item.id === selection.categoryId);
    if (category?.grouping?.[0] !== 'product_line') return null;
    if (this.state.pivotBreadcrumbs.length > 1) return null;
    if (this.state.aiFilterProductIds.length > 0 || this.state.searchFilterTerm || this.controller.isGlobalSearchActive()) return null;
    const buckets = this.controller.getCurrentBuckets().filter((b: any) => !b.isUnknown);
    if (buckets.length < 2 || !buckets.some((b: any) => b.objectIds.length > 1)) return null;
    const byId = new Map(this.controller.getAllProducts().map(p => [String(p.id), p]));
    const entries = buckets.map((bucket: any) => {
      const products = bucket.objectIds.map((id: string) => byId.get(id)).filter(Boolean) as Product[];
      const withImage = products.filter(p => p.primaryImage?.storage_id);
      return {
        label: String(bucket.label),
        count: bucket.objectIds.length,
        imageUrls: [...new Set(withImage.slice(0, 4).map(p => p.fullImageUrl))],
      };
    });
    return { entries, total: entries.reduce((sum, item) => sum + item.count, 0) };
  }

  private handleSeriesSelect = (label: string) => {
    this.setState({ selectedProduct: null, selectedVariant: null, dialogPosition: null, shouldShowV4Dialog: false });
    this.controller.drillDownPivot(label);
    this.syncPivotUI();
  };

  /**
   * Browser back = one step back in the trail. Exactly ONE owner per
   * concern: the controller reconciles the pivot depth via its own
   * popstate handler, the catalog gates re-read the URL query, and this
   * handler only closes an open product dialog. It used to drill up on
   * its own ON TOP of the controller handler - every back jumped two
   * levels (owner 2026-08-24).
   */
  private handlePopState = (event: PopStateEvent) => {
    const state = event.state;

    if (!state) {
      // Leaving the app entirely - keep the user in the catalog.
      this.pushHistoryState({ type: 'initial', breadcrumbs: this.state.pivotBreadcrumbs });
      return;
    }

    if (this.state.selectedProduct && state.type !== 'productSelect') {
      this.handleProductDialogClose();
    }
  };
}
