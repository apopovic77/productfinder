import type { Product } from '../types/Product';
import { BRAND_BANNERS, CATALOG_ENTRY_CONFIG, resolveCatalogFlow, resolveCategoryPresentation } from '../config/CatalogEntryConfig';
import { type TaxonomyNode, MULTI_VALUE_KEYS, getProductValue } from '../gpane/types';
import { ProductLayoutAccessors } from '../layout/Accessors';
import { WeightScalePolicy } from '../layout/ScalePolicy';
import { SimpleLayouter, type SimpleLayoutConfig } from '../layout/SimpleLayouter';
import { PivotLayouter, type PivotConfig, type Orientation } from '../layout/PivotLayouter';
import { PivotGroup } from '../layout/PivotGroup';
import { ShelfLayoutStrategy } from '../layout/ShelfLayoutStrategy';
import { LayoutEngine } from '../layout/LayoutEngine';
// deep imports: the package barrel re-exports three-dependent types (Vector3/Color)
import { Vector2 } from 'arkturian-typescript-utils/dist/types/Vector2';
import { GpanePivotService, type GroupDimension, type PriceBucketConfig } from '../gpane/GpanePivotService';
import { ONEAL_TAXONOMY } from '../gpane';

/**
 * Einstiegsbaum des Finders (owner 2026-10-21, media 131712):
 *  - Gesperrte Sportarten (MTB "Coming Soon") fehlen. Die Kollektion 2028
 *    hat kein eigenes MTB-Sortiment; was dort erschien, waren Moto-Artikel,
 *    die in LIUS auch fuer Fahrrad gelten (Sport MX+MTB).
 *  - Im Vollmodus ("Alle Produkte", alle Marken) kommen zuerst die Marken,
 *    darunter der Sport-Baum. Leere Knoten blendet die Engine aus.
 */
/** Ab so vielen Produkten zeigt eine Ebene ohne Gruppen zuerst eine Uebersicht. */
const FLAT_OVERVIEW_MIN = 3;

function catalogTaxonomy(): TaxonomyNode[] {
  const locked = new Set(CATALOG_ENTRY_CONFIG.sports.filter(s => !s.enabled).map(s => s.id));
  const sports = pruneLockedSports(ONEAL_TAXONOMY, locked);
  if (resolveCatalogFlow().gates.length > 0) return sports;
  return Object.keys(BRAND_BANNERS).map(brand => ({
    label: brand,
    slug: brand.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    match: (p: Product) => p.brand === brand,
    children: sports,
  }));
}
/**
 * Gesperrte Sportarten auch in Unterknoten weglassen ('Kinder MTB',
 * 'Frauen MTB'). Bleibt danach nur ein Kind, entfaellt die Zwischenstufe:
 * 'Kinder' zeigt direkt Helme, Brillen, Kleidung ... statt einer einzigen
 * Kachel 'Kinder MX' (owner 2026-10-21, media 131770).
 */
function pruneLockedSports(nodes: TaxonomyNode[], locked: Set<string>): TaxonomyNode[] {
  const isLocked = (slug: string) => [...locked].some(id => slug === id || slug.endsWith(`-${id}`));
  return nodes
    .filter(node => !isLocked(node.slug))
    .map(node => {
      if (!node.children?.length) return node;
      let children = pruneLockedSports(node.children, locked);
      while (children.length === 1 && children[0].children?.length) children = children[0].children;
      return { ...node, children };
    });
}

// Legacy import kept for type compatibility
import type { PriceBucketMode } from '../types/pivot';
import { HeroLayouter } from '../layout/HeroLayouter';
import type { PivotAnalysisResult, PivotDimensionDefinition } from './PivotDimensionAnalyzer';
import { ACTIVE_PIVOT_PROFILE } from '../config/pivot';
import { PosterLayouter, type PosterRowDefinition } from '../layout/PosterLayouter';
import type { PosterLayoutConfig } from '../layout/PosterLayouter';
import { LaneLayouter } from '../layout/LaneLayouter';
import type { LayoutNode } from '../layout/LayoutNode';
import { OutfitLayouter, outfitSlotFrom, OUTFIT_SLOTS } from '../layout/OutfitLayouter';
import { MIRROR_SUFFIX } from '../render/CanvasRenderer';
import { CANVAS_PADDING_CONFIG } from '../config/CanvasPaddingConfig';
import { AVAILABILITY_LABELS } from '../data/ProductRepository';

/** Trenner in Knoten-ids von Produkt-Kopien (Produkt in mehreren Gruppen). */
export const COPY_SEP = '@@';
MULTI_VALUE_KEYS.add('size');

export type LayoutMode = 'grid' | 'masonry' | 'compact' | 'large' | 'pivot' | 'poster' | 'lanes';

const PIVOT_PROFILE = ACTIVE_PIVOT_PROFILE;

const createOrderMap = (items: readonly string[] = []): Map<string, number> =>
  new Map(items.map((label, index) => [label, index] as [string, number]));

export class LayoutService {
  private mode: LayoutMode = 'pivot'; // Start with pivot layout!
  private engine: LayoutEngine<Product>;
  private layouter: SimpleLayouter<Product> | PivotLayouter<Product> | HeroLayouter<Product> | PosterLayouter<Product> | LaneLayouter<Product> | OutfitLayouter<Product>;
  private heroLayouter: HeroLayouter<Product> | null = null;
  private access = new ProductLayoutAccessors();
  private scalePolicy = new WeightScalePolicy();
  
  // GPANE pivot service (replaces PivotDrillDownService)
  private drillDownService: GpanePivotService;
  private entryTitle = '';
  private pivotGroups: PivotGroup[] = [];
  private pivotConfig: PivotConfig<Product>;
  private animationDuration = 0.4;
  private priceBucketConfig: PriceBucketConfig = { mode: 'static', bucketCount: 5 };
  private lastKnownPositions = new Map<string, { x: number; y: number; w: number; h: number }>();
  private dimensionOrders = new Map<GroupDimension, Map<string, number>>();
  private displayOrderIds: string[] = [];
  private nodeToGroup = new Map<string, string>();
  private pivotModel: PivotAnalysisResult | null = null;
  private previousPivotDimension: GroupDimension | null = null;
  private readonly posterRows: PosterRowDefinition[] = [
    {
      key: 'poster_apparel',
      label: 'TRAIL & ENDURO PANTS · JERSEYS · JACKETS',
      height: 150,
    },
    {
      key: 'poster_shoes',
      label: 'PINNED SHOES · ELEMENT SHOES · CASUAL FOOTWEAR',
      height: 130,
    },
    {
      key: 'poster_gloves',
      label: 'GLOVES · PALM SAVER · WINTER & ELITE',
      height: 130,
    },
    {
      key: 'poster_protectors',
      label: 'PROTECTIVE GEAR · JACKETS · SLEEVES · PADS',
      height: 160,
    },
    {
      key: 'poster_accessories',
      label: 'SOCKS · BAGS · LIFESTYLE ACCESSORIES',
      height: 130,
    },
    {
      key: 'poster_goggles',
      label: 'GOGGLES · LENSES · ACCESSORIES',
      height: 120,
    },
  ];

  private static readonly PRESENTATION_ORDER = createOrderMap(PIVOT_PROFILE.presentationCategoryOrder);

