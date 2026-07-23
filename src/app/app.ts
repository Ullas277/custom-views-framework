import { Component, computed, inject, signal } from '@angular/core';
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
  suggestViewName,
} from './custom-views';
import { ConfirmDialogComponent } from './custom-views/components/confirm-dialog';
import { ManageViewsDrawerComponent } from './custom-views/components/manage-views-drawer';
import { SaveViewDialogComponent } from './custom-views/components/save-view-dialog';
import { ToastHostComponent } from './custom-views/components/toast-host';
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

@Component({
  selector: 'app-root',
  imports: [
    ViewSwitcherComponent,
    SaveViewDialogComponent,
    ManageViewsDrawerComponent,
    ConfirmDialogComponent,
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
  protected readonly saveError = signal<string | null>(null);
  protected readonly deleteTarget = signal<SavedView | null>(null);
  protected readonly userMenuOpen = signal(false);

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
  protected readonly personalViews = this.viewsService.personalViews;
  protected readonly activeView = this.viewsService.activeView;
  protected readonly activeViewId = this.viewsService.activeViewId;
  protected readonly defaultViewId = this.viewsService.defaultViewId;
  protected readonly isModified = this.viewsService.isModified;
  protected readonly canSaveMore = this.viewsService.canSaveMore;
  protected readonly workingState = this.viewsService.workingState;
  protected readonly ownsActiveView = this.viewsService.ownsActiveView;
  protected readonly activeViewReadOnly = this.viewsService.activeViewReadOnly;
  protected readonly canEditActiveView = this.viewsService.canEditActiveView;
  protected readonly isForeignActiveView = computed(() => {
    const active = this.activeView();
    return !active.isSystem && active.ownerId !== this.currentUser().id;
  });
  protected readonly suggestedSaveName = computed(() =>
    this.isForeignActiveView()
      ? `${this.activeView().name} copy`
      : suggestViewName(this.workingState()?.filters ?? {}),
  );

  protected readonly isActiveDefault = computed(() =>
    this.viewsService.isDefault(this.activeViewId()),
  );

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
    if (this.activeViewReadOnly()) return;
    this.patchState({
      searchTerm: (event.target as HTMLInputElement).value,
    });
  }

  protected clearSearch(): void {
    if (this.activeViewReadOnly()) return;
    this.patchState({ searchTerm: '' });
  }

  protected openFilters(): void {
    if (this.activeViewReadOnly()) return;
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
    if (this.activeViewReadOnly()) {
      this.closeFilters();
      return;
    }
    this.patchState({ filters: structuredClone(this.draftFilters()) });
    this.closeFilters();
  }

  protected resetDraftFilters(): void {
    this.draftFilters.set({});
  }

  protected openColumns(): void {
    if (this.activeViewReadOnly()) return;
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
    if (this.activeViewReadOnly()) {
      this.closeColumns();
      return;
    }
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
    if (this.activeViewReadOnly()) return;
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
    if (this.activeViewReadOnly()) return;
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
    if (this.activeViewReadOnly()) return;
    const pageSize = Number((event.target as HTMLSelectElement).value);
    this.currentPage.set(1);
    this.patchState({ pageSize });
  }

  protected setPage(page: number): void {
    const bounded = Math.min(Math.max(1, page), this.totalPages());
    this.currentPage.set(bounded);
  }

  protected onViewSelected(viewId: string): void {
    const result = this.viewsService.applyView(viewId);
    this.currentPage.set(1);
    for (const warning of result.warnings) {
      this.toast.info(warning);
    }
  }

  protected openSaveDialog(): void {
    if (!this.canSaveMore()) return;
    if (!this.isForeignActiveView() && (!this.canEditActiveView() || !this.isModified())) {
      return;
    }
    this.saveError.set(null);
    this.saveDialogOpen.set(true);
  }

  protected onSaveViewRequested(viewId: string): void {
    this.onViewSelected(viewId);
    this.manageOpen.set(false);
    this.saveError.set(null);
    this.saveDialogOpen.set(true);
  }

  protected saveChanges(): void {
    if (!this.ownsActiveView()) return;
    try {
      const view = this.viewsService.saveChanges();
      this.toast.success(`Saved changes to “${view.name}”.`);
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  protected discardChanges(): void {
    this.viewsService.discardChanges();
    this.currentPage.set(1);
    this.toast.info('Discarded unsaved changes.');
  }

  protected onSaveConfirmed(name: string): void {
    try {
      const view = this.viewsService.saveAsNew(name);
      this.saveDialogOpen.set(false);
      this.saveError.set(null);
      this.toast.success(`Saved view “${view.name}”.`);
    } catch (error) {
      this.saveError.set(this.errorMessage(error));
    }
  }

  protected switchDemoUser(user: { id: string; name: string }): void {
    this.userMenuOpen.set(false);
    if (user.id === this.currentUser().id) return;

    this.viewsService.switchUser(user);
    this.manageOpen.set(false);
    this.saveDialogOpen.set(false);
    this.saveError.set(null);
    this.deleteTarget.set(null);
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

  protected onTogglePinned(viewId: string): void {
    try {
      this.viewsService.togglePinned(viewId);
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  protected requestDelete(view: SavedView): void {
    this.deleteTarget.set(view);
  }

  protected confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    try {
      const result = this.viewsService.deleteView(target.id);
      this.deleteTarget.set(null);
      this.currentPage.set(1);
      if (result.revertedToDefault) {
        this.toast.success(
          `Deleted “${target.name}”. Your default is now Exxat View.`,
        );
      } else {
        this.toast.success(`Deleted “${target.name}”.`);
      }
    } catch (error) {
      this.toast.error(this.errorMessage(error));
    }
  }

  private patchState(patch: Partial<GridViewState>): void {
    if (this.activeViewReadOnly()) return;
    try {
      this.viewsService.patchWorkingState(patch);
      if (patch.filters || patch.searchTerm || patch.pageSize) {
        this.currentPage.set(1);
      }
    } catch {
      // Read-only / assertion errors are handled by UI guards; avoid noisy toasts.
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
    if (this.activeViewReadOnly()) return;
    const filters = { ...this.workingState()!.filters };
    delete filters[field];
    this.patchState({ filters });
  }
}
