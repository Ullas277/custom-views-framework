import { Component, computed, HostListener, inject, signal } from '@angular/core';
import {
  CustomViewsService,
  DEFAULT_DYNAMIC_CONTEXT,
  EXXAT_DEFAULT_VIEW_ID,
  FilterValue,
  GridViewState,
  LOCATIONS_GRID_ID,
  LOCATION_COLUMN_IDS,
  SavedView,
  ToastService,
  createCustomViewsService,
  resolveFilterValue,
  countUnsavedChanges,
} from './custom-views';
import { ConfirmDialogComponent } from './custom-views/components/confirm-dialog';
import { ManageViewsDrawerComponent } from './custom-views/components/manage-views-drawer';
import { SaveViewDialogComponent } from './custom-views/components/save-view-dialog';
import { SharedSaveConfirmDialogComponent } from './custom-views/components/shared-save-confirm-dialog';
import { ToastHostComponent } from './custom-views/components/toast-host';
import { UnsavedChangesDialogComponent } from './custom-views/components/unsaved-changes-dialog';
import { ViewSwitcherComponent } from './custom-views/components/view-switcher';
import {
  LOCATION_COLUMN_LABELS,
  Location,
  SAMPLE_LOCATIONS,
} from './locations/location.model';

interface FilterCategoryDefinition {
  id: string;
  label: string;
  field: string;
  options: string[];
}

type PendingLeaveAction =
  | { type: 'applyView'; viewId: string }
  | { type: 'saveViewRequested'; viewId: string }
  | { type: 'switchUser'; user: { id: string; name: string } };