  constructor() {
    // Initialize GPANE-backed pivot service with O'Neal taxonomy
    this.drillDownService = new GpanePivotService({
      maxBuckets: 12,
      minCoverage: 0.5,
      scoring: { coverage: 0.25, diversity: 0.25, informationGain: 0.20, usability: 0.15, redundancy: 0.10, history: 0.05, fragmentation: 0.05 },
      overrides: {
        variant_colors: { hidden: true },
        variant_sizes: { hidden: true },
        // Count dimensions group by HOW MANY colours/sizes/variants a product
        // has (1, 2, 3 … 15). Never a buying question; they surfaced on level
        // two for gloves, gear and street helmets (pivot-tree audit 2026-08-23).
        family_size: { hidden: true },
        color_variant_count: { hidden: true },
        variant_count: { hidden: true },
        size_count: { hidden: true },
        has_image: { hidden: true },
        product_code: { hidden: true },
        family_name: { hidden: true },
        // Model names are categories, not prose. Auto-detected as text they
        // were bucketed by first word: "3SRS Helmet VISION" collapsed into
        // "3SRS" — one group for 65 designs, a wasted click (audit 2026-08-23).
        // Eine Dimension fuer Serie und Modell (owner 2026-10-23): im Menue
        // heisst auch das Modell "Produktlinie"; engine.selectableDimensions
        // zeigt es nur, wo nach Serie nichts mehr zu teilen ist.
        design_group: { label: 'Produktlinie', dataType: 'categorical' },
        // Flow-Varianten ohne Marken-Gate laden alle Marken — dann ist
        // Marke eine reguläre Pivot-Dimension (owner 2026-08-25).
        brand: { label: 'Marke', dataType: 'categorical' },
        product_line: { label: 'Produktlinie', dataType: 'categorical' },
        color_base: { label: 'Farbe', dataType: 'categorical' },
        garment_type: { label: 'Typ', dataType: 'categorical' },
        // Farbton (voller Farbname) neben Farbe war doppelt (owner 2026-10-23)
        color_name: { hidden: true },
        // Groessentyp (Helmgroessen, Konfektionsgroessen ...) teilt wie der
        // Produkttyp ein und sagt Haendlern nichts Eigenes (owner 2026-10-23)
        size_type: { hidden: true },
        // Eine Kategorie statt dreier gleicher (owner 2026-10-23): Produkttyp
        // heisst jetzt Produktkategorie; die gleichlautende
        // presentation_category und die englische LIUS-Kategorie entfallen
        product_type: { label: 'Produktkategorie', dataType: 'categorical' },
        presentation_category: { hidden: true },
        category_primary: { hidden: true },
        is_spare: { label: 'Ersatzteil' },
        model_year: { label: 'Jahrgang', dataType: 'numeric_discrete' },
        // Lieferbarkeit als waehlbare Gruppierung (owner 2026-10-21). Niedrige
        // Prioritaet: die Engine nimmt sie nicht von selbst, aber sie steht im
        // Menue, sobald sie die Ebene teilt.
        // Groesse als Mehrfach-Dimension: jeder Helm in jeder seiner Groessen
        size: { label: 'Größe', dataType: 'multi_value', strategy: 'multi_expansion', priority: 0.04, listOrder: true, bucketCount: 24 },
        availability: { label: 'Verfügbarkeit', dataType: 'categorical', strategy: 'identity', priority: 0.05, customBuckets: [...AVAILABILITY_LABELS] },
      },
      hierarchies: [{
        name: 'Product Hierarchy',
        levels: ['presentation_category', 'product_line', 'design_group'],
        bonusPerLevel: 0.3,
        strictOrder: false,
      }],
      domain: 'oneal',
      taxonomy: catalogTaxonomy(),
      heroThreshold: 15,
    });

    this.pivotConfig = this.createDefaultPivotConfig();
    this.layouter = this.createLayouter(this.mode);
    this.engine = new LayoutEngine<Product>(this.layouter);
    this.drillDownService.setPriceBucketConfig(this.priceBucketConfig);

    const presentationOrder = new Map<string, number>(LayoutService.PRESENTATION_ORDER ?? []);
    this.dimensionOrders.set('category:presentation', presentationOrder);
    this.drillDownService.setDimensionOrder('category:presentation', presentationOrder);

    const familyOrder = new Map<string, number>();
    this.dimensionOrders.set('attribute:product_family', familyOrder);
    this.drillDownService.setDimensionOrder('attribute:product_family', familyOrder);

    this.applyAnimationDuration();
  }

  private createLayouter(mode: LayoutMode): SimpleLayouter<Product> | PivotLayouter<Product> | PosterLayouter<Product> | LaneLayouter<Product> {
    if (mode === 'pivot') {
      // Ensure dynamic group key stays in sync with drill-down dimension
      this.pivotConfig = {
        ...this.pivotConfig,
        groupKey: (p: Product) => this.drillDownService.getGroupKey(p),
      nodeGroupKey: (n: LayoutNode<Product>) => this.nodeGroupKey(n),
        groupSort: (a: string, b: string) => {
          const comparator = this.drillDownService.getGroupComparator();
          return comparator(a, b);
        },
        access: this.access,
        scale: this.scalePolicy
      };
      return new PivotLayouter<Product>(this.pivotConfig);
    }
    if (mode === 'lanes') {
      return new LaneLayouter<Product>({
        groupKey: (p: Product) => this.drillDownService.getGroupKey(p),
      nodeGroupKey: (n: LayoutNode<Product>) => this.nodeGroupKey(n),
        groupSort: (a: string, b: string) => {
          const comparator = this.drillDownService.getGroupComparator();
          return comparator(a, b);
        },
        subGroupKey: (p: Product) => (p.raw as any)?.design_group || p.name,
        itemSort: (a: Product, b: Product) => {
          const ga = (a.raw as any)?.design_group || a.name;
          const gb = (b.raw as any)?.design_group || b.name;
          return ga.localeCompare(gb);
        },
      });
    }
    if (mode === 'poster') {
      return this.createPosterLayouter();
    }

    // Grid/Masonry layouts
    const config = this.createGridConfig(mode);
    return new SimpleLayouter<Product>(config);
  }
  
  private createDefaultPivotConfig(): PivotConfig<Product> {
    return {
      orientation: 'columns',
      flow: 'ltr',
      groupKey: (p: Product) => this.drillDownService.getGroupKey(p),
      nodeGroupKey: (n: LayoutNode<Product>) => this.nodeGroupKey(n),
      groupSort: (a: string, b: string) => {
        const comparator = this.drillDownService.getGroupComparator();
        return comparator(a, b);
      },
      frameGap: CANVAS_PADDING_CONFIG.frameGap,
      framePadding: CANVAS_PADDING_CONFIG.paddingLeft,
      framePaddingTop: CANVAS_PADDING_CONFIG.paddingTop,
      framePaddingRight: CANVAS_PADDING_CONFIG.paddingRight,
      framePaddingBottom: CANVAS_PADDING_CONFIG.paddingBottom,
      framePaddingLeft: CANVAS_PADDING_CONFIG.paddingLeft,
      itemGap: CANVAS_PADDING_CONFIG.itemGap,
      rowBaseHeight: 150,
      minCellSize: 80,
      maxCellSize: 220,
      smallGroupThreshold: 8,
      innerLayoutType: 'shelf',
      access: this.access,
      scale: this.scalePolicy,
      onGroupLayout: (_group, nodes) => {
        for (const node of nodes) {
          this.nodeToGroup.set(node.id, _group);
          this.displayOrderIds.push(node.id);
        }
      }
    };
  }

  private createPosterLayouter(): PosterLayouter<Product> {
    const config: PosterLayoutConfig<Product> = {
      rows: this.posterRows,
      margin: 48,
      columnGap: 18,
      rowGap: 36,
      groupKey: (product) => this.drillDownService.getGroupKey(product),
    };
    return new PosterLayouter<Product>(config);
  }

