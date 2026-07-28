import { computed, signal } from '@angular/core';
import {
  ApplyViewResult,
  EXXAT_DEFAULT_VIEW_ID,
  GridViewState,
  GridViewsCatalog,
  GridViewsStore,
  LOCATIONS_GRID_ID,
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

  /** Exxat View + current user's owned views (compact switcher list). */
  readonly myViews = computed(() => {
    const store = this.storeSignal();
    const views = store?.views ?? [];
    const pinnedIds = new Set(store?.pinnedViewIds ?? []);
    const systemViews = views
      .filter((view) => view.isSystem)
      .map((view) => this.withPinPreference(view, pinnedIds));
    const personalViews = views
      .filter((view) => !view.isSystem)
      .map((view) => this.withPinPreference(view, pinnedIds));
    const pinnedPersonalViews = personalViews.filter((view) => view.isPinned);
    const unpinnedPersonalViews = personalViews.filter((view) => !view.isPinned);
    return [
      ...pinnedPersonalViews,
      ...systemViews,
      ...unpinnedPersonalViews,
    ];
  });

  /**
   * Alias of myViews for existing compact switcher consumers.
   * Prefer myViews / allViews for new UI.
   */
  readonly views = computed(() => this.myViews());

  /** Owned personal views only (excludes Exxat). */
  readonly personalViews = computed(() =>
    this.myViews().filter((view) => !view.isSystem),
  );

  /**
   * Exxat + catalog of all users' personal views, with the current user's
   * canonical store copies preferred over catalog duplicates.
   */
  readonly allViews = computed(() => {
    const store = this.storeSignal();
    const pinnedIds = new Set(store?.pinnedViewIds ?? []);
    const mine = store?.views ?? [];
    const system =
      mine.find((view) => view.isSystem) ?? createExxatDefaultView(this.gridId);
    const owned = mine
      .filter((view) => !view.isSystem)
      .map((view) => this.withPinPreference(view, pinnedIds));
    const pinnedOwned = owned.filter((view) => view.isPinned);
    const unpinnedOwned = owned.filter((view) => !view.isPinned);
    const ownedIds = new Set(owned.map((view) => view.id));
    const foreign = (this.catalogSignal()?.views ?? [])
      .filter(
        (view) =>
          !view.isSystem &&
          view.id !== EXXAT_DEFAULT_VIEW_ID &&
          !ownedIds.has(view.id),
      )
      .map((view) => ({ ...view, isPinned: false }));
    return [
      ...pinnedOwned,
      this.withPinPreference(system, pinnedIds),
      ...unpinnedOwned,
      ...foreign,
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
        pinnedViewIds: [],
      };
    }

    const pinnedViewIds = [
      ...new Set([
        ...(loaded.pinnedViewIds ?? []),
        ...loaded.views
          .filter((view) => view.isPinned)
          .map((view) => view.id),
      ]),
    ];

    if (
      loaded.views.some(
        (view) =>
          (view.id === EXXAT_DEFAULT_VIEW_ID || view.isSystem) && view.isPinned,
      ) &&
      !pinnedViewIds.includes(EXXAT_DEFAULT_VIEW_ID)
    ) {
      pinnedViewIds.push(EXXAT_DEFAULT_VIEW_ID);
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

    return {
      version: 1,
      gridId: this.gridId,
      userId: this.userId,
      defaultViewId,
      views: [
        {
          ...system,
          isPinned: pinnedViewIds.includes(EXXAT_DEFAULT_VIEW_ID),
        },
        ...personal.map((view) => ({
          ...view,
          isPinned: pinnedViewIds.includes(view.id) || Boolean(view.isPinned),
        })),
      ],
      pinnedViewIds,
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
        return {
          ...view,
          ownerId: legacy.ownerId ?? view.createdBy ?? 'unknown',
          isEditable: legacy.isEditable ?? false,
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

  private withPinPreference(view: SavedView, pinnedIds: Set<string>): SavedView {
    const isPinned = pinnedIds.has(view.id) || Boolean(view.isPinned);
    if (view.isPinned === isPinned) return view;
    return { ...view, isPinned };
  }

  private findView(
    viewId: string,
    store: GridViewsStore | null = this.storeSignal(),
    catalog: GridViewsCatalog | null = this.catalogSignal(),
  ): SavedView | undefined {
    const fromStore = store?.views.find((view) => view.id === viewId);
    if (fromStore) {
      const pinnedIds = new Set(store?.pinnedViewIds ?? []);
      return this.withPinPreference(fromStore, pinnedIds);
    }
    return catalog?.views.find((view) => view.id === viewId);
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

  private assertCanMutateWorkingState(): void {
    if (this.activeViewReadOnly()) {
      throw new Error(
        'This shared view is read-only. Save as New to keep your changes.',
      );
    }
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
    this.assertCanMutateWorkingState();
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
    this.assertCanMutateWorkingState();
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
    return result;
  }

  discardChanges(): void {
    const active = this.activeView();
    this.workingStateSignal.set(cloneGridState(active.state));
  }

  saveChanges(): SavedView {
    const active = this.activeView();
    if (active.isSystem) {
      throw new Error('Cannot update the Exxat View.');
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
    return view;
  }

  renameView(viewId: string, name: string): SavedView {
    const trimmed = name.trim();
    if (!trimmed) {
      throw new Error('View name is required.');
    }
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      throw new Error('Cannot rename the Exxat View.');
    }
    if (this.isNameTaken(trimmed, viewId)) {
      throw new Error('A view with this name already exists.');
    }

    const store = this.storeSignal()!;
    const existing = store.views.find((view) => view.id === viewId);
    if (!existing) {
      throw new Error('Only the owner can rename this view.');
    }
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

  setEditable(viewId: string, isEditable: boolean): SavedView {
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      throw new Error('Cannot change editability of the Exxat View.');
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

  togglePinned(viewId: string): SavedView {
    const store = this.storeSignal()!;
    const ownedOrSystem = store.views.find((item) => item.id === viewId);

    if (!ownedOrSystem) {
      const foreign = this.catalogSignal()?.views.find(
        (item) => item.id === viewId,
      );
      if (foreign) {
        throw new Error('Foreign views cannot be pinned.');
      }
      throw new Error('View not found.');
    }

    const pinnedViewIds = new Set(store.pinnedViewIds ?? []);
    const currentlyPinned =
      pinnedViewIds.has(viewId) || Boolean(ownedOrSystem.isPinned);
    if (currentlyPinned) {
      pinnedViewIds.delete(viewId);
    } else {
      pinnedViewIds.add(viewId);
    }
    const nextPinned = [...pinnedViewIds];
    const now = new Date().toISOString();

    const views = store.views.map((item) => ({
      ...item,
      isPinned: nextPinned.includes(item.id),
      updatedAt:
        item.id === viewId && !item.isSystem ? now : item.updatedAt,
    }));

    this.persistStore({ ...store, views, pinnedViewIds: nextPinned });

    const updated = views.find((item) => item.id === viewId)!;
    if (!updated.isSystem) {
      this.upsertCatalogView(updated);
    }
    return updated;
  }

  deleteView(viewId: string): { revertedToDefault: boolean } {
    if (viewId === EXXAT_DEFAULT_VIEW_ID) {
      throw new Error('Cannot delete the Exxat View.');
    }

    const store = this.storeSignal()!;
    const existing = store.views.find((view) => view.id === viewId);
    if (!existing) {
      throw new Error('Only the owner can delete this view.');
    }
    if (existing.isSystem) {
      throw new Error('Cannot delete the Exxat View.');
    }
    this.assertOwnsView(existing, 'delete');

    const wasDefault = store.defaultViewId === viewId;
    const wasActive = this.activeViewIdSignal() === viewId;
    const views = store.views.filter((view) => view.id !== viewId);
    const pinnedViewIds = (store.pinnedViewIds ?? []).filter(
      (id) => id !== viewId,
    );

    // Deleting the personal default clears it so Exxat View becomes default.
    this.persistStore({
      ...store,
      views,
      pinnedViewIds,
      defaultViewId: wasDefault ? null : store.defaultViewId,
    });
    this.removeCatalogView(viewId);

    if (wasActive || wasDefault) {
      this.applyView(EXXAT_DEFAULT_VIEW_ID);
      return { revertedToDefault: true };
    }

    return { revertedToDefault: false };
  }

  setDefault(viewId: string | null): void {
    const store = this.storeSignal()!;
    if (viewId && viewId !== EXXAT_DEFAULT_VIEW_ID) {
      const owned = store.views.find((view) => view.id === viewId);
      if (owned && !owned.isSystem) {
        if (owned.ownerId !== this.userId) {
          throw new Error('Foreign views cannot be set as default.');
        }
      } else {
        const foreign = this.catalogSignal()?.views.find(
          (view) => view.id === viewId,
        );
        if (foreign) {
          throw new Error('Foreign views cannot be set as default.');
        }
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
    return this.myViews().some(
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