@Component({
  selector: 'app-root',
  imports: [
    ViewSwitcherComponent,
    SaveViewDialogComponent,
    ManageViewsDrawerComponent,
    ConfirmDialogComponent,
    SharedSaveConfirmDialogComponent,
    UnsavedChangesDialogComponent,
    ToastHostComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly toast = inject(ToastService);
  protected readonly tabs = [
    'Setup',
    'Sites',
    'Locations',
    'Personnel',
    'Contracts',
    'Emails',
    'Explore Locations',
    'Reports',
  ];

  protected readonly columnLabels = LOCATION_COLUMN_LABELS;
  protected readonly allColumnIds = LOCATION_COLUMN_IDS;
  protected readonly pageSizeOptions = [25, 50, 100, 200];
  protected readonly dynamicContext = DEFAULT_DYNAMIC_CONTEXT;
  protected readonly filterCategories: FilterCategoryDefinition[] = [
    { id: 'status', label: 'Status', field: 'status', options: ['Active', 'Inactive'] },
    { id: 'state', label: 'State', field: 'state', options: ['AZ', 'CA', 'IL', 'MD', 'OR', 'TX', 'VA'] },
    {
      id: 'location-area',
      label: 'Location Area',
      field: 'city',
      options: ['Arcadia', 'Avondale', 'Baltimore', 'Dallas', 'Long Beach', 'Phoenix', 'Santa Monica'],
    },
    {
      id: 'programs',
      label: 'Programs',
      field: 'programs',
      options: ['DPT', 'MD', 'Nursing', 'OT', 'PA', 'Speech Language Pathology'],
    },
    {
      id: 'location-settings',
      label: 'Location Settings',
      field: 'site',
      options: ['3D Physical Therapy - Pampa', 'ATI Physical Therapy', 'Ability Center', 'Abundant Health*', 'Ecos Health', 'Upstream Rehab'],
    },
    { id: 'tags', label: 'Tags', field: 'tags', options: [] },
    { id: 'categories', label: 'Categories', field: 'categories', options: [] },
    { id: 'covered-contract', label: 'Covered By Contract', field: 'contract', options: ['Covered', 'Not covered'] },
    { id: 'linked-exxatone', label: 'Linked with ExxatOne', field: 'linkedExxatOne', options: ['Linked', 'Not linked'] },
  ];

  protected readonly locations = SAMPLE_LOCATIONS;
  protected readonly currentPage = signal(1);
  protected readonly filtersOpen = signal(false);
  protected readonly filtersClosing = signal(false);
  protected readonly selectedFilterCategoryId = signal('status');
  protected readonly draftFilters = signal<Record<string, FilterValue>>({});
  protected readonly columnsOpen = signal(false);
  protected readonly columnsClosing = signal(false);
  protected readonly draftColumns = signal<string[]>([]);
  protected readonly addColumnMenuOpen = signal(false);
  protected readonly dragColumnId = signal<string | null>(null);
  protected readonly saveDialogOpen = signal(false);
  protected readonly manageOpen = signal(false);
  protected readonly manageInitialTab = signal<'my' | 'favourites' | 'all'>('my');
  protected readonly saveError = signal<string | null>(null);
  protected readonly deleteTarget = signal<SavedView | null>(null);
  protected readonly userMenuOpen = signal(false);
  protected readonly viewOptionsOpen = signal(false);
  protected readonly renameDialogOpen = signal(false);
  protected readonly renameDraft = signal('');
  protected readonly renameError = signal<string | null>(null);
  protected readonly unsavedLeaveOpen = signal(false);
  protected readonly sharedSaveConfirmOpen = signal(false);
  protected readonly resetConfirmOpen = signal(false);
  protected readonly readOnlySaveConfirmOpen = signal(false);
  private readonly pendingLeave = signal<PendingLeaveAction | null>(null);
  private readonly pendingAfterSharedSave = signal<PendingLeaveAction | null>(null);
  private readonly pendingAfterSaveAsNew = signal<PendingLeaveAction | null>(null);

  protected readonly demoUsers = [
    { id: 'alexia-bracken', name: 'Alexia Bracken' },
    { id: 'jordan-lee', name: 'Jordan Lee' },
  ] as const;

  private readonly viewsService: CustomViewsService = createCustomViewsService({
    gridId: LOCATIONS_GRID_ID,
    userId: 'alexia-bracken',
    userDisplayName: 'Alexia Bracken',
  });

  protected readonly currentUser = this.viewsService.currentUser;
  protected readonly views = this.viewsService.myViews;
  protected readonly myViews = this.viewsService.myViews;
  protected readonly allViews = this.viewsService.allViews;
  protected readonly recentViews = this.viewsService.recentViews;
  protected readonly favouriteViews = this.viewsService.favouriteViews;
  protected readonly personalViews = this.viewsService.personalViews;
  protected readonly favouriteViewIds = computed(() =>
    this.favouriteViews().map((view) => view.id),
  );
  protected readonly activeView = this.viewsService.activeView;
  protected readonly activeViewId = this.viewsService.activeViewId;
  protected readonly defaultViewId = this.viewsService.defaultViewId;
  protected readonly isModified = this.viewsService.isModified;
  protected readonly unsavedChangeCount = computed(() => {
    const active = this.activeView();
    const working = this.workingState();
    if (!active || !working || !this.isModified()) return 0;
    return countUnsavedChanges(active.state, working);
  });
  protected readonly unsavedChangesLabel = computed(() => {
    const count = this.unsavedChangeCount();
    if (count <= 0) return '';
    return count === 1
      ? '(1 unsaved change)'
      : `(${count} unsaved changes)`;
  });
  protected readonly canSaveMore = this.viewsService.canSaveMore;
  protected readonly workingState = this.viewsService.workingState;
  protected readonly ownsActiveView = this.viewsService.ownsActiveView;
  protected readonly activeViewReadOnly = this.viewsService.activeViewReadOnly;
  protected readonly canEditActiveView = this.viewsService.canEditActiveView;
  protected readonly canSaveChangesToActive = this.viewsService.canSaveChangesToActive;
  protected readonly isForeignActiveView = computed(() => {
    const active = this.activeView();
    return !active.isSystem && active.ownerId !== this.currentUser().id;
  });
  protected readonly isForeignEditableActive = computed(
    () => this.isForeignActiveView() && this.activeView().isEditable,
  );
  protected readonly isForeignReadOnlyActive = computed(
    () => this.isForeignActiveView() && !this.activeView().isEditable,
  );
  /** Filter-bar fork CTA hidden — toolbar CTAs cover save paths. */
  protected readonly showFilterBarSaveThisView = computed(() => false);
  /** Toolbar CTAs always visible for editable contexts and foreign views. */
  protected readonly showDirtyCtas = computed(
    () => this.canEditActiveView() || this.isForeignActiveView(),
  );
  protected readonly saveChangesEnabled = computed(
    () =>
      this.isModified() &&
      (this.canSaveChangesToActive() || this.isForeignReadOnlyActive()),
  );
  protected readonly saveAsNewEnabled = computed(() => {
    if (!this.canSaveMore()) return false;
    return this.isModified();
  });
  protected readonly showOwnedDirtyCtas = computed(() => this.ownsActiveView());
  protected readonly showForeignEditableCtas = computed(
    () => this.isForeignEditableActive(),
  );
  protected readonly showForeignReadOnlyCtas = computed(
    () => this.isForeignReadOnlyActive(),
  );
  protected readonly showExxatDirtyCtas = computed(() => this.activeView().isSystem);
  protected readonly canSaveFromLeaveDialog = computed(
    () => this.canSaveChangesToActive() || this.canSaveMore(),
  );
  protected readonly sameStateHint = computed(() => {
    if (!this.saveDialogOpen()) return null;
    const match = this.viewsService.findViewWithSameState();
    return match
      ? `You already have a view with these filters: “${match.name}”.`
      : null;
  });
  protected readonly suggestedSaveName = computed(() => '');
  protected readonly isNameTakenFn = (name: string, excludingId?: string) =>
    this.viewsService.isNameTaken(name, excludingId);
  protected readonly suggestUniqueNameFn = (name: string) =>
    this.viewsService.suggestUniqueName(name);

  protected readonly isActiveDefault = computed(() =>
    this.viewsService.isDefault(this.activeViewId()),
  );

  protected readonly isActiveFavourite = computed(() => {
    const active = this.activeView();
    return this.favouriteViews().some((view) => view.id === active.id) || Boolean(active.isFavourite);
  });

  protected readonly activeFilterCount = computed(
    () => Object.keys(this.workingState()?.filters ?? {}).length,
  );

  protected readonly activeFilterEntries = computed(
    () => Object.entries(this.workingState()?.filters ?? {}) as [string, FilterValue][],
  );

  protected readonly selectedFilterCategory = computed(
    () =>
      this.filterCategories.find(
        (category) => category.id === this.selectedFilterCategoryId(),
      ) ?? this.filterCategories[0],
  );

  protected readonly draftSelectionCount = computed(
    () => Object.keys(this.draftFilters()).length,
  );

  protected readonly filteredLocations = computed(() => {
    const state = this.workingState();
    if (!state) return this.locations;

    let rows = [...this.locations];
    const query = state.searchTerm.trim().toLowerCase();
    if (query) {
      rows = rows.filter((location) =>
        Object.values(location).some((value) =>
          String(value).toLowerCase().includes(query),
        ),
      );
    }

    for (const [field, filter] of Object.entries(state.filters)) {
      const resolved = resolveFilterValue(filter, this.dynamicContext);
      const values = Array.isArray(resolved) ? resolved : [resolved];
      rows = rows.filter((location) => {
        const cell = String(location[field as keyof Location] ?? '');
        return values.some((value) =>
          cell.toLowerCase().includes(value.toLowerCase()),
        );
      });
    }

    if (state.sort) {
      const { columnId, direction } = state.sort;
      const factor = direction === 'asc' ? 1 : -1;
      rows.sort((a, b) => {
        const left = String(a[columnId as keyof Location] ?? '');
        const right = String(b[columnId as keyof Location] ?? '');
        return left.localeCompare(right, undefined, { sensitivity: 'base' }) * factor;
      });
    }

    return rows;
  });

  protected readonly pagedLocations = computed(() => {
    const state = this.workingState();
    const pageSize = state?.pageSize ?? 100;
    const page = this.currentPage();
    const start = (page - 1) * pageSize;
    return this.filteredLocations().slice(start, start + pageSize);
  });

  protected readonly totalPages = computed(() => {
    const pageSize = this.workingState()?.pageSize ?? 100;
    return Math.max(1, Math.ceil(this.filteredLocations().length / pageSize));
  });

  protected readonly pageRangeLabel = computed(() => {
    const total = this.filteredLocations().length;
    if (total === 0) return '0 - 0 of 0';
    const pageSize = this.workingState()?.pageSize ?? 100;
    const page = this.currentPage();
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(page * pageSize, total);
    return `${start} - ${end} of ${total}`;
  });

  protected readonly visibleColumns = computed(
    () => this.workingState()?.columns ?? [...LOCATION_COLUMN_IDS],
  );

  protected readonly hiddenColumns = computed(() =>
    this.allColumnIds.filter((id) => !this.draftColumns().includes(id)),
  );

  protected readonly columnsDirty = computed(() => {
    const current = this.visibleColumns();
    const draft = this.draftColumns();
    if (current.length !== draft.length) return true;
    return current.some((id, index) => id !== draft[index]);
  });

  protected readonly statusFilter = computed(() => {
    const filter = this.workingState()?.filters['status'];
    if (!filter) return '';
    if (filter.kind === 'dynamic') return `dynamic:${filter.token}`;
    return Array.isArray(filter.value) ? filter.value[0] : filter.value;
  });

  protected readonly cohortFilter = computed(() => {
    const filter = this.workingState()?.filters['cohort'];
    if (!filter) return '';
    if (filter.kind === 'dynamic') return `dynamic:${filter.token}`;
    return Array.isArray(filter.value) ? filter.value[0] : filter.value;
  });

  protected readonly stateFilter = computed(() => {
    const filter = this.workingState()?.filters['state'];
    if (!filter || filter.kind === 'dynamic') return '';
    return Array.isArray(filter.value) ? filter.value[0] : filter.value;
  });

  protected cellValue(location: Location, columnId: string): string {
    return String(location[columnId as keyof Location] ?? '');
  }

  protected updateSearch(event: Event): void {
    this.patchState({
      searchTerm: (event.target as HTMLInputElement).value,
    });
  }

  protected clearSearch(): void {
    this.patchState({ searchTerm: '' });
  }

  protected openFilters(): void {
    this.draftFilters.set(structuredClone(this.workingState()?.filters ?? {}));
    this.selectedFilterCategoryId.set('status');
    this.closeColumnsImmediate();
    this.filtersClosing.set(false);
    this.filtersOpen.set(true);
  }

  protected closeFilters(): void {
    if (this.filtersClosing()) return;
    this.filtersClosing.set(true);
    window.setTimeout(() => {
      this.filtersOpen.set(false);
      this.filtersClosing.set(false);
    }, 220);
  }

  protected applyFilters(): void {
    this.patchState({ filters: structuredClone(this.draftFilters()) });
    this.closeFilters();
  }

  protected resetDraftFilters(): void {
    this.draftFilters.set({});
  }

  protected openColumns(): void {
    this.draftColumns.set([...this.visibleColumns()]);
    this.addColumnMenuOpen.set(false);
    this.closeFiltersImmediate();
    this.columnsClosing.set(false);
    this.columnsOpen.set(true);
  }

  protected closeColumns(): void {
    if (this.columnsClosing()) return;
    this.columnsClosing.set(true);
    this.addColumnMenuOpen.set(false);
    window.setTimeout(() => {
      this.columnsOpen.set(false);
      this.columnsClosing.set(false);
    }, 220);
  }

  protected closeFiltersImmediate(): void {
    this.filtersOpen.set(false);
    this.filtersClosing.set(false);
  }

  protected closeColumnsImmediate(): void {
    this.columnsOpen.set(false);
    this.columnsClosing.set(false);
    this.addColumnMenuOpen.set(false);
  }

  protected applyColumns(): void {
    if (this.draftColumns().length === 0) {
      this.toast.error('Keep at least one column visible.');
      return;
    }
    this.patchState({ columns: [...this.draftColumns()] });
    this.closeColumns();
  }

  protected resetDraftColumns(): void {
    this.draftColumns.set([...LOCATION_COLUMN_IDS]);
  }

  protected moveDraftColumn(columnId: string, direction: -1 | 1): void {
    const columns = [...this.draftColumns()];
    const index = columns.indexOf(columnId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= columns.length) return;
    [columns[index], columns[target]] = [columns[target], columns[index]];
    this.draftColumns.set(columns);
  }

  protected removeDraftColumn(columnId: string): void {
    const next = this.draftColumns().filter((id) => id !== columnId);
    if (next.length === 0) {
      this.toast.error('Keep at least one column visible.');
      return;
    }
    this.draftColumns.set(next);
  }

  protected addDraftColumn(columnId: string): void {
    if (this.draftColumns().includes(columnId)) return;
    this.draftColumns.set([...this.draftColumns(), columnId]);
    this.addColumnMenuOpen.set(false);
  }

  protected onColumnDragStart(columnId: string, event: DragEvent): void {
    this.dragColumnId.set(columnId);
    event.dataTransfer?.setData('text/plain', columnId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  protected onColumnDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
  }

  protected onColumnDrop(targetId: string, event: DragEvent): void {
    event.preventDefault();
    const sourceId =
      this.dragColumnId() ?? event.dataTransfer?.getData('text/plain') ?? null;
    this.dragColumnId.set(null);
    if (!sourceId || sourceId === targetId) return;

    const columns = [...this.draftColumns()];
    const from = columns.indexOf(sourceId);
    const to = columns.indexOf(targetId);
    if (from < 0 || to < 0) return;
    columns.splice(from, 1);
    columns.splice(to, 0, sourceId);
    this.draftColumns.set(columns);
  }

  protected onColumnDragEnd(): void {
    this.dragColumnId.set(null);
  }

  protected selectFilterCategory(categoryId: string): void {
    this.selectedFilterCategoryId.set(categoryId);
  }

  protected isDraftOptionSelected(field: string, option: string): boolean {
    const filter = this.draftFilters()[field];
    if (!filter) return false;
    const resolved =
      filter.kind === 'dynamic'
        ? resolveFilterValue(filter, this.dynamicContext)
        : filter.value;
    const values = Array.isArray(resolved) ? resolved : [resolved];
    return values.includes(option);
  }

  protected toggleDraftOption(
    field: string,
    option: string,
    selected: boolean,
  ): void {
    const current = this.draftFilters()[field];
    const resolved = current
      ? current.kind === 'dynamic'
        ? resolveFilterValue(current, this.dynamicContext)
        : current.value
      : [];
    const values = Array.isArray(resolved)
      ? [...resolved]
      : resolved
        ? [resolved]
        : [];
    const nextValues = selected
      ? [...new Set([...values, option])]
      : values.filter((value) => value !== option);
    const filters = { ...this.draftFilters() };
    if (nextValues.length === 0) {
      delete filters[field];
    } else {
      filters[field] = { kind: 'static', value: nextValues };
    }
    this.draftFilters.set(filters);
  }

  protected toggleAllDraftOptions(
    category: FilterCategoryDefinition,
    selected: boolean,
  ): void {
    const filters = { ...this.draftFilters() };
    if (selected) {
      filters[category.field] = {
        kind: 'static',
        value: [...category.options],
      };
    } else {
      delete filters[category.field];
    }
    this.draftFilters.set(filters);
  }

  protected areAllDraftOptionsSelected(
    category: FilterCategoryDefinition,
  ): boolean {
    return (
      category.options.length > 0 &&
      category.options.every((option) =>
        this.isDraftOptionSelected(category.field, option),
      )
    );
  }

  protected categorySelectionCount(category: FilterCategoryDefinition): number {
    const filter = this.draftFilters()[category.field];
    if (!filter) return 0;
    const resolved =
      filter.kind === 'dynamic'
        ? resolveFilterValue(filter, this.dynamicContext)
        : filter.value;
    return Array.isArray(resolved) ? resolved.length : 1;
  }

  protected setStatusFilter(event: Event): void {
    this.setFilterFromSelect('status', (event.target as HTMLSelectElement).value);
  }

  protected setCohortFilter(event: Event): void {
    this.setFilterFromSelect('cohort', (event.target as HTMLSelectElement).value);
  }

  protected setStateFilter(event: Event): void {
    this.setFilterFromSelect('state', (event.target as HTMLSelectElement).value);
  }

  private setFilterFromSelect(field: string, raw: string): void {
    const filters = { ...this.workingState()!.filters };
    if (!raw) {
      delete filters[field];
    } else if (raw.startsWith('dynamic:')) {
      filters[field] = {
        kind: 'dynamic',
        token: raw.replace('dynamic:', '') as 'currentCohort' | 'activeStatus',
      };
    } else {
      filters[field] = { kind: 'static', value: raw };
    }
    this.patchState({ filters });
  }

  protected toggleSort(columnId: string): void {
    const current = this.workingState()?.sort;
    if (!current || current.columnId !== columnId) {
      this.patchState({ sort: { columnId, direction: 'asc' } });
      return;
    }
    if (current.direction === 'asc') {
      this.patchState({ sort: { columnId, direction: 'desc' } });
      return;
    }
    this.patchState({ sort: null });
  }

  protected sortMarker(columnId: string): string {
    const sort = this.workingState()?.sort;
    if (!sort || sort.columnId !== columnId) return '';
    return sort.direction === 'asc' ? '↑' : '↓';
  }

  protected setPageSize(event: Event): void {
    const pageSize = Number((event.target as HTMLSelectElement).value);
    this.currentPage.set(1);
    this.patchState({ pageSize });
  }

  protected setPage(page: number): void {
    const bounded = Math.min(Math.max(1, page), this.totalPages());
    this.currentPage.set(bounded);
  }

  protected onViewSelected(viewId: string): void {
    if (viewId === this.activeViewId() && !this.isModified()) {
      this.manageOpen.set(false);
      return;
    }
    this.requestLeave({ type: 'applyView', viewId });
  }

  protected openSaveDialog(): void {
    if (!this.canSaveMore()) {
      this.toast.error('You can save up to 10 views.');
      return;
    }
    this.saveError.set(null);
    this.saveDialogOpen.set(true);
  }

  /** Create view from toolbar (+) or switcher — snapshot current state. */
  protected openCreateViewDialog(): void {
    this.openSaveDialog();
  }

  protected openManageViews(tab: 'my' | 'favourites' | 'all' = 'my'): void {
    this.viewOptionsOpen.set(false);
    this.manageInitialTab.set(tab);
    this.manageOpen.set(true);
    this.closeColumnsImmediate();
    this.closeFiltersImmediate();
  }

  protected onSaveViewRequested(viewId: string): void {
    this.requestLeave({ type: 'saveViewRequested', viewId });
  }

  protected requestSaveChanges(): void {
    if (!this.isModified()) return;
    if (this.isForeignReadOnlyActive()) {
      this.readOnlySaveConfirmOpen.set(true);
      return;
    }
    if (!this.canSaveChangesToActive()) return;
    this.sharedSaveConfirmOpen.set(true);
  }

  protected confirmSharedSave(): void {
    this.sharedSaveConfirmOpen.set(false);
    this.performSaveChanges();
    const pending = this.pendingAfterSharedSave();
    if (pending) {
      this.pendingAfterSharedSave.set(null);
      this.executeLeaveAction(pending);
    }
  }

  protected cancelSharedSave(): void {
    this.sharedSaveConfirmOpen.set(false);
    this.pendingAfterSharedSave.set(null);
  }

  protected confirmReadOnlySaveAsNew(): void {
    this.readOnlySaveConfirmOpen.set(false);
    this.openSaveDialog();
  }

  protected cancelReadOnlySaveAsNew(): void {
    this.readOnlySaveConfirmOpen.set(false);
  }

  protected saveChanges(): void {
    this.requestSaveChanges();
  }

  private performSaveChanges(): boolean {
    try {
      const view = this.viewsService.saveChanges();
      this.toast.success(`Saved changes to “${view.name}”.`);
      return true;
    } catch (error) {
      this.toast.error(this.errorMessage(error));
      return false;
    }
  }

  protected discardChanges(): void {
    this.viewsService.discardChanges();
    this.currentPage.set(1);
    this.toast.info('Reset changes.');
  }

  protected resetChanges(): void {
    if (!this.isModified()) return;
    this.resetConfirmOpen.set(true);
  }

  protected readonly resetDialogTitle = computed(() => 'Reset changes?');

  protected readonly resetDialogMessage = computed(() => {
    const view = this.activeView();
    if (view.isSystem) {
      return 'This will discard your unsaved changes and restore Exxat original view.';
    }
    if (this.isForeignEditableActive()) {
      return `This will discard your unsaved changes and restore “${view.name}” to the version created by ${view.createdBy}.`;
    }
    return `This will discard your unsaved changes and restore “${view.name}” to its last saved version.`;
  });

  protected confirmResetChanges(): void {
    this.resetConfirmOpen.set(false);
    this.discardChanges();
  }

  protected cancelResetChanges(): void {
    this.resetConfirmOpen.set(false);
  }

  protected onSaveConfirmed(name: string): void {
    try {
      const view = this.viewsService.saveAsNew(name);
      this.saveDialogOpen.set(false);
      this.saveError.set(null);
      this.toast.success(`Saved view “${view.name}”.`);
      const pending = this.pendingAfterSaveAsNew();
      if (pending) {
        this.pendingAfterSaveAsNew.set(null);
        this.executeLeaveAction(pending);
      }
    } catch (error) {
      this.saveError.set(this.errorMessage(error));
    }
  }

  protected cancelSaveDialog(): void {
    this.saveDialogOpen.set(false);
    this.saveError.set(null);
    this.pendingAfterSaveAsNew.set(null);
  }

  protected switchDemoUser(user: { id: string; name: string }): void {
    this.userMenuOpen.set(false);
    this.viewOptionsOpen.set(false);
    if (user.id === this.currentUser().id) return;
    this.requestLeave({ type: 'switchUser', user });
  }

  @HostListener('window:beforeunload', ['$event'])
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.isModified()) return;
    event.preventDefault();
    event.returnValue = '';
  }

  protected stayOnPage(): void {
    this.unsavedLeaveOpen.set(false);
    this.pendingLeave.set(null);
  }

  protected discardAndLeave(): void {
    const pending = this.pendingLeave();
    this.unsavedLeaveOpen.set(false);
    this.pendingLeave.set(null);
    this.viewsService.discardChanges();
    this.currentPage.set(1);
    if (pending) this.executeLeaveAction(pending);
  }

  protected saveFirstAndLeave(): void {
    const pending = this.pendingLeave();
    this.unsavedLeaveOpen.set(false);
    this.pendingLeave.set(null);
    if (!pending) return;

    if (this.ownsActiveView() || this.isForeignEditableActive()) {
      this.pendingAfterSharedSave.set(pending);
      this.sharedSaveConfirmOpen.set(true);
      return;
    }

    // Exxat / cannot overwrite — must save as new
    if (!this.canSaveMore()) {
      this.toast.error('You can save up to 10 views.');
      return;
    }
    this.pendingAfterSaveAsNew.set(pending);
    this.openSaveDialog();
  }

  private requestLeave(action: PendingLeaveAction): void {
    if (!this.isModified()) {
      this.executeLeaveAction(action);
      return;
    }
    this.pendingLeave.set(action);
    this.unsavedLeaveOpen.set(true);
  }

  private executeLeaveAction(action: PendingLeaveAction): void {
    switch (action.type) {
      case 'applyView':
        this.applyViewNow(action.viewId);
        break;
      case 'saveViewRequested':
        this.applyViewNow(action.viewId);
        this.manageOpen.set(false);
        this.openSaveDialog();
        break;
      case 'switchUser':
        this.switchUserNow(action.user);
        break;
    }
  }

  private applyViewNow(viewId: string): void {
    const result = this.viewsService.applyView(viewId);
    this.currentPage.set(1);
    this.manageOpen.set(false);
    for (const warning of result.warnings) {
      this.toast.info(warning);
    }
  }

  private switchUserNow(user: { id: string; name: string }): void {
    this.viewsService.switchUser(user);
    this.manageOpen.set(false);
    this.saveDialogOpen.set(false);
    this.saveError.set(null);
    this.deleteTarget.set(null);
    this.unsavedLeaveOpen.set(false);
    this.sharedSaveConfirmOpen.set(false);
    this.resetConfirmOpen.set(false);
    this.readOnlySaveConfirmOpen.set(false);
    this.pendingLeave.set(null);
    this.pendingAfterSharedSave.set(null);
    this.pendingAfterSaveAsNew.set(null);
    this.closeFiltersImmediate();
    this.closeColumnsImmediate();
    this.currentPage.set(1);
  }

  protected onEditabilityChanged(payload: {
    id: string;
    isEditable: boolean;
  }): void {
    try {
      this.viewsService.setEditable(payload.id, payload.isEditable);
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  protected onSetDefault(viewId: string): void {
    this.viewsService.setDefault(viewId);
    const view = this.views().find((item) => item.id === viewId);
    this.toast.success(
      view ? `“${view.name}” is now your default.` : 'Default updated.',
    );
  }

  protected onClearDefault(): void {
    this.viewsService.clearDefault();
    this.toast.success('Reset to Exxat View.');
  }

  protected onRename(payload: { id: string; name: string }): void {
    try {
      const view = this.viewsService.renameView(payload.id, payload.name);
      this.toast.success(`Renamed view to “${view.name}”.`);
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  protected onToggleFavourite(viewId: string): void {
    try {
      this.viewsService.toggleFavourite(viewId);
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  protected onTogglePinned(viewId: string): void {
    this.onToggleFavourite(viewId);
  }

  protected toggleViewOptions(): void {
    this.viewOptionsOpen.update((open) => !open);
  }

  protected toolbarToggleEditable(): void {
    const view = this.activeView();
    this.viewOptionsOpen.set(false);
    this.onEditabilityChanged({ id: view.id, isEditable: !view.isEditable });
  }

  protected toolbarToggleDefault(): void {
    const view = this.activeView();
    this.viewOptionsOpen.set(false);
    if (this.isActiveDefault()) {
      this.onClearDefault();
    } else {
      this.onSetDefault(view.id);
    }
  }

  protected toolbarToggleFavourite(): void {
    this.viewOptionsOpen.set(false);
    this.onToggleFavourite(this.activeView().id);
  }

  protected toolbarStartRename(): void {
    this.viewOptionsOpen.set(false);
    this.renameDraft.set(this.activeView().name);
    this.renameError.set(null);
    this.renameDialogOpen.set(true);
  }

  protected cancelToolbarRename(): void {
    this.renameDialogOpen.set(false);
    this.renameDraft.set('');
    this.renameError.set(null);
  }

  protected confirmToolbarRename(): void {
    const trimmed = this.renameDraft().trim();
    if (!trimmed) {
      this.renameError.set('View name is required.');
      return;
    }
    if (this.viewsService.isNameTaken(trimmed, this.activeView().id)) {
      this.renameError.set('A view with this name already exists.');
      return;
    }
    try {
      this.onRename({ id: this.activeView().id, name: trimmed });
      this.cancelToolbarRename();
    } catch (error) {
      this.renameError.set(this.errorMessage(error));
    }
  }

  protected toolbarRequestDelete(): void {
    this.viewOptionsOpen.set(false);
    this.requestDelete(this.activeView());
  }

  protected requestDelete(view: SavedView): void {
    if (view.isSystem || view.id === EXXAT_DEFAULT_VIEW_ID) {
      this.toast.error('The Exxat original view cannot be deleted.');
      return;
    }
    this.deleteTarget.set(view);
  }

  protected readonly isDeletingDefault = computed(() => {
    const target = this.deleteTarget();
    return target ? this.viewsService.isDefault(target.id) : false;
  });

  protected readonly deleteDialogTitle = computed(() =>
    this.isDeletingDefault() ? 'Delete default view?' : 'Delete view',
  );

  protected readonly deleteDialogMessage = computed(() => {
    const target = this.deleteTarget();
    if (!target) return '';
    if (this.isDeletingDefault()) {
      return `“${target.name}” is your default view. Deleting it will make Exxat original view your default.`;
    }
    return `Delete “${target.name}”? This cannot be undone.`;
  });

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    if (target.isSystem || target.id === EXXAT_DEFAULT_VIEW_ID) {
      this.deleteTarget.set(null);
      this.toast.error('The Exxat original view cannot be deleted.');
      return;
    }
    const wasDefault = this.viewsService.isDefault(target.id);
    try {
      const result = this.viewsService.deleteView(target.id);
      this.deleteTarget.set(null);
      this.currentPage.set(1);
      if (wasDefault || result.revertedToDefault) {
        this.toast.success(
          `Deleted “${target.name}”. Your default is now Exxat original view.`,
        );
      } else {
        this.toast.success(`Deleted “${target.name}”.`);
      }
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  private patchState(patch: Partial<GridViewState>): void {
    try {
      this.viewsService.patchWorkingState(patch);
      if (patch.filters || patch.searchTerm || patch.pageSize) {
        this.currentPage.set(1);
      }
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Something went wrong.';
  }

  protected readonly exxatDefaultId = EXXAT_DEFAULT_VIEW_ID;

  protected filterChipLabel(filter: FilterValue): string {
    if (filter.kind === 'dynamic') {
      return filter.token === 'currentCohort'
        ? 'Current cohort'
        : 'Active status';
    }
    const value = Array.isArray(filter.value) ? filter.value.join(', ') : filter.value;
    return value;
  }

  protected clearFilter(field: string): void {
    const filters = { ...this.workingState()!.filters };
    delete filters[field];
    this.patchState({ filters });
  }
}
