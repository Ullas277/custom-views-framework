/** Serializable filter value: static string/array or dynamic token. */
export type FilterValue =
  | { kind: 'static'; value: string | string[] }
  | { kind: 'dynamic'; token: DynamicFilterToken };

export type DynamicFilterToken = 'currentCohort' | 'activeStatus';

export type SortDirection = 'asc' | 'desc';

export interface GridSort {
  columnId: string;
  direction: SortDirection;
}

/** Full configurable grid state captured by a saved view. */
export interface GridViewState {
  filters: Record<string, FilterValue>;
  searchTerm: string;
  columns: string[];
  sort: GridSort | null;
  pageSize: number;
}

export interface SavedView {
  id: string;
  name: string;
  gridId: string;
  state: GridViewState;
  isSystem?: boolean;
  isPinned?: boolean;
  /** Owning user id. System views use a dedicated owner. */
  ownerId: string;
  /** When true, non-owners may mutate working state and Save as New. */
  isEditable: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

/** Per-user canonical store for a grid. */
export interface GridViewsStore {
  version: 1;
  gridId: string;
  userId: string;
  defaultViewId: string | null;
  views: SavedView[];
  /**
   * Personal pin preferences (Exxat + owned view ids).
   * Owned views may also mirror pin state on `SavedView.isPinned`.
   */
  pinnedViewIds?: string[];
}

/** Grid-wide catalog of personal views from all users (no Exxat duplicate). */
export interface GridViewsCatalog {
  version: 1;
  gridId: string;
  views: SavedView[];
}

export interface ApplyViewResult {
  state: GridViewState;
  warnings: string[];
}

export const EXXAT_DEFAULT_VIEW_ID = 'exxat-default';
export const EXXAT_OWNER_ID = 'exxat';
export const MAX_VIEWS_PER_GRID = 10;

export const LOCATIONS_GRID_ID = 'locations';

export const LOCATION_COLUMN_IDS = [
  'name',
  'address',
  'city',
  'state',
  'zip',
  'status',
  'programs',
  'phone',
  'site',
  'contract',
  'cohort',
] as const;

export type LocationColumnId = (typeof LOCATION_COLUMN_IDS)[number];

export function createExxatDefaultState(): GridViewState {
  return {
    filters: {},
    searchTerm: '',
    columns: [...LOCATION_COLUMN_IDS],
    sort: { columnId: 'name', direction: 'asc' },
    pageSize: 100,
  };
}

export function createExxatDefaultView(gridId: string): SavedView {
  const now = new Date().toISOString();
  return {
    id: EXXAT_DEFAULT_VIEW_ID,
    name: 'Exxat View',
    gridId,
    state: createExxatDefaultState(),
    isSystem: true,
    ownerId: EXXAT_OWNER_ID,
    isEditable: false,
    createdBy: 'Exxat',
    createdAt: now,
    updatedAt: now,
  };
}

export function cloneGridState(state: GridViewState): GridViewState {
  return structuredClone(state);
}

export function serializeGridState(state: GridViewState): string {
  return JSON.stringify(state);
}

export function gridStatesEqual(a: GridViewState, b: GridViewState): boolean {
  return serializeGridState(a) === serializeGridState(b);
}