  private createHeroLayouter(): HeroLayouter<Product> {
    const desktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    return new HeroLayouter<Product>({
      // Desktop: wide gap so the neighbour peeks in at the edge (as in the
      // design) instead of sitting under the docked card. Phone: tight.
      spacing: desktop ? 360 : 100,
      targetHeightRatio: 0.8,
      // Desktop: the dark product card docks on the right (340 px + 96 px
      // margin); the hero stays in the left ~58 % so it never sits under it.
      maxWidthRatio: desktop ? 0.42 : undefined,
      minHeight: this.pivotConfig.minCellSize ?? 120,
      horizontalPadding: this.pivotConfig.framePadding ?? 40,
      nodeGroupKey: node => this.nodeGroupKey(node),
      onLayout: nodes => {
        this.displayOrderIds = [];
        this.nodeToGroup.clear();
        for (const node of nodes) {
          this.displayOrderIds.push(node.id);
          this.nodeToGroup.set(node.id, this.nodeGroupKey(node));
        }
      }
    });
  }
  
  private updatePivotConfigFromGrid(gridConfig: { spacing: number; margin: number; minCellSize: number; maxCellSize: number }) {
    const padding = Math.max(0, Math.round(gridConfig.margin));
    const gap = Math.max(0, Math.round(gridConfig.spacing));
    const minCell = Math.max(5, Math.round(gridConfig.minCellSize));
    const maxCell = Math.max(minCell, Math.round(gridConfig.maxCellSize));

    this.pivotConfig = {
      ...this.pivotConfig,
      frameGap: padding,
      framePadding: Math.max(10, Math.floor(padding * 0.75)),
      itemGap: gap,
      rowBaseHeight: minCell,
      minCellSize: minCell,
      maxCellSize: maxCell,
      groupKey: (p: Product) => this.drillDownService.getGroupKey(p),
      nodeGroupKey: (n: LayoutNode<Product>) => this.nodeGroupKey(n),
      groupSort: (a: string, b: string) => {
        const comparator = this.drillDownService.getGroupComparator();
        return comparator(a, b);
      },
      access: this.access,
      scale: this.scalePolicy
    };

    this.layouter = new PivotLayouter<Product>(this.pivotConfig);
    this.heroLayouter = null;
    this.engine.setLayouter(this.layouter);
    this.applyAnimationDuration();
    this.updatePivotGroups();
  }

  private createGridConfig(mode: LayoutMode): SimpleLayoutConfig<Product> {
    switch (mode) {
      case 'masonry':
        return {
          mode: 'masonry',
          gridConfig: {
            spacing: 12,
            margin: 20,
            minCellSize: 100,
            maxCellSize: 250
          },
          access: this.access,
          scale: this.scalePolicy
        };
      case 'compact':
        return {
          mode: 'grid',
          gridConfig: {
            spacing: 8,
            margin: 15,
            minCellSize: 80,
            maxCellSize: 150
          },
          access: this.access,
          scale: this.scalePolicy
        };
      case 'large':
        return {
          mode: 'grid',
          gridConfig: {
            spacing: 20,
            margin: 30,
            minCellSize: 200,
            maxCellSize: 400
          },
          access: this.access,
          scale: this.scalePolicy
        };
      case 'grid':
      default:
        return {
          mode: 'grid',
          gridConfig: {
            spacing: 12,
            margin: 20,
            minCellSize: 120,
            maxCellSize: 250
          },
          access: this.access,
          scale: this.scalePolicy
        };
    }
  }

  setMode(mode: LayoutMode): void {
    if (this.mode === mode) return;
    const previousMode = this.mode;
    this.mode = mode;
    this.layouter = this.createLayouter(mode);
    if (mode === 'poster') {
      const currentDimension = this.drillDownService.getDimension();
      if (currentDimension !== 'poster:group' && this.drillDownService.canUseDimension('poster:group')) {
        this.previousPivotDimension = currentDimension;
        this.drillDownService.setDimension('poster:group');
      }
    } else if (previousMode === 'poster' && this.drillDownService.getDimension() === 'poster:group') {
      if (this.previousPivotDimension && this.drillDownService.canUseDimension(this.previousPivotDimension)) {
        this.drillDownService.setDimension(this.previousPivotDimension);
      }
    }
    if (mode !== 'pivot' && mode !== 'lanes') {
      this.heroLayouter = null;
    }
    // Update layouter on existing engine to preserve nodes!
    this.engine.setLayouter(this.layouter);
    this.applyAnimationDuration();
  }

  setLockedDimensions(keys: string[]): void {
    this.drillDownService.setLockedDimensions(keys);
  }

  setGroupingResolver(resolver: ((focus: Array<{ dimension: string; bucketLabel: string }>) => string[] | null) | null): void {
    this.drillDownService.setGroupingResolver(resolver as any);
  }

  setCatalogCategoryOrder(order: Map<string, number>): void {
    this.drillDownService.setDimensionOrder('catalog_category', order);
  }

  setGroupingPath(keys: string[]): void {
    this.drillDownService.setGroupingPath(keys);
  }

  setPivotModel(model: PivotAnalysisResult | null): void {
    const previousState = this.drillDownService.getState();
    this.pivotModel = model;
    this.drillDownService.setModel(model);
    if (model) {
      this.drillDownService.setState(previousState);
    }
    this.pivotGroups = [];
  }

  setCellSizeOverride(size: number): void {
    this.pivotConfig = { ...this.pivotConfig, cellSizeOverride: size || undefined };
    if (this.layouter instanceof PivotLayouter) {
      (this.layouter as any).config = this.pivotConfig;
    }
    this._cellSizeOverrideActive = size > 0;
  }

  private _cellSizeOverrideActive = false;

  get hasCellSizeOverride(): boolean {
    return this._cellSizeOverrideActive;
  }

  setMinCellSize(size: number): void {
    this.pivotConfig = { ...this.pivotConfig, minCellSize: size || undefined };
    if (this.layouter instanceof PivotLayouter) {
      (this.layouter as any).config = this.pivotConfig;
    }
  }

  forceReloadPivot(products: Product[]): void {
    this.drillDownService.forceReload(products);
  }

  /** Filter auf der aktuellen Pivot-Ebene, ohne die Navigation zurueckzusetzen. */
  setPivotProductFilter(filter: ((p: Product) => boolean) | null): void {
    this.drillDownService.setProductFilter(filter);
  }

  getMode(): LayoutMode {
    return this.mode;
  }

  getEngine(): LayoutEngine<Product> {
    return this.engine;
  }

  /**
   * Hero mode presents as an OVERVIEW grid first — root or drilled leaf.
   * Selecting a product enters the hero PRESENTATION: the very same nodes
   * animate from their grid slots into the side-by-side hero row (fluid
   * flow via the interpolated node targets, owner 2026-08-24). Closing the
   * card animates them back into the grid.
   */
  private _heroPresentation = false;

  setHeroPresentation(active: boolean): void {
    this._heroPresentation = active;
  }

  isHeroPresentation(): boolean {
    return this._heroPresentation;
  }

