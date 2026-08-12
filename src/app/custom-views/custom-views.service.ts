import { computed, signal } from '@angular/core';
import {
  ApplyViewResult,
  EXXAT_DEFAULT_VIEW_ID,
  GridViewState,
  GridViewsCatalog,
  GridViewsStore,
  LOCATIONS_GRID_ID,
  MAX_RECENT_VIEWS,
  MAX_VIEWS_PER_GRID,
  SavedView,
  cloneGridState,
  createExxatDefaultState,
  createExxatDefaultView,
  gridStatesEqual,
} from './models';
import { sanitizeViewState } from './sanitize';
import {
  LocalStorageViewsAdapter,
  ViewsStorageAdapter,
  viewsCatalogKey,
  viewsStorageKey,
} from './storage';

export interface CustomViewsOptions {
  userId?: string;
  userDisplayName?: string;
  gridId: string;
  storage?: ViewsStorageAdapter;
}

function sortViewsByCreatedAt(views: SavedView[]): SavedView[] {
  return [...views].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export interface SwitchUserInput {
  id: string;
  name: string;
}

function createMockCatalogViews(gridId: string): SavedView[] {
  if (gridId !== LOCATIONS_GRID_ID) return [];

  const createdAt = '2026-07-01T12:00:00.000Z';
  const createMock = (
    id: string,
    name: string,
    ownerId: string,
    createdBy: string,
    isEditable: boolean,
    state: Partial<GridViewState>,
  ): SavedView => ({
    id: `mock-${id}`,
    name,
    gridId,
    state: {
      ...createExxatDefaultState(),
      ...state,
    },
    ownerId,
    isEditable,
    createdBy,
    createdAt,
    updatedAt: createdAt,
    isPinned: false,
  });

  return [
    createMock(
      'active-west',
      'Active Locations — West Region',
      'priya-shah',
      'Priya Shah',
      true,
      {
        filters: {
          status: { kind: 'static', value: 'Active' },
          state: { kind: 'static', value: ['AZ', 'CA', 'OR'] },
        },
        pageSize: 50,
      },
    ),
    createMock(
      'contract-watchlist',
      'Contract Renewal Watchlist',
      'marcus-reed',
      'Marcus Reed',
      false,
      {
        filters: {
          contract: { kind: 'static', value: 'Not covered' },
        },
        sort: { columnId: 'name', direction: 'asc' },
      },
    ),
    createMock(
      'nursing-partners',
      'Nursing Partner Sites',
      'nina-patel',
      'Nina Patel',
      true,
      {
        filters: {
          programs: { kind: 'static', value: 'Nursing' },
          status: { kind: 'static', value: 'Active' },
        },
        columns: ['name', 'address', 'city', 'state', 'status', 'programs', 'phone'],
      },
    ),
    createMock(
      'inactive-review',
      'Inactive Sites Review',
      'diego-morales',
      'Diego Morales',
      false,
      {
        filters: {
          status: { kind: 'static', value: 'Inactive' },
        },
        pageSize: 25,
      },
    ),
    createMock(
      'arizona-clinical',
      'Arizona Clinical Locations',
      'olivia-chen',
      'Olivia Chen',
      true,
      {
        filters: {
          state: { kind: 'static', value: 'AZ' },
          status: { kind: 'static', value: 'Active' },
        },
        sort: { columnId: 'city', direction: 'asc' },
      },
    ),
    createMock(
      'compact-directory',
      'Compact Location Directory',
      'sam-wilson',
      'Sam Wilson',
      false,
      {
        columns: ['name', 'city', 'state', 'status', 'phone'],
        pageSize: 50,
      },
    ),
  ];
}

/** Signal-based custom views runtime. Construct with createCustomViewsService(). */
export class CustomViewsService {
  private readonly storage: ViewsStorageAdapter;
  private readonly gridId: string;
  private readonly catalogKey: string;

  private userId: string;
  private userDisplayName: string;
  private storageKey: string;

  private readonly currentUserSignal = signal<SwitchUserInput>({
    id: 'demo-user',
    name: 'Alexia Bracken',
  });
  private readonly storeSignal = signal<GridViewsStore | null>(null);
  private readonly catalogSignal = signal<GridViewsCatalog | null>(null);
  private readonly activeViewIdSignal = signal<string>(EXXAT_DEFAULT_VIEW_ID);
  private readonly workingStateSignal = signal<GridViewState | null>(null);

  readonly currentUser = this.currentUserSignal.asReadonly();
  readonly store = this.storeSignal.asReadonly();
  readonly catalog = this.catalogSignal.asReadonly();
  readonly activeViewId = this.activeViewIdSignal.asReadonly();
  readonly workingState = this.workingStateSignal.asReadonly();

  /** Exxat original view + current user's owned views (compact switcher list). */
  readonly myViews = computed(() => {
    const store = this.storeSignal();
    const views = store?.views ?? [];
    const favouriteIds = new Set(store?.favouriteViewIds ?? []);
    const systemViews = views
      .filter((view) => view.isSystem)
      .map((view) => this.withFavouritePreference(view, favouriteIds));
    const personalViews = sortViewsByCreatedAt(
      views
        .filter((view) => !view.isSystem)
        .map((view) => this.withFavouritePreference(view, favouriteIds)),
    );
    return [...systemViews, ...personalViews];
  });

  /**
   * Alias of myViews for existing compact switcher consumers.
   * Prefer myViews / allViews for new UI.
   */
  readonly views = computed(() => this.myViews());

  /** Up to 5 most recently applied views (newest first). */
  readonly recentViews = computed(() => {
    const ids = this.storeSignal()?.recentViewIds ?? [];
    const byId = new Map(this.allViews().map((view) => [view.id, view]));
    const recent: SavedView[] = [];
    for (const id of ids) {
      const view = byId.get(id);
      if (view) recent.push(view);
      if (recent.length >= MAX_RECENT_VIEWS) break;
    }
    if (recent.length > 0) return recent;
    const fallback = this.activeView();
    return fallback ? [fallback] : [];
  });

  /** Owned personal views only (excludes Exxat). */
  readonly personalViews = computed(() =>
    this.myViews().filter((view) => !view.isSystem),
  );

  /** Favourited views from myViews + allViews (unique), ordered by creation date. */
  readonly favouriteViews = computed(() => {
    const ids = new Set(this.storeSignal()?.favouriteViewIds ?? []);
    return sortViewsByCreatedAt(
      this.allViews().filter((view) => ids.has(view.id) || view.isFavourite),
    );
  });

  /**
   * Exxat + catalog of all users' personal views, with the current user's
   * canonical store copies preferred over catalog duplicates.
   */
  readonly allViews = computed(() => {
    const store = this.storeSignal();
    const favouriteIds = new Set(store?.favouriteViewIds ?? []);
    const mine = store?.views ?? [];
    const system =
      mine.find((view) => view.isSystem) ?? createExxatDefaultView(this.gridId);
    const owned = mine
      .filter((view) => !view.isSystem)
      .map((view) => this.withFavouritePreference(view, favouriteIds));
    const ownedIds = new Set(owned.map((view) => view.id));
    const foreign = (this.catalogSignal()?.views ?? [])
      .filter(
        (view) =>
          !view.isSystem &&
          view.id !== EXXAT_DEFAULT_VIEW_ID &&
          !ownedIds.has(view.id),
      )
      .map((view) =>
        this.withFavouritePreference({ ...view, isPinned: false }, favouriteIds),
      );
    return [
      this.withFavouritePreference(system, favouriteIds),
      ...sortViewsByCreatedAt([...owned, ...foreign]),
    ];
  });

  readonly defaultViewId = computed(
    () => this.storeSignal()?.defaultViewId ?? null,
  );
  readonly activeView = computed(() => {
    const id = this.activeViewIdSignal();
    return (
      this.allViews().find((view) => view.id === id) ??
      this.myViews().find((view) => view.id === EXXAT_DEFAULT_VIEW_ID)!
    );
  });
  readonly isModified = computed(() => {
    const active = this.activeView();
    const working = this.workingStateSignal();
    if (!active || !working) return false;
    return !gridStatesEqual(active.state, working);
  });
  readonly canSaveMore = computed(
    () => this.personalViews().length < MAX_VIEWS_PER_GRID,
  );

  readonly ownsActiveView = computed(() => {
    const active = this.activeView();
    return !active.isSystem && active.ownerId === this.currentUserSignal().id;
  });
  readonly activeViewReadOnly = computed(() => {
    const active = this.activeView();
    if (active.isSystem) return false;
    if (active.ownerId === this.currentUserSignal().id) return false;
    return !active.isEditable;
  });
  readonly canEditActiveView = computed(() => !this.activeViewReadOnly());
  /** Owner, or non-owner on a shared editable view — can overwrite via Save changes. */
  readonly canSaveChangesToActive = computed(() => {
    const active = this.activeView();
    if (active.isSystem) return false;
    if (active.ownerId === this.currentUserSignal().id) return true;
    return active.isEditable;
  });

  constructor(options: CustomViewsOptions) {
    this.userId = options.userId ?? 'demo-user';
    this.userDisplayName = options.userDisplayName ?? 'Alexia Bracken';
    this.gridId = options.gridId;
    this.storage = options.storage ?? new LocalStorageViewsAdapter();
    this.storageKey = viewsStorageKey(this.userId, this.gridId);
    this.catalogKey = viewsCatalogKey(this.gridId);
    this.currentUserSignal.set({ id: this.userId, name: this.userDisplayName });
    this.hydrate();
  }

  /**
   * Switch the active local user without replacing signal references.
   * Reloads that user's personal store and re-reads the shared catalog.
   */
  switchUser(user: SwitchUserInput): void {
    this.userId = user.id;
    this.userDisplayName = user.name;
    this.storageKey = viewsStorageKey(this.userId, this.gridId);
    this.currentUserSignal.set({ id: user.id, name: user.name });
    this.hydrate();
  }

  private hydrate(): void {
    const loaded = this.storage.load(this.storageKey) as GridViewsStore | null;
    const store = this.normalizeStore(loaded);
    const catalog = this.normalizeCatalog(
      this.storage.load(this.catalogKey) as GridViewsCatalog | null,
    );
    const syncedCatalog = this.syncOwnedViewsIntoCatalog(store, catalog);

    this.storeSignal.set(store);
    this.catalogSignal.set(syncedCatalog);
    this.storage.save(this.storageKey, store);
    this.storage.save(this.catalogKey, syncedCatalog);

    const defaultId = store.defaultViewId ?? EXXAT_DEFAULT_VIEW_ID;
    const active =
      this.findView(defaultId, store, syncedCatalog) ??
      this.findView(EXXAT_DEFAULT_VIEW_ID, store, syncedCatalog)!;
    this.activeViewIdSignal.set(active.id);
    this.workingStateSignal.set(cloneGridState(active.state));
    this.rememberRecentView(active.id);
  }

  private normalizeStore(loaded: GridViewsStore | null): GridViewsStore {
    const system = createExxatDefaultView(this.gridId);
    if (!loaded || loaded.version !== 1) {
      return {
        version: 1,
        gridId: this.gridId,
        userId: this.userId,
        defaultViewId: null,
        views: [system],
        favouriteViewIds: [],
        recentViewIds: [EXXAT_DEFAULT_VIEW_ID],
      };
    }

    const favouriteViewIds = [
      ...new Set([
        ...(loaded.favouriteViewIds ?? []),
        ...(loaded.pinnedViewIds ?? []),
        ...loaded.views
          .filter((view) => view.isFavourite || view.isPinned)
          .map((view) => view.id),
      ]),
    ];

    if (
      loaded.views.some(
        (view) =>
          (view.id === EXXAT_DEFAULT_VIEW_ID || view.isSystem) &&
          (view.isFavourite || view.isPinned),
      ) &&
      !favouriteViewIds.includes(EXXAT_DEFAULT_VIEW_ID)
    ) {
      favouriteViewIds.push(EXXAT_DEFAULT_VIEW_ID);
    }

    const personal = loaded.views
      .filter((view) => view.id !== EXXAT_DEFAULT_VIEW_ID && !view.isSystem)
      .slice(0, MAX_VIEWS_PER_GRID)
      .map((view) => this.migrateSavedView(view));

    let defaultViewId = loaded.defaultViewId;
    if (
      defaultViewId &&
      defaultViewId !== EXXAT_DEFAULT_VIEW_ID &&
      !personal.some((view) => view.id === defaultViewId)
    ) {
      defaultViewId = null;
    }

    const knownIds = new Set<string>([
      EXXAT_DEFAULT_VIEW_ID,
      ...personal.map((view) => view.id),
      ...(loaded.recentViewIds ?? []),
    ]);
    let recentViewIds = [
      ...new Set(
        (loaded.recentViewIds ?? []).filter((id) => knownIds.has(id)),
      ),
    ].slice(0, MAX_RECENT_VIEWS);
    if (recentViewIds.length === 0) {
      recentViewIds = [defaultViewId ?? EXXAT_DEFAULT_VIEW_ID];
    }

    return {
      version: 1,
      gridId: this.gridId,
      userId: this.userId,
      defaultViewId,
      views: [
        {
          ...system,
          isFavourite: favouriteViewIds.includes(EXXAT_DEFAULT_VIEW_ID),
          isPinned: false,
        },
        ...personal.map((view) => ({
          ...view,
          isFavourite:
            favouriteViewIds.includes(view.id) ||
            Boolean(view.isFavourite) ||
            Boolean(view.isPinned),
          isPinned: false,
        })),
      ],
      favouriteViewIds,
      recentViewIds,
    };
  }

  private migrateSavedView(view: SavedView): SavedView {
    const legacy = view as SavedView & { ownerId?: string; isEditable?: boolean };
    return {
      ...view,
      ownerId: legacy.ownerId ?? this.userId,
      isEditable: legacy.isEditable ?? false,
      createdBy: view.createdBy || this.userDisplayName,
    };
  }

  private normalizeCatalog(loaded: GridViewsCatalog | null): GridViewsCatalog {
    const mockViews = createMockCatalogViews(this.gridId);
    if (!loaded || loaded.version !== 1) {
      return { version: 1, gridId: this.gridId, views: mockViews };
    }

    const mockById = new Map(mockViews.map((view) => [view.id, view]));
    const persistedViews = loaded.views
      .filter(
        (view) =>
          !view.isSystem &&
          view.id !== EXXAT_DEFAULT_VIEW_ID &&
          Boolean(view.id),
      )
      .map((view) => {
        const legacy = view as SavedView & {
          ownerId?: string;
          isEditable?: boolean;
        };
        const mock = mockById.get(view.id);
        return {
          ...view,
          ownerId: legacy.ownerId ?? view.createdBy ?? 'unknown',
          // Keep mock seed editability in sync for demo shared views.
          isEditable: mock?.isEditable ?? legacy.isEditable ?? false,
          isPinned: false,
        };
      });

    const persistedIds = new Set(persistedViews.map((view) => view.id));
    return {
      version: 1,
      gridId: this.gridId,
      views: [
        ...persistedViews,
        ...mockViews.filter((view) => !persistedIds.has(view.id)),
      ],
    };
  }

  private syncOwnedViewsIntoCatalog(
    store: GridViewsStore,
    catalog: GridViewsCatalog,
  ): GridViewsCatalog {
    const owned = store.views.filter((view) => !view.isSystem);
    const ownedIds = new Set(owned.map((view) => view.id));
    const others = catalog.views.filter((view) => !ownedIds.has(view.id));
    const catalogOwned = owned.map((view) => this.toCatalogView(view));
    return {
      version: 1,
      gridId: this.gridId,
      views: [...others, ...catalogOwned],
    };
  }

  private toCatalogView(view: SavedView): SavedView {
    return {
      ...structuredClone(view),
      isSystem: false,
      isPinned: false,
    };
  }

  private withFavouritePreference(
    view: SavedView,
    favouriteIds: Set<string>,
  ): SavedView {
    const isFavourite = favouriteIds.has(view.id) || Boolean(view.isFavourite);
    if (view.isFavourite === isFavourite && !view.isPinned) return view;
    return { ...view, isFavourite, isPinned: false };
  }

  private findView(
    viewId: string,
    store: GridViewsStore | null = this.storeSignal(),
    catalog: GridViewsCatalog | null = this.catalogSignal(),
  ): SavedView | undefined {
    const fromStore = store?.views.find((view) => view.id === viewId);
    if (fromStore) {
      const favouriteIds = new Set(store?.favouriteViewIds ?? []);
      return this.withFavouritePreference(fromStore, favouriteIds);
    }
    const fromCatalog = catalog?.views.find((view) => view.id === viewId);
    if (fromCatalog) {
      const favouriteIds = new Set(store?.favouriteViewIds ?? []);
      return this.withFavouritePreference(fromCatalog, favouriteIds);
    }
    return undefined;
  }

  private persistStore(store: GridViewsStore): void {
    this.storeSignal.set(store);
    this.storage.save(this.storageKey, store);
  }

  private persistCatalog(catalog: GridViewsCatalog): void {
    this.catalogSignal.set(catalog);
    this.storage.save(this.catalogKey, catalog);
  }

  private upsertCatalogView(view: SavedView): void {
    const catalog = this.catalogSignal() ?? {
      version: 1 as const,
      gridId: this.gridId,
      views: [],
    };
    const entry = this.toCatalogView(view);
    const views = catalog.views.some((item) => item.id === entry.id)
      ? catalog.views.map((item) => (item.id === entry.id ? entry : item))
      : [...catalog.views, entry];
    this.persistCatalog({ ...catalog, views });
  }

  private removeCatalogView(viewId: string): void {
    const catalog = this.catalogSignal();
    if (!catalog) return;
    this.persistCatalog({
      ...catalog,
      views: catalog.views.filter((view) => view.id !== viewId),
    });
  }

  private assertOwnsView(view: SavedView, action: string): void {
    if (view.isSystem || view.ownerId !== this.userId) {
      throw new Error(`Only the owner can ${action} this view.`);
    }
  }

  getWorkingState(): GridViewState {
    return cloneGridState(this.workingStateSignal()!);
  }

  patchWorkingState(patch: Partial<GridViewState>): void {
    const current = this.workingStateSignal()!;
    this.workingStateSignal.set({
      ...current,
      ...patch,
      filters: patch.filters ?? current.filters,
      columns: patch.columns ?? current.columns,
      sort: patch.sort === undefined ? current.sort : patch.sort,
    });
  }

  setWorkingState(state: GridViewState): void {
    this.workingStateSignal.set(cloneGridState(state));
  }

  applyView(viewId: string): ApplyViewResult {
    const view = this.findView(viewId);
    if (!view) {
      return this.applyView(EXXAT_DEFAULT_VIEW_ID);
    }

    const result = sanitizeViewState(view.state);
    this.activeViewIdSignal.set(view.id);
    this.workingStateSignal.set(cloneGridState(result.state));
    this.rememberRecentView(view.id);
    return result;
  }

  private rememberRecentView(viewId: string): void {
    const store = this.storeSignal();
    if (!store) return;
    const recentViewIds = [
      viewId,
      ...(store.recentViewIds ?? []).filter((id) => id !== viewId),
    ].slice(0, MAX_RECENT_VIEWS);
    if (
      recentViewIds.length === (store.recentViewIds ?? []).length &&
      recentViewIds.every((id, index) => id === store.recentViewIds?.[index])
    ) {
      return;
    }
    this.persistStore({ ...store, recentViewIds });
  }

  discardChanges(): void {
    const active = this.activeView();
    this.workingStateSignal.set(cloneGridState(active.state));
  }

  saveChanges(): SavedView {
    const active = this.activeView();
    if (active.isSystem) {
      throw new Error('Cannot update the Exxat original view.');
    }
    if (!this.canSaveChangesToActive()) {
      throw new Error('Only the owner can save changes to this view.');
    }

    const now = new Date().toISOString();
    const state = cloneGridState(this.workingStateSignal()!);
    const updated: SavedView = {
      ...active,
      state,
      updatedAt: now,
      isPinned: false,
    };

    if (active.ownerId === this.userId) {
      const store = this.storeSignal()!;
      const views = store.views.map((view) =>
        view.id === active.id
          ? { ...view, state, updatedAt: now }
          : view,
      );
      const ownedUpdated = views.find((view) => view.id === active.id)!;
      this.persistStore({ ...store, views });
      this.upsertCatalogView(ownedUpdated);
      this.activeViewIdSignal.set(active.id);
      this.workingStateSignal.set(cloneGridState(state));
      return ownedUpdated;
    }

    // Foreign editable: write catalog + owner's personal store so hydrates stay in sync.
    this.upsertCatalogView(updated);
    this.patchOwnerStoreView(updated);
    this.activeViewIdSignal.set(active.id);
    this.workingStateSignal.set(cloneGridState(state));
    return updated;
  }

  private patchOwnerStoreView(updated: SavedView): void {
    const ownerKey = viewsStorageKey(updated.ownerId, this.gridId);
    const loaded = this.storage.load(ownerKey) as GridViewsStore | null;
    if (!loaded || loaded.version !== 1) return;
    if (!loaded.views.some((view) => view.id === updated.id)) return;
    const views = loaded.views.map((view) =>
      view.id === updated.id
        ? {
            ...view,
            name: updated.name,
            state: cloneGridState(updated.state),
            updatedAt: updated.updatedAt,
            isEditable: updated.isEditable,
          }
        : view,
    );
    this.storage.save(ownerKey, { ...loaded, views });
  }

  saveAsNew(name: string): SavedView {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('View name is required.');
    }
    if (!this.canSaveMore()) {
      throw new Error(
        `You can save up to ${MAX_VIEWS_PER_GRID} personal views for this grid.`,
      );
    }
    if (this.isNameTaken(trimmed)) {
      throw new Error('A view with this name already exists.');
    }

    const now = new Date().toISOString();
    const view: SavedView = {
      id: crypto.randomUUID(),
      name: trimmed,
      gridId: this.gridId,
      state: cloneGridState(this.workingStateSignal()!),
      ownerId: this.userId,
      isEditable: false,
      createdBy: this.userDisplayName,
      createdAt: now,
      updatedAt: now,
    };

    const store = this.storeSignal()!;
    this.persistStore({ ...store, views: [...store.views, view] });
    this.upsertCatalogView(view);
    this.activeViewIdSignal.set(view.id);
    this.rememberRecentView(view.id);
    return view;
  }

  renameView(viewId: string, name: string): SavedView {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('View name is required.');
    }
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      throw new Error('Cannot rename the Exxat original view.');
    }
    if (this.isNameTaken(trimmed, viewId)) {
      throw new Error('A view with this name already exists.');
    }

    const store = this.storeSignal()!;
    const existing = store.views.find((view) => view.id === viewId);
    if (existing) {
      this.assertOwnsView(existing, 'rename');
      const views = store.views.map((view) =>
        view.id === viewId
          ? { ...view, name: trimmed, updatedAt: new Date().toISOString() }
          : view,
      );
      const updated = views.find((view) => view.id === viewId)!;
      this.persistStore({ ...store, views });
      this.upsertCatalogView(updated);
      return updated;
    }

    const foreign = this.catalogSignal()?.views.find((view) => view.id === viewId);
    if (!foreign) {
      throw new Error('View not found.');
    }
    if (!foreign.isEditable) {
      throw new Error('Only the owner can rename this view.');
    }

    const updated: SavedView = {
      ...foreign,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    };
    this.upsertCatalogView(updated);
    this.patchOwnerStoreView(updated);
    return updated;
  }

  setEditable(viewId: string, isEditable: boolean): SavedView {
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      throw new Error('Cannot change editability of the Exxat original view.');
    }

    const store = this.storeSignal()!;
    const existing = store.views.find((view) => view.id === viewId);
    if (!existing) {
      throw new Error('Only the owner can change editability of this view.');
    }
    this.assertOwnsView(existing, 'change editability of');

    const views = store.views.map((view) =>
      view.id === viewId
        ? {
            ...view,
            isEditable,
            updatedAt: new Date().toISOString(),
          }
        : view,
    );
    const updated = views.find((view) => view.id === viewId)!;
    this.persistStore({ ...store, views });
    this.upsertCatalogView(updated);
    return updated;
  }

  toggleFavourite(viewId: string): SavedView {
    const store = this.storeSignal()!;
    const view = this.findView(viewId);
    if (!view) {
      throw new Error('View not found.');
    }

    const favouriteViewIds = new Set(store.favouriteViewIds ?? []);
    const currentlyFavourite =
      favouriteViewIds.has(viewId) || Boolean(view.isFavourite);
    if (currentlyFavourite) {
      favouriteViewIds.delete(viewId);
    } else {
      favouriteViewIds.add(viewId);
    }
    const nextFavourites = [...favouriteViewIds];
    const now = new Date().toISOString();

    const views = store.views.map((item) => ({
      ...item,
      isFavourite: nextFavourites.includes(item.id),
      isPinned: false,
      updatedAt:
        item.id === viewId && !item.isSystem ? now : item.updatedAt,
    }));

    // Keep favourites for foreign views even when not in personal store.
    this.persistStore({
      ...store,
      views,
      favouriteViewIds: nextFavourites,
      pinnedViewIds: undefined,
    });

    return this.withFavouritePreference(view, new Set(nextFavourites));
  }

  /** @deprecated Use toggleFavourite */
  togglePinned(viewId: string): SavedView {
    return this.toggleFavourite(viewId);
  }

  deleteView(viewId: string): { revertedToDefault: boolean } {
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      throw new Error('Cannot delete the Exxat original view.');
    }

    const store = this.storeSignal()!;
    const existing = store.views.find((view) => view.id === viewId);
    const foreign = !existing
      ? this.catalogSignal()?.views.find((view) => view.id === viewId)
      : undefined;

    if (existing?.isSystem) {
      throw new Error('Cannot delete the Exxat original view.');
    }

    if (existing) {
      this.assertOwnsView(existing, 'delete');
    } else if (!foreign) {
      throw new Error('View not found.');
    }

    const wasDefault = store.defaultViewId === viewId;
    const wasActive = this.activeViewIdSignal() === viewId;
    const views = store.views.filter((view) => view.id !== viewId);
    const favouriteViewIds = (store.favouriteViewIds ?? []).filter(
      (id) => id !== viewId,
    );
    const recentViewIds = (store.recentViewIds ?? []).filter(
      (id) => id !== viewId,
    );

    this.persistStore({
      ...store,
      views,
      favouriteViewIds,
      recentViewIds,
      defaultViewId: wasDefault ? null : store.defaultViewId,
    });
    this.removeCatalogView(viewId);

    // If deleting someone else's view, also remove from their personal store.
    if (foreign && foreign.ownerId !== this.userId) {
      this.removeFromOwnerStore(foreign.ownerId, viewId);
    }

    if (wasActive || wasDefault) {
      this.applyView(EXXAT_DEFAULT_VIEW_ID);
      return { revertedToDefault: true };
    }

    return { revertedToDefault: false };
  }

  private removeFromOwnerStore(ownerId: string, viewId: string): void {
    const ownerKey = viewsStorageKey(ownerId, this.gridId);
    const loaded = this.storage.load(ownerKey) as GridViewsStore | null;
    if (!loaded || loaded.version !== 1) return;
    if (!loaded.views.some((view) => view.id === viewId)) return;
    this.storage.save(ownerKey, {
      ...loaded,
      views: loaded.views.filter((view) => view.id !== viewId),
      favouriteViewIds: (loaded.favouriteViewIds ?? loaded.pinnedViewIds ?? []).filter(
        (id) => id !== viewId,
      ),
      defaultViewId:
        loaded.defaultViewId === viewId ? null : loaded.defaultViewId,
    });
  }

  setDefault(viewId: string | null): void {
    const store = this.storeSignal()!;
    if (viewId && viewId !== EXXAT_DEFAULT_VIEW_ID) {
      const owned = store.views.find((view) => view.id === viewId);
      const foreign = this.catalogSignal()?.views.find(
        (view) => view.id === viewId,
      );
      const target = owned ?? foreign;
      if (!target || target.isSystem) {
        throw new Error('View not found.');
      }
    }
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      this.persistStore({ ...store, defaultViewId: null });
      return;
    }
    this.persistStore({ ...store, defaultViewId: viewId });
  }

  clearDefault(): void {
    this.setDefault(null);
  }

  isNameTaken(name: string, excludingId?: string): boolean {
    const normalized = name.trim().toLowerCase();
    return this.allViews().some(
      (view) =>
        view.id !== excludingId &&
        view.name.trim().toLowerCase() === normalized,
    );
  }

  /** Next available name like "Foo", "Foo (2)", "Foo (3)", … within my views. */
  suggestUniqueName(baseName: string, excludingId?: string): string {
    const trimmed = baseName.trim() || 'My view';
    if (!this.isNameTaken(trimmed, excludingId)) return trimmed;
    let index = 2;
    while (this.isNameTaken(`${trimmed} (${index})`, excludingId)) {
      index += 1;
    }
    return `${trimmed} (${index})`;
  }

  /** Another of my personal views with the same grid state as current working state. */
  findViewWithSameState(excludingId?: string): SavedView | null {
    const working = this.workingStateSignal();
    if (!working) return null;
    return (
      this.personalViews().find(
        (view) =>
          view.id !== excludingId && gridStatesEqual(view.state, working),
      ) ?? null
    );
  }

  isDefault(viewId: string): boolean {
    const defaultId = this.defaultViewId();
    if (!defaultId) {
      return viewId === EXXAT_DEFAULT_VIEW_ID;
    }
    return defaultId === viewId;
  }

  isOwnedView(view: SavedView): boolean {
    return !view.isSystem && view.ownerId === this.userId;
  }
}

export function createCustomViewsService(
  options: CustomViewsOptions,
): CustomViewsService {
  return new CustomViewsService(options);
}