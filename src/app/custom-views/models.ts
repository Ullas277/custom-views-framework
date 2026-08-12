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
  /** @deprecated Prefer favouriteViewIds on the store; kept for legacy reads. */
  isPinned?: boolean;
  isFavourite?: boolean;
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
   * Personal favourite preferences (Exxat + owned + foreign view ids).
   * Legacy `pinnedViewIds` is migrated into this on load.
   */
  favouriteViewIds?: string[];
  /** Most recently applied view ids (newest first), capped at MAX_RECENT_VIEWS. */
  recentViewIds?: string[];
  /** @deprecated Migrated into favouriteViewIds. */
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
export const MAX_RECENT_VIEWS = 5;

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
    filters: {
      status: { kind: 'static', value: 'Active' },
    },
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
    name: 'Exxat original view',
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

/** Counts discrete unsaved diffs between a saved view state and working state. */
export function countUnsavedChanges(
  saved: GridViewState,
  working: GridViewState,
): number {
  let count = 0;
  if (saved.searchTerm !== working.searchTerm) count += 1;
  if (saved.pageSize !== working.pageSize) count += 1;
  if (JSON.stringify(saved.sort) !== JSON.stringify(working.sort)) count += 1;
  if (JSON.stringify(saved.columns) !== JSON.stringify(working.columns)) {
    count += 1;
  }

  const savedKeys = new Set(Object.keys(saved.filters));
  const workingKeys = new Set(Object.keys(working.filters));
  for (const key of new Set([...savedKeys, ...workingKeys])) {
    if (
      JSON.stringify(saved.filters[key] ?? null) !==
      JSON.stringify(working.filters[key] ?? null)
    ) {
      count += 1;
    }
  }
  return count;
}