  /**
   * Gruppen-Sicht lohnt nur, wenn wenigstens eine Gruppe mehr als ein Produkt
   * enthaelt (owner 2026-09-16, media 125406). Egal ob zwei oder acht Gruppen:
   * hat jede nur einen Artikel, sagt die Gruppierung nichts und kostet nur
   * Platz — dann direkt die Hero-Sicht. Gilt auch fuer 'Grouped' im Header,
   * weil es dort sonst gar nichts zu gruppieren gibt.
   */
  private groupedViewWorthwhile(): boolean {
    // Ohne echte Gruppe (keine Dimension teilt mehr, oder nur "Weitere")
    // gibt es nichts zu gruppieren: direkt die Hero-Sicht. Vorher zeigte die
    // Uebersicht das eine Produkt unter "WEITERE", die Karte sprang erst
    // danach in die Hero-Sicht, und Zurueck landete auf dieser Zwischenebene
    // (owner 2026-10-21, 3SRS HEAT, media 131704-131711).
    // Ohne echte Gruppe, aber mit mehreren Produkten: flache Uebersicht ohne
    // Ueberschriften, Klick oeffnet die Hero-Sicht, Zurueck fuehrt hierher
    // (owner 2026-10-21: "sehe nur zwei Produkte von sechs, haette gerne
    // trotzdem eine Uebersicht"). Ein oder zwei Produkte gehen weiter direkt
    // in die Hero-Sicht, dort sind sie ohnehin beide zu sehen (owner
    // 2026-10-21, 3SRS Youth SOLID mit zwei Farben, media 131775-131777).
    return this.groupsWorthwhile() || this.engine.all().length >= FLAT_OVERVIEW_MIN;
  }

  /** Mindestens eine Gruppe der Ebene enthaelt mehr als ein Produkt. */
  groupsWorthwhile(): boolean {
    const buckets = this.drillDownService.getCurrentBuckets().filter(b => !b.isUnknown);
    // Selbst gewaehlte Dimension mit mindestens zwei Gruppen zeigt ihre
    // Ueberschriften auch, wenn jede Gruppe nur ein Produkt hat (2SRS >
    // Helmet VECTOR nach Farbe, owner 2026-11-04, media 132939/132940).
    if (this.drillDownService.isUserSelectedDimension() && buckets.length > 1) return true;
    return buckets.some(b => (b.objectIds?.length ?? 0) > 1);
  }

  isHeroRootOverview(): boolean {
    return this.isPivotHeroMode() && !this._heroPresentation && this.groupedViewWorthwhile();
  }

  /**
   * Sicht-Override (owner 2026-08-25, media 120646): der Header-Switch
   * erzwingt Pivot-Spalten ODER Grouped-View fuer die aktuelle Ebene.
   * Jede Drill-Aktion setzt auf die Standard-Ansicht der Kategorie zurueck;
   * bei 'auto' entscheidet die smarte Logik (Produktanzahl/Hero-Schwelle).
   */
  /**
   * Start-Sicht der Wurzelebene (owner 2026-08-26, ?category=pivot|grouped):
   * ersetzt das Kategorie-Gate durch die gewuenschte Finder-Sicht. Gilt
   * nur auf Ebene 0 — jede Drill-Aktion faellt wie bisher auf 'auto'.
   */
  private readonly entryViewOverride: 'auto' | 'pivot' | 'grouped' = ((): 'auto' | 'pivot' | 'grouped' => {
    const presentation = resolveCategoryPresentation();
    return presentation === 'pivot' || presentation === 'grouped' ? presentation : 'auto';
  })();
  private viewOverride: 'auto' | 'pivot' | 'grouped' = this.entryViewOverride;

  /** Standard-Ansicht der gewaehlten Kategorie (CatalogCategoryConfig.defaultView). */
  private defaultView: 'auto' | 'pivot' | 'grouped' = 'auto';

  setDefaultView(view: 'auto' | 'pivot' | 'grouped'): void {
    this.defaultView = view;
    this.resetViewOverride(this.drillDownService.getRawTrail().length === 0);
  }

  /** Ansicht der Kategorie; an der Wurzel hat die Start-Sicht (?catview=) Vorrang. */
  private resetViewOverride(atRoot: boolean): void {
    this.viewOverride = atRoot && this.entryViewOverride !== 'auto' ? this.entryViewOverride : this.defaultView;
  }

  /**
   * Ansicht je Pfadtiefe: beim Hineinklicken fuer die verlassene Ebene
   * gemerkt, beim Zurueck (Breadcrumb, Hochgehen) wiederhergestellt
   * (owner 2026-10-22).
   */
  private viewOverrideTrail: Array<'auto' | 'pivot' | 'grouped' | undefined> = [];

  setViewOverride(override: 'auto' | 'pivot' | 'grouped'): void {
    this.viewOverride = override;
  }

  getViewOverride(): 'auto' | 'pivot' | 'grouped' {
    return this.viewOverride;
  }

  private effectiveHeroActive(): boolean {
    if (this.viewOverride === 'grouped') return true;
    if (this.viewOverride === 'pivot') return false;
    const hero = this.drillDownService.isHeroModeActive();
    // Braucht die Gruppenuebersicht mehr als eine Seite, sind die
    // Pivot-Spalten uebersichtlicher (owner 2026-10-21).
    if (hero && !this._heroPresentation && this.posterOverview && this.groupsWorthwhile() && !this.posterFitsPage()) {
      return false;
    }
    return hero;
  }

  private lastViewport = { width: 0, height: 0 };
  private posterProbe: HeroLayouter<Product> | null = null;
  private posterFitCache: { key: string; fits: boolean } | null = null;

  /** Passt die Gruppenuebersicht der Ebene ohne Scrollen auf den Desktop? */
  private posterFitsPage(): boolean {
    const view = this.lastViewport.width > 0 || typeof window === 'undefined'
      ? this.lastViewport
      : { width: window.innerWidth, height: window.innerHeight - 48 };
    if (view.width < 768 || view.height <= 0) return true;
    const nodes = this.engine.all();
    const buckets = this.drillDownService.getCurrentBuckets().filter(bucket => !bucket.isUnknown);
    const key = `${view.width}x${view.height}|${nodes.length}|${buckets.map(b => `${b.label}:${b.objectIds?.length ?? 0}`).join(',')}`;
    if (this.posterFitCache?.key === key) return this.posterFitCache.fits;
    this.posterProbe ??= this.createHeroLayouter();
    const fits = this.posterProbe.posterFits(nodes, view,
      buckets.map(bucket => ({ label: bucket.label, ids: new Set(bucket.objectIds) })));
    this.posterFitCache = { key, fits };
    return fits;
  }

  getCurrentBuckets() {
    return this.drillDownService.getCurrentBuckets();
  }

  // --- Outfit-Ansicht (Issue #2547) ---------------------------------------
  /** Von aussen gesetzt, solange ein KI-Filter (Smart Search) aktiv ist. */
  private outfitEnabled = false;
  private outfitLayouter: OutfitLayouter<Product> | null = null;
  setOutfitEnabled(on: boolean): void {
    if (on !== this.outfitEnabled) this.outfitLayouter?.resetSelection();
    this.outfitEnabled = on;
  }

  /** Produkt-ids an der Figur (leer, solange das Outfit-Layout nicht aktiv ist). */
  getOutfitWornIds(): string[] {
    return this.outfitLayouter && this.layouter === this.outfitLayouter ? [...this.outfitLayouter.wornProductIds] : [];
  }

  /** Klick in der Outfit-Ansicht: Alternative an die Figur nehmen. */
  wearOutfitAlternative(nodeId: string, product: Product): boolean {
    if (!this.outfitLayouter || this.layouter !== this.outfitLayouter) return false;
    if (!this.outfitLayouter.isAlternative(nodeId)) return false;
    return this.outfitLayouter.wear(product, product.id);
  }

  private outfitSlot = (p: Product) => {
    const v = (k: string) => { const x = getProductValue(p, k); return Array.isArray(x) ? x.join(',') : x == null ? '' : String(x); };
    return outfitSlotFrom(v('product_type'), v('body_part'), p.name || '');
  };

  /** Outfit statt Gruppen: KI-Ergebnis mit mindestens drei Koerperstellen. */
  isOutfitActive(): boolean {
    if (!this.outfitEnabled || this._heroPresentation) return false;
    return OutfitLayouter.distinctSlots(this.engine.all().map(n => n.data), this.outfitSlot) >= 3;
  }

  layout(width: number, height: number): void {
    this.lastViewport = { width, height };
    if ((this.mode === 'pivot' || this.mode === 'lanes') && this.isOutfitActive()) {
      this.outfitLayouter ??= new OutfitLayouter<Product>({
        slotOf: this.outfitSlot,
        // eine Figur je Marke (O'Neal, Kini Red Bull ...)
        figureOf: p => p.brand || String(getProductValue(p, 'brand') ?? ''),
        isYouth: p => String(getProductValue(p, 'target_group') ?? '').toLowerCase().includes('jugend'),
        // Produktbilder werden freigestellt geladen (trim=true, auch aus dem
        // Cache als blob:): Bildmasse = Produktmasse
        contentScaleY: () => 1,
        imageAspect: p => {
          const img = p.image as HTMLImageElement | null | undefined;
          return img?.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0;
        },
      });
      if (this.layouter !== this.outfitLayouter) {
        this.layouter = this.outfitLayouter;
        this.engine.setLayouter(this.layouter);
        this.applyAnimationDuration();
      }
      this.displayOrderIds = [];
      this.nodeToGroup.clear();
      this.engine.layout({ width, height });
      return;
    }
    if (this.mode === 'pivot') {
      const heroActive = this.effectiveHeroActive();
      if (heroActive) {
        if (!(this.layouter instanceof HeroLayouter)) {
          this.heroLayouter = this.createHeroLayouter();
          this.layouter = this.heroLayouter;
          this.engine.setLayouter(this.layouter);
          this.applyAnimationDuration();
        }
        if (this.heroLayouter) {
          this.heroLayouter.overviewMode = this.isHeroRootOverview();
          this.heroLayouter.posterMode = this.posterOverview;
          this.heroLayouter.flatOverview = !this.groupsWorthwhile();
          // Am Einstieg ueber ?category= kennt die Engine nur "Alle" — dann
          // traegt die Kategorie aus der Navigation den Titel (owner 2026-10-22).
          this.heroLayouter.flatTitle = this.drillDownService.getBreadcrumbs().slice(1).pop() ?? this.entryTitle;
          // Gruppen der Poster-View = Engine-Buckets der Ebene, damit der
          // Gruppen-Klick eine echte Pivot-Action ist (media 120646).
          this.heroLayouter.posterBuckets = this.drillDownService.getCurrentBuckets()
            .filter(bucket => !bucket.isUnknown)
            .map(bucket => ({ label: bucket.label, ids: new Set(bucket.objectIds) }));
        }
      } else {
        if (!(this.layouter instanceof PivotLayouter)) {
          // Update pivot config with hero mode state for 'auto' scale resolution
          this.pivotConfig = {
            ...this.pivotConfig,
            isHeroMode: false,
            groupSort: (a: string, b: string) => {
              const comparator = this.drillDownService.getGroupComparator();
              return comparator(a, b);
            }
          };
          this.layouter = new PivotLayouter<Product>(this.pivotConfig);
          this.engine.setLayouter(this.layouter);
          this.applyAnimationDuration();
        }
      }
      this.displayOrderIds = [];
      this.nodeToGroup.clear();
    } else if (this.mode === 'lanes') {
      const heroActive = this.effectiveHeroActive();
      if (heroActive) {
        if (!(this.layouter instanceof HeroLayouter)) {
          this.heroLayouter = this.createHeroLayouter();
          this.layouter = this.heroLayouter;
          this.engine.setLayouter(this.layouter);
          this.applyAnimationDuration();
        }
      } else {
        if (!(this.layouter instanceof LaneLayouter)) {
          this.layouter = this.createLayouter('lanes') as LaneLayouter<Product>;
          this.engine.setLayouter(this.layouter);
          this.applyAnimationDuration();
        }
      }
      this.displayOrderIds = [];
      this.nodeToGroup.clear();
    } else if (this.mode === 'poster') {
      this.displayOrderIds = [];
      this.nodeToGroup.clear();
    }
    this.engine.layout({ width, height });
  }

  updateGridConfig(gridConfig: { spacing: number; margin: number; minCellSize: number; maxCellSize: number }): void {
    if (this.mode === 'pivot') {
      this.updatePivotConfigFromGrid(gridConfig);
      return;
    }
    if (this.mode === 'poster') {
      // Poster layout uses fixed sizing; ignore grid config updates.
      return;
    }
    
    const config = this.createGridConfig(this.mode);
    config.gridConfig = gridConfig;
    this.layouter = new SimpleLayouter<Product>(config);
    this.engine.setLayouter(this.layouter);
    this.applyAnimationDuration();
  }
  
  setAnimationDuration(duration: number): void {
    this.animationDuration = Math.max(0.05, duration);
    this.applyAnimationDuration();
  }
  
  setPriceBucketConfig(mode: PriceBucketMode, bucketCount: number): void {
    this.priceBucketConfig = { mode, bucketCount };
    this.drillDownService.setPriceBucketConfig(this.priceBucketConfig);
    if (this.mode === 'pivot' || this.mode === 'lanes') {
      this.updatePivotGroups();
    }
  }

  getPriceBucketConfig(): PriceBucketConfig {
    return { ...this.priceBucketConfig };
  }
  
  // === Pivot Drill-Down Methods ===
  
  /**
   * Set pivot grouping dimension (changes columns)
   */
  setPivotDimension(dimension: GroupDimension): void {
    if (this.mode !== 'pivot' && this.mode !== 'lanes') return;
    // Dimension wechseln aendert die Ansicht nicht: stand die Ebene in der
    // Gruppenansicht, bleibt sie dort. Vorher kippte eine selbst gewaehlte
    // Dimension (Preis) in die Spalten (owner 2026-10-22, Protektoren >
    // Oberkoerper, media 132045).
    if (this.viewOverride === 'auto' && this.isHeroRootOverview()) this.viewOverride = 'grouped';
    const hasFilters = this.drillDownService.getFilters().length > 0;
    if (hasFilters) {
      this.drillDownService.setGroupingDimension(dimension);
    } else {
      this.drillDownService.setDimension(dimension);
    }
    this.updatePivotGroups();
  }
  
  /**
   * Get current pivot dimension
   */
  getPivotDimension(): GroupDimension {
    return this.drillDownService.getDimension();
  }

  setEntryTitle(title: string): void {
    this.entryTitle = title;
  }

  isPivotUngrouped(): boolean {
    return this.drillDownService.isUngrouped();
  }
  
  getPivotDimensions(): GroupDimension[] {
    return this.drillDownService.getHierarchy();
  }

  getPivotDimensionDefinitions(): PivotDimensionDefinition[] {
    // Use GPANE's scored dimensions converted to PivotDimensionDefinition format
    return this.drillDownService.getDimensionDefinitions();
  }
  
  getAvailablePivotDimensions(): GroupDimension[] {
    if (this.mode !== 'pivot' && this.mode !== 'lanes') return [];
    const products = this.engine.all().map(n => n.data);
    return this.drillDownService.getAvailableDimensions(products);
  }

  canUsePivotDimension(dimension: GroupDimension): boolean {
    return this.drillDownService.canUseDimension(dimension);
  }

  getPivotOrientation(): Orientation {
    return this.pivotConfig.orientation;
  }

  setPivotOrientation(orientation: Orientation): void {
    if (this.pivotConfig.orientation === orientation) return;
    this.pivotConfig = {
      ...this.pivotConfig,
      orientation,
      groupSort: (a: string, b: string) => {
        const comparator = this.drillDownService.getGroupComparator();
        return comparator(a, b);
      }
    };
    this.layouter = new PivotLayouter<Product>(this.pivotConfig);
    this.engine.setLayouter(this.layouter);
    this.updatePivotGroups();
  }
  
  /**
   * Drill down into a pivot group
   */
  drillDownPivot(value: string): void {
    const leftView = this.viewOverride;
    const leftDepth = this.drillDownService.getRawTrail().length;
    this.resetViewOverride(false);
    if (this.mode !== 'pivot' && this.mode !== 'lanes') return;

    // Cache positions BEFORE removing nodes — so they can return to same spot
    this.cacheCurrentNodePositions();

    // Get the products from the clicked bucket. Bei Mehrfachwerten (Groesse)
    // zaehlt die Gruppe des Knotens, nicht die erste des Produkts; sonst fand
    // "S" nichts und die Groessen-Kopien blieben stehen (owner 2026-10-22).
    const seen = new Set<string>();
    const groupProducts = this.engine.all()
      .filter(n => this.nodeGroupKey(n) === value && !seen.has(n.data.id) && seen.add(n.data.id))
      .map(n => n.data);

    if (this.drillDownService.drillDown(value)) {
      this.viewOverrideTrail.length = leftDepth;
      this.viewOverrideTrail[leftDepth] = leftView;
      if (groupProducts.length > 0) {
        this.engine.sync(groupProducts, (p: Product) => p.id);
      }
      this.primeNewNodesFromCache();
      this.updatePivotGroups();
    }
  }
  
  /**
   * Drill up (remove last filter)
   */
  drillUpPivot(): void {
    this.resetViewOverride(this.drillDownService.getRawTrail().length <= 1);
    if (this.mode !== 'pivot' && this.mode !== 'lanes') return;
    this.cacheCurrentNodePositions();
    if (this.drillDownService.drillUp()) {
      // Zurueck auf die Ansicht, in der die Ebene verlassen wurde
      const depth = this.drillDownService.getRawTrail().length;
      const leftView = this.viewOverrideTrail[depth];
      this.viewOverrideTrail.length = depth;
      if (leftView) this.viewOverride = leftView;
      const filtered = this.drillDownService.filterProducts([]);
      if (this.drillDownService.isMultiMembership()) this.syncMultiMembership(filtered);
      else this.engine.sync(filtered, (p: Product) => p.id);
      this.primeNewNodesFromCache();
      this.updatePivotGroups();
    }
  }

  /**
   * Reset pivot to top level
   */
  resetPivot(): void {
    this.resetViewOverride(true);
    this.viewOverrideTrail = [];
    if (this.mode !== 'pivot' && this.mode !== 'lanes') return;
    this.cacheCurrentNodePositions();
    this.drillDownService.reset();
    const filtered = this.drillDownService.filterProducts([]);
    this.engine.sync(filtered, (p: Product) => p.id);
    this.primeNewNodesFromCache();
    this.updatePivotGroups();
  }
  
  /**
   * Get pivot breadcrumbs
   */
  getPivotBreadcrumbs(): string[] {
    return this.drillDownService.getBreadcrumbs();
  }

  getPivotRawTrail(): string[] {
    return this.drillDownService.getRawTrail();
  }

  getPivotBreadcrumbSiblings(): string[][] {
    return this.drillDownService.getBreadcrumbSiblings();
  }
  
  canDrillUpPivot(): boolean {
    return this.drillDownService.canDrillUp();
  }
  
  canDrillDownPivot(): boolean {
    return this.drillDownService.canDrillDown();
  }

  isPivotHeroMode(): boolean {
    if (this.mode === 'pivot' || this.mode === 'lanes') return this.effectiveHeroActive();
    return this.drillDownService.isHeroModeActive();
  }
  
  /**
   * Get pivot groups (for rendering)
   */
  getPivotGroups(): PivotGroup[] {
    return this.pivotGroups;
  }
  
  /**
   * Get group headers from pivot layouter (for rendering)
   */
  /**
   * PROTOTYP (owner 2026-08-25): Poster-Overview nach dem A1-B2B-Plakat —
   * aktiviert per URL ?poster=1, nur Desktop-Overview.
   */
  private posterOverview = typeof window === 'undefined'
    || new URLSearchParams(window.location.search).get('poster') !== '0';

  getPosterHeaders(): Array<{ x: number; y: number; text: string; maxWidth?: number }> {
    // Nur wenn der HeroLayouter AKTIV ist: nach einem Wechsel in die
    // Pivot-Sicht (z.B. Breadcrumb-Dropdown) laeuft sein compute() nicht
    // mehr — ohne diesen Guard malte der Renderer die stehengebliebenen
    // Poster-Header ueber das Histogramm (owner 2026-08-25, media 120644).
    if (this.outfitLayouter && this.layouter === this.outfitLayouter) return this.outfitLayouter.figureHeaders;
    if (this.layouter !== this.heroLayouter) return [];
    return this.heroLayouter?.posterMode ? (this.heroLayouter.posterHeaders ?? []) : [];
  }

  isPosterOverview(): boolean {
    return this.posterOverview && this.isHeroRootOverview();
  }

  getGroupHeaders() {
    if (((this.mode === 'pivot' && this.layouter instanceof PivotLayouter) || (this.mode === 'lanes' && this.layouter instanceof LaneLayouter))) {
      const headers = this.layouter.getGroupHeaders();
      if (!this.pivotGroups.length) {
        return headers;
      }
      const labelMap = new Map(this.pivotGroups.map(group => [group.key, group.label] as const));
      return headers.map(header => (
        labelMap.has(header.key)
          ? { ...header, label: labelMap.get(header.key)! }
          : header
      ));
    }
    if (this.mode === 'lanes' && this.layouter instanceof LaneLayouter) {
      const headers = this.layouter.getGroupHeaders();
      if (!this.pivotGroups.length) return headers;
      const labelMap = new Map(this.pivotGroups.map(group => [group.key, group.label] as const));
      return headers.map(header => (
        labelMap.has(header.key)
          ? { ...header, label: labelMap.get(header.key)! }
          : header
      ));
    }
    if (this.mode === 'poster' && this.layouter instanceof PosterLayouter) {
      return this.layouter.getGroupHeaders();
    }
    return [];
  }
  
  /**
   * Update pivot groups based on current products and drill-down state
   */
  private updatePivotGroups(): void {
    const products = this.engine.all().map(n => n.data);
    this.pivotGroups = this.drillDownService.createGroups(products);
  }
  
  private applyAnimationDuration(): void {
    const duration = this.animationDuration;
    for (const node of this.engine.all()) {
      node.setAnimationDuration(duration);
    }
  }
  
  getDisplayOrder(): Product[] {
    if (this.displayOrderIds.length === 0) {
      return this.engine.all().map(n => n.data);
    }
    const nodeMap = new Map<string, Product>();
    for (const node of this.engine.all()) {
      nodeMap.set(node.id, node.data);
    }
    // Kopien (Produkt in mehreren Gruppen) zaehlen einmal: Blaettern und
    // "11 / 51" beziehen sich auf Produkte, nicht auf Kacheln
    const seen = new Set<string>();
    return this.displayOrderIds
      .map(id => nodeMap.get(id))
      .filter((p): p is Product => {
        if (!p || seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
      });
  }
  
  getDisplayOrderForGroup(groupKey: string): Product[] {
    const all = this.getDisplayOrder();
    return all.filter(p => this.drillDownService.getGroupKey(p) === groupKey);
  }
  
  getGroupKeyForProduct(product: Product): string {
    const id = product.id;
    const mapped = this.nodeToGroup.get(id);
    if (mapped) return mapped;
    return this.drillDownService.getGroupKey(product);
  }

  private updateCanonicalOrders(source: Product[]): void {
    if (!this.pivotModel) return;
    const orderedDims = new Set(
      this.pivotModel.dimensions
        .filter(def => def.role === 'category' || def.role === 'class')
        .map(def => def.key)
    );
    if (!orderedDims.size) return;

    const ensureOrder = (dimension: GroupDimension, key: string, product: Product) => {
      if (!key) return;
      let map = this.dimensionOrders.get(dimension);
      if (!map) {
        if (dimension === 'category:presentation') {
          map = new Map<string, number>(LayoutService.PRESENTATION_ORDER ?? []);
        } else {
          map = new Map<string, number>();
        }
        this.dimensionOrders.set(dimension, map);
        this.drillDownService.setDimensionOrder(dimension, map);
      }
      if (!map.has(key)) {
        let index = map.size;
        if (dimension === 'category:presentation' && LayoutService.PRESENTATION_ORDER) {
          index = LayoutService.PRESENTATION_ORDER.get(key) ?? index;
        } else if (dimension === 'attribute:product_family') {
          const category =
            product.getAttributeValue<string>('presentation_category') ??
            product.category?.[0] ??
            '';
          const orderList =
            PIVOT_PROFILE.getProductFamilyOrderForCategory?.(category) ??
            PIVOT_PROFILE.productFamilyOrders?.[category] ??
            [];
          const preferredIndex = orderList.indexOf(key);
          if (preferredIndex >= 0) {
            index = preferredIndex;
          }
        }
        map.set(key, index);
        this.dimensionOrders.set(dimension, map);
        this.drillDownService.setDimensionOrder(dimension, map);
      }
    };

    for (const product of source) {
      for (const dimension of orderedDims) {
        const value = this.drillDownService.resolveValue(product, dimension);
        ensureOrder(dimension, value, product);
      }
    }
  }
  
  /**
   * Override sync to update pivot groups
   */
  sync(products: Product[], canonicalSource?: Product[]): void {
    // Load products into GPANE engine (uses canonical source if available, else all products)
    this.drillDownService.loadProducts(canonicalSource || products);

    if (canonicalSource) {
      this.updateCanonicalOrders(canonicalSource);
    }
    this.cacheCurrentNodePositions();
    // Apply drill-down filters
    const usePivot = this.mode === 'pivot' || this.mode === 'lanes';
    const filtered = usePivot
      ? this.drillDownService.filterProducts(products)
      : products;

    // Mehrfachwerte (Groesse, Sportart MX+MTB): ein Knoten je Gruppe des
    // Produkts. Die erste Kopie behaelt die Produkt-id, weitere heissen
    // "<id>@@<Gruppe>" (owner 2026-10-21: Produkt in jeder Gruppe zeigen).
    if (usePivot && this.drillDownService.isMultiMembership()) {
      this.syncMultiMembership(filtered);
    } else if (usePivot && this.outfitEnabled) {
      // Outfit: hintere Ebenen zuerst zeichnen (Jersey unter Hose, Helm vorn)
      const z = (p: Product) => { const slot = this.outfitSlot(p); return slot ? OUTFIT_SLOTS[slot].z : -1; };
      // Handschuhe, Stiefel, Knie/Ellbogen bekommen eine Spiegelkopie fuer die
      // andere Koerperseite; ist das Bild schon ein Paar, bleibt sie unsichtbar
      const items: Product[] = [];
      const ids: string[] = [];
      for (const p of [...filtered].sort((a, b) => z(a) - z(b))) {
        items.push(p); ids.push(p.id);
        const slot = this.outfitSlot(p);
        if (slot === 'glove' || slot === 'boot' || slot === 'knee' || slot === 'elbow') { items.push(p); ids.push(`${p.id}${MIRROR_SUFFIX}`); }
      }
      let at = 0;
      this.engine.sync(items, () => ids[at++]);
    } else {
      this.engine.sync(filtered, p => p.id);
    }
    this.primeNewNodesFromCache();
    this.applyAnimationDuration();

    if (usePivot) {
      this.updatePivotGroups();
      this.displayOrderIds = [];
      this.nodeToGroup.clear();
      for (const node of this.engine.all()) {
        this.displayOrderIds.push(node.id);
        this.nodeToGroup.set(node.id, this.nodeGroupKey(node));
      }
    }
  }

  /** Ein Knoten je Gruppe des Produkts (Mehrfachwerte wie Groesse). */
  private syncMultiMembership(products: Product[]): void {
    const items: Product[] = [];
    const ids: string[] = [];
    for (const p of products) {
      this.drillDownService.getGroupKeys(p).forEach((key, i) => {
        items.push(p);
        ids.push(i === 0 ? p.id : `${p.id}${COPY_SEP}${key}`);
      });
    }
    let at = 0;
    this.engine.sync(items, () => ids[at++]);
  }

  /** Gruppe eines Knotens: Kopien tragen sie in der id, sonst die erste Gruppe des Produkts. */
  nodeGroupKey(node: LayoutNode<Product>): string {
    const at = node.id.indexOf(COPY_SEP);
    return at >= 0 ? node.id.slice(at + COPY_SEP.length) : this.drillDownService.getGroupKey(node.data);
  }
  
  private cacheCurrentNodePositions(): void {
    for (const node of this.engine.all()) {
      const posX = node.posX.value ?? node.posX.targetValue ?? 0;
      const posY = node.posY.value ?? node.posY.targetValue ?? 0;
      const width = node.width.value ?? node.width.targetValue ?? 0;
      const height = node.height.value ?? node.height.targetValue ?? 0;
      this.lastKnownPositions.set(node.id, { x: posX, y: posY, w: width, h: height });
    }
  }
  
  private primeNewNodesFromCache(): void {
    for (const node of this.engine.all()) {
      if (node.isNew) {
        const cached = this.lastKnownPositions.get(node.id);
        if (cached) {
          node.prime(new Vector2(cached.x, cached.y), new Vector2(cached.w, cached.h));
        }
      }
    }
  }

  /**
   * Calculate content bounds from all layout nodes
   * Used for viewport bounds checking and fit-to-content scale
   *
   * @param viewportWidth - Viewport width (optional, for fixed bounds mode)
   * @param viewportHeight - Viewport height (optional, for fixed bounds mode)
   */
  getContentBounds(viewportWidth?: number, viewportHeight?: number): { width: number; height: number; minX: number; minY: number; maxX: number; maxY: number; maxItemHeight?: number } | null {
    const nodes = this.engine.all();
    if (nodes.length === 0) {
      return null;
    }

    // Hero Mode: Dynamic bounds based on actual content (allows vertical centering)
    const isHeroMode = this.isPivotHeroMode();
    if (isHeroMode) {
      return this.calculateDynamicBounds(nodes, viewportWidth, viewportHeight);
    }

    // Pivot Mode: Fixed bounds based on viewport (prevents unwanted centering)
    // This ensures the rubberband system always works with the same bounds,
    // regardless of how much content is currently visible
    if (this.mode === 'pivot' && viewportWidth && viewportHeight) {
      return this.calculateFixedBounds(nodes, viewportWidth, viewportHeight);
    }

    // Fallback: Dynamic bounds for other modes
    return this.calculateDynamicBounds(nodes);
  }

  /**
   * Calculate dynamic bounds based on actual content
   * Used in Hero Mode to allow vertical centering
   *
   * @param viewportWidth - Optional viewport width for Hero Mode bounds extension
   * @param viewportHeight - Optional viewport height for Hero Mode bounds extension
   */
  private calculateDynamicBounds(nodes: any[], viewportWidth?: number, viewportHeight?: number): { width: number; height: number; minX: number; minY: number; maxX: number; maxY: number; maxItemHeight: number } {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxItemHeight = 0;

    // Track first and last product for Hero Mode extension calculation
    let firstProduct: { x: number; w: number } | null = null;
    let lastProduct: { x: number; w: number } | null = null;

    // Include product nodes in bounds
    for (const node of nodes) {
      const x = node.posX.targetValue ?? node.posX.value ?? 0;
      const y = node.posY.targetValue ?? node.posY.value ?? 0;
      const w = node.width.targetValue ?? node.width.value ?? 0;
      const h = node.height.targetValue ?? node.height.value ?? 0;

      // Track first (leftmost) and last (rightmost) products
      if (!firstProduct || x < firstProduct.x) {
        firstProduct = { x, w };
      }
      if (!lastProduct || x + w > (lastProduct.x + lastProduct.w)) {
        lastProduct = { x, w };
      }

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w);
      maxY = Math.max(maxY, y + h);

      // Track maximum item height for zoom limit calculation
      maxItemHeight = Math.max(maxItemHeight, h);
    }

    // Also include group headers in bounds (bucket buttons in pivot mode)
    const headers = this.getGroupHeaders();
    for (const header of headers) {
      minX = Math.min(minX, header.x);
      minY = Math.min(minY, header.y);
      maxX = Math.max(maxX, header.x + header.width);
      maxY = Math.max(maxY, header.y + header.height);
    }

    // Hero Mode: Extend bounds to allow first/last product center to reach viewport center.
    // Border-Checker-Regel (owner 2026-08-25): die Klammer MUSS Whitespace
    // vor dem ersten und nach dem letzten Produkt erlauben, sonst kann das
    // Randprodukt nie zentriert werden. Am Handy galt frueher pauschal
    // 'Grid' (kein Extend) — seit der horizontalen Praesentation braucht
    // sie dieselbe Erweiterung wie der Desktop-Hero (ohne Dock-Margin).
    const phone = typeof window !== 'undefined' && window.innerWidth < 768;
    const phoneGrid = phone && !this._heroPresentation;
    const gridOverview = phoneGrid || this.isHeroRootOverview();
    // Poster-Overview: die Typo-Header liegen OBERHALB der ersten Produkt-
    // Reihe — ohne Erweiterung clampt der Top-Snap die Produkt-Bounds an
    // die Canvas-Oberkante und die Header stehen unsichtbar darueber
    // (offset.y=-70, Debug 2026-08-25).
    if (gridOverview && this.layouter === this.heroLayouter && this.heroLayouter?.posterMode) {
      for (const header of this.heroLayouter.posterHeaders) {
        minY = Math.min(minY, header.y - 32);
      }
    }
    if (viewportWidth && firstProduct && lastProduct && !gridOverview) {
      // Horizontal extension: To center first product: its center must be at viewportWidth/2
      // This requires: minX = firstProductCenter - viewportWidth/2
      const firstProductCenter = firstProduct.x + firstProduct.w / 2;
      // Dock margin: the desktop card sits right of the stage, so the hero
      // focal point is viewport-centre MINUS the dock shift (~276 px). With
      // a single product the clamp range collapsed to exact centring and
      // the card overlapped the helmet (issue #1304, 120561).
      const dockMargin = phone ? 0 : 320;
      const requiredMinX = firstProductCenter - (viewportWidth / 2) - dockMargin;

      // To center last product: its center must be at viewportWidth/2
      // This requires: maxX = lastProductCenter + viewportWidth/2
      const lastProductCenter = lastProduct.x + lastProduct.w / 2;
      const requiredMaxX = lastProductCenter + (viewportWidth / 2) + dockMargin;

      // Set horizontal bounds to these exact values
      minX = requiredMinX;
      maxX = requiredMaxX;
    }

    // Hero Mode: Also extend vertical bounds to allow vertical centering when zoomed out
    // (desktop hero row only — for the phone leaf grid this REPLACED the
    // 4700 px pannable range with the middle screenful: the view started
    // mid-grid and the rest was unreachable, 120530)
    if (viewportHeight && minY !== Infinity && maxY !== -Infinity && !gridOverview && !phone) {
      // Calculate current content vertical center
      const contentHeight = maxY - minY;
      const contentCenterY = minY + contentHeight / 2;

      // Extend bounds symmetrically around content center to allow full vertical centering
      // When zoomed out, content should be able to center vertically in viewport
      minY = contentCenterY - (viewportHeight / 2);
      maxY = contentCenterY + (viewportHeight / 2);
    }

    return {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
      maxItemHeight
    };
  }

  /**
   * Calculate fixed bounds based on viewport size
   * Used in Pivot Mode to prevent vertical centering when few products are visible
   *
   * The bounds are always as large as the viewport, which prevents the rubberband
   * system from centering content vertically (since content < viewport = centering)
   */
  private calculateFixedBounds(nodes: any[], viewportWidth: number, viewportHeight: number): { width: number; height: number; minX: number; minY: number; maxX: number; maxY: number; maxItemHeight: number } {
    let contentMinX = Infinity;
    let contentMaxX = -Infinity;
    let contentMinY = Infinity;
    let contentMaxY = -Infinity;
    let maxItemHeight = 0;

    for (const node of nodes) {
      const x = node.posX.targetValue ?? node.posX.value ?? 0;
      const y = node.posY.targetValue ?? node.posY.value ?? 0;
      const w = node.width.targetValue ?? node.width.value ?? 0;
      const h = node.height.targetValue ?? node.height.value ?? 0;

      contentMinX = Math.min(contentMinX, x);
      contentMaxX = Math.max(contentMaxX, x + w);
      contentMinY = Math.min(contentMinY, y);
      contentMaxY = Math.max(contentMaxY, y + h);
      maxItemHeight = Math.max(maxItemHeight, h);
    }

    // Include group headers in bounds
    const headers = this.getGroupHeaders();
    for (const header of headers) {
      contentMinX = Math.min(contentMinX, header.x);
      contentMaxX = Math.max(contentMaxX, header.x + header.width);
      contentMinY = Math.min(contentMinY, header.y);
      contentMaxY = Math.max(contentMaxY, header.y + header.height);
    }

    // Use actual content extent, expanded to at least viewport size
    const finalMinX = Math.min(0, contentMinX);
    const finalMinY = Math.min(0, contentMinY);
    const finalMaxX = Math.max(contentMaxX, viewportWidth);
    const finalMaxY = Math.max(contentMaxY, viewportHeight);

    return {
      minX: finalMinX,
      minY: finalMinY,
      maxX: finalMaxX,
      maxY: finalMaxY,
      width: finalMaxX - finalMinX,
      height: finalMaxY - finalMinY,
      maxItemHeight
    };
  }
}
