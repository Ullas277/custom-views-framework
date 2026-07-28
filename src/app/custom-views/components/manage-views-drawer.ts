import {
  Component,
  ElementRef,
  HostListener,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { SavedView } from '../models';

type ViewsTab = 'my' | 'all';

@Component({
  selector: 'app-manage-views-drawer',
  standalone: true,
  styles: `
    .manage-backdrop {
      animation: manage-backdrop-in 180ms ease-out both;
    }

    .manage-drawer {
      will-change: transform;
      animation: manage-drawer-in 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .manage-backdrop.is-closing {
      pointer-events: none;
      animation: manage-backdrop-out 220ms ease-in both;
    }

    .manage-drawer.is-closing {
      pointer-events: none;
      animation: manage-drawer-out 220ms cubic-bezier(0.4, 0, 1, 1) both;
    }

    .view-card {
      overflow: visible;
      will-change: transform;
      cursor: pointer;
      transition:
        border-color 160ms ease,
        background-color 160ms ease,
        box-shadow 160ms ease;
    }

    .view-card:hover {
      border-color: var(--prism-primary, #4f46e5);
    }

    .view-card.is-selected {
      border-color: var(--prism-primary, #4f46e5);
      background: var(--prism-primary-muted, #eef2ff);
      box-shadow: inset 3px 0 0 var(--prism-primary, #4f46e5);
    }

    .view-card.is-flipping {
      pointer-events: none;
      z-index: 1;
      transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .view-card.is-menu-open {
      z-index: 20;
      position: relative;
    }

    .pin-button {
      color: var(--prism-text-secondary, #6b7280);
      transition:
        color 160ms ease,
        background-color 160ms ease,
        transform 160ms ease;
    }

    .pin-button:hover {
      background-color: var(--prism-surface-hover, #f3f4f6);
    }

    .pin-button:active {
      transform: scale(0.88);
    }

    .pin-button.is-pinned {
      color: var(--prism-primary, #4f46e5);
    }

    .pin-button svg {
      transform-origin: 50% 50%;
      transition:
        transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
        fill 160ms ease;
    }

    .pin-button.is-pinned svg {
      transform: rotate(-18deg) scale(1.08);
    }

    .pin-button.is-popping svg {
      animation: pin-pop 320ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .editable-switch {
      position: relative;
      width: 2rem;
      height: 1.125rem;
      border-radius: 999px;
      border: 1px solid var(--prism-border, #d1d5db);
      background: var(--prism-surface-hover, #f3f4f6);
      transition: background-color 160ms ease, border-color 160ms ease;
    }

    .editable-switch[aria-checked='true'] {
      background: var(--prism-primary, #4f46e5);
      border-color: var(--prism-primary, #4f46e5);
    }

    .editable-switch::after {
      content: '';
      position: absolute;
      top: 1px;
      left: 1px;
      width: 0.875rem;
      height: 0.875rem;
      border-radius: 999px;
      background: #fff;
      box-shadow: 0 1px 2px rgb(0 0 0 / 0.15);
      transition: transform 160ms ease;
    }

    .editable-switch[aria-checked='true']::after {
      transform: translateX(0.875rem);
    }

    @keyframes pin-pop {
      0% { transform: scale(0.7) rotate(0deg); }
      55% { transform: scale(1.28) rotate(-22deg); }
      100% { transform: scale(1.08) rotate(-18deg); }
    }

    @keyframes manage-drawer-in {
      from { transform: translateX(100%); }
      to { transform: translateX(0); }
    }

    @keyframes manage-drawer-out {
      from { transform: translateX(0); }
      to { transform: translateX(100%); }
    }

    @keyframes manage-backdrop-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes manage-backdrop-out {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .manage-backdrop,
      .manage-drawer,
      .manage-backdrop.is-closing,
      .manage-drawer.is-closing,
      .view-card.is-flipping,
      .pin-button,
      .pin-button svg,
      .pin-button.is-popping svg,
      .editable-switch,
      .editable-switch::after {
        animation: none !important;
        transition: none !important;
      }
    }
  `,
  template: `
    @if (open()) {
      <div
        class="manage-backdrop fixed inset-0 z-[60] bg-[color:var(--prism-overlay)]"
        [class.is-closing]="closing()"
        role="presentation"
        (click)="closeDrawer()"
      ></div>

      <aside
        class="manage-drawer fixed inset-y-0 right-0 z-[61] flex w-full max-w-md flex-col bg-prism-page-bg shadow-prism-elevate"
        [class.is-closing]="closing()"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-views-title"
      >
        <header class="flex h-12 items-center border-b border-prism-border bg-prism-surface pr-3">
          <button
            type="button"
            class="grid h-full w-10 shrink-0 place-items-center text-prism-text-secondary hover:bg-prism-surface-hover"
            (click)="closeDrawer()"
            aria-label="Close manage views"
          >
            <svg class="h-4 w-4 stroke-current" viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round">
              <path d="M6 6l12 12M18 6 6 18"></path>
            </svg>
          </button>
          <h2 id="manage-views-title" class="ml-3 text-prism-18 font-normal">
            Manage views
          </h2>
        </header>

        <nav class="flex border-b border-prism-border bg-prism-surface px-4" aria-label="View groups">
          <button
            type="button"
            class="border-b-2 px-3 py-3 text-prism-14 font-medium"
            [class]="
              activeTab() === 'my'
                ? 'border-prism-primary text-prism-primary'
                : 'border-transparent text-prism-text-secondary'
            "
            (click)="setTab('my')"
          >
            My views
          </button>
          <button
            type="button"
            class="border-b-2 px-3 py-3 text-prism-14 font-medium"
            [class]="
              activeTab() === 'all'
                ? 'border-prism-primary text-prism-primary'
                : 'border-transparent text-prism-text-secondary'
            "
            (click)="setTab('all')"
          >
            All views
          </button>
        </nav>

        <div class="border-b border-prism-border bg-prism-surface px-3 py-2.5">
          <label class="flex h-9 items-center gap-2 rounded-prism border border-prism-border px-2.5">
            <svg
              class="h-4 w-4 shrink-0 text-prism-text-secondary"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="6.8"></circle>
              <path d="m16 16 4.2 4.2"></path>
            </svg>
            <input
              type="search"
              placeholder="Search views"
              class="h-full w-full bg-transparent text-prism-14 outline-none"
              [value]="searchQuery()"
              (input)="searchQuery.set(($any($event.target)).value)"
              aria-label="Search views"
            />
            @if (searchQuery()) {
              <button
                type="button"
                class="text-prism-text-secondary hover:text-prism-text"
                (click)="searchQuery.set('')"
                aria-label="Clear search"
              >
                ×
              </button>
            }
          </label>
        </div>

        <div class="flex-1 overflow-auto p-3">
          @for (view of displayedViews(); track view.id) {
            <article
              class="view-card mb-2 rounded-prism-card border border-prism-border bg-prism-surface p-3"
              [class.is-selected]="activeViewId() === view.id"
              [class.is-menu-open]="menuViewId() === view.id"
              [attr.data-view-id]="view.id"
              [attr.aria-current]="activeViewId() === view.id ? 'true' : null"
              (click)="openView(view.id)"
            >
              <div class="flex items-start gap-2">
                <div class="min-w-0 flex-1">
                  @if (renamingId() === view.id) {
                    <input
                      class="w-full rounded-prism border border-prism-border-muted px-2 py-1.5 text-prism-14 outline-none focus:border-prism-primary"
                      [class.border-prism-danger]="!!renameError(view)"
                      [value]="renameValue()"
                      (click)="$event.stopPropagation()"
                      (input)="renameValue.set(($any($event.target)).value)"
                      (keydown.enter)="commitRename(view)"
                      (keydown.escape)="cancelRename()"
                    />
                    @if (renameError(view)) {
                      <p class="mt-1 text-prism-13 text-prism-danger">{{ renameError(view) }}</p>
                    }
                    <div class="mt-2 flex gap-2">
                      <button
                        type="button"
                        class="rounded-prism bg-prism-primary px-2.5 py-1 text-prism-13 font-semibold text-prism-text-inverse disabled:opacity-50"
                        [disabled]="!!renameError(view) || !renameValue().trim()"
                        (click)="commitRename(view); $event.stopPropagation()"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        class="rounded-prism px-2.5 py-1 text-prism-13 hover:bg-prism-surface-hover"
                        (click)="cancelRename(); $event.stopPropagation()"
                      >
                        Cancel
                      </button>
                    </div>
                  } @else {
                    <div class="flex min-w-0 flex-wrap items-center gap-2">
                      <h3 class="min-w-0 truncate text-prism-14 font-semibold leading-5">
                        {{ view.name }}
                      </h3>
                      @if (defaultViewId() === view.id || (view.isSystem && !defaultViewId())) {
                        <span
                          class="inline-flex shrink-0 items-center rounded-full bg-prism-primary-muted px-2 py-1 text-prism-13 font-semibold leading-none text-prism-primary"
                        >
                          Default
                        </span>
                      }
                      @if (!view.isSystem && !isOwned(view)) {
                        <span
                          class="inline-flex shrink-0 items-center rounded-full px-2 py-1 text-prism-13 font-semibold leading-none"
                          [class]="
                            view.isEditable
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                          "
                        >
                          {{ view.isEditable ? 'Editable' : 'Read-only' }}
                        </span>
                      }
                    </div>
                    <p class="mt-0.5 text-prism-13 leading-5 text-prism-text-secondary">
                      {{ view.createdBy }}
                    </p>
                    @if (isOwned(view) && renamingId() !== view.id) {
                      <div class="mt-2 flex items-center gap-2" (click)="$event.stopPropagation()">
                        <button
                          type="button"
                          class="editable-switch"
                          role="switch"
                          [attr.aria-checked]="view.isEditable"
                          [attr.aria-label]="
                            view.isEditable
                              ? 'Make “' + view.name + '” read-only for others'
                              : 'Make “' + view.name + '” editable for others'
                          "
                          (click)="toggleEditable(view)"
                        ></button>
                        <span class="text-prism-13 leading-5 text-prism-text-secondary">
                          {{ view.isEditable ? 'Editable' : 'Read-only' }}
                        </span>
                      </div>
                    }
                  }
                </div>

                @if (canPin(view) && view.isPinned && renamingId() !== view.id) {
                  <button
                    type="button"
                    class="pin-button is-pinned grid h-8 w-8 place-items-center rounded-prism"
                    [class.is-popping]="poppingPinId() === view.id"
                    aria-label="Unpin view"
                    title="Unpin view"
                    (click)="togglePin(view.id); $event.stopPropagation()"
                    (animationend)="onPinPopEnd(view.id)"
                  >
                    <svg
                      class="h-4 w-4"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      stroke="currentColor"
                      stroke-width="1.6"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <path d="m14 4 6 6-3 1-4 4-1 5-3-3-4 4-2-2 4-4-3-3 5-1 4-4z"></path>
                    </svg>
                  </button>
                }

                @if (renamingId() !== view.id) {
                  <div class="relative" [attr.data-view-menu]="view.id" (click)="$event.stopPropagation()">
                    <button
                      type="button"
                      class="grid h-8 w-8 place-items-center rounded-prism text-prism-18 hover:bg-prism-surface-hover"
                      aria-label="View actions"
                      [attr.aria-expanded]="menuViewId() === view.id"
                      (click)="toggleMenu(view.id); $event.stopPropagation()"
                    >
                      ⋮
                    </button>

                    @if (menuViewId() === view.id) {
                      <div
                        class="absolute right-0 top-full z-30 mt-1 w-48 overflow-visible rounded-prism-card border border-prism-border bg-prism-surface py-1 shadow-prism-elevate"
                        (click)="$event.stopPropagation()"
                      >
                        <button
                          type="button"
                          class="block w-full px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                          (click)="openView(view.id)"
                        >
                          Open view
                        </button>
                        @if (canPin(view) && !view.isPinned) {
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-prism-14 hover:bg-prism-surface-hover"
                            (click)="togglePin(view.id)"
                          >
                            Pin view
                          </button>
                        }
                        @if (isOwned(view)) {
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-prism-14 hover:bg-prism-surface-hover"
                            (click)="startRename(view)"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-prism-14 hover:bg-prism-surface-hover"
                            (click)="toggleDefault(view)"
                          >
                            {{ defaultViewId() === view.id ? 'Clear default' : 'Set as default' }}
                          </button>
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-prism-14 text-prism-danger hover:bg-red-50"
                            (click)="requestDelete(view)"
                          >
                            {{ isDefaultView(view) ? 'Delete default…' : 'Delete' }}
                          </button>
                        } @else if (view.isSystem) {
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-prism-14 hover:bg-prism-surface-hover disabled:text-prism-text-disabled"
                            [disabled]="!defaultViewId()"
                            (click)="clearDefault.emit(); menuViewId.set(null)"
                          >
                            Reset to Exxat View
                          </button>
                        } @else {
                          <button
                            type="button"
                            class="block w-full px-3 py-2 text-left text-prism-14 hover:bg-prism-surface-hover disabled:text-prism-text-disabled"
                            [disabled]="!canSaveMore()"
                            (click)="saveThisView(view.id)"
                          >
                            Save this view
                          </button>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            </article>
          } @empty {
            <div class="px-3 py-10 text-center text-prism-14 text-prism-text-secondary">
              @if (searchQuery().trim()) {
                No views match “{{ searchQuery().trim() }}”.
              } @else if (activeTab() === 'my') {
                No personal views yet.
              } @else {
                No views available.
              }
            </div>
          }
        </div>
      </aside>
    }
  `,
})
export class ManageViewsDrawerComponent {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  readonly open = input(false);
  readonly myViews = input.required<SavedView[]>();
  readonly allViews = input.required<SavedView[]>();
  readonly currentUserId = input.required<string>();
  readonly activeViewId = input<string | null>(null);
  readonly defaultViewId = input<string | null>(null);
  readonly canSaveMore = input(true);
  readonly isNameTaken = input<(name: string, excludingId?: string) => boolean>(
    () => false,
  );

  readonly closed = output<void>();
  readonly viewSelected = output<string>();
  readonly saveViewRequested = output<string>();
  readonly renamed = output<{ id: string; name: string }>();
  readonly deleteRequested = output<SavedView>();
  readonly pinToggled = output<string>();
  readonly setDefault = output<string>();
  readonly clearDefault = output<void>();
  readonly editabilityChanged = output<{ id: string; isEditable: boolean }>();

  protected readonly activeTab = signal<ViewsTab>('my');
  protected readonly closing = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameValue = signal('');
  protected readonly menuViewId = signal<string | null>(null);
  protected readonly poppingPinId = signal<string | null>(null);

  protected readonly displayedViews = computed(() => {
    const tabViews =
      this.activeTab() === 'my' ? this.myViews() : this.allViews();
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return tabViews;
    return tabViews.filter(
      (view) =>
        view.name.toLowerCase().includes(query) ||
        view.createdBy.toLowerCase().includes(query),
    );
  });

  protected isOwned(view: SavedView): boolean {
    return !view.isSystem && view.ownerId === this.currentUserId();
  }

  protected canPin(view: SavedView): boolean {
    return Boolean(view.isSystem) || this.isOwned(view);
  }

  protected setTab(tab: ViewsTab): void {
    this.activeTab.set(tab);
    this.menuViewId.set(null);
    this.cancelRename();
  }

  protected closeDrawer(): void {
    if (this.closing()) return;
    this.closing.set(true);
    window.setTimeout(() => {
      this.closed.emit();
      this.closing.set(false);
      this.searchQuery.set('');
      this.menuViewId.set(null);
      this.poppingPinId.set(null);
      this.cancelRename();
    }, 220);
  }

  protected openView(viewId: string): void {
    if (this.renamingId() === viewId) return;
    this.menuViewId.set(null);
    this.cancelRename();
    // Parent applies the view (with dirty-leave guard) and closes this drawer.
    this.viewSelected.emit(viewId);
  }

  protected saveThisView(viewId: string): void {
    if (!this.canSaveMore()) return;
    this.menuViewId.set(null);
    this.saveViewRequested.emit(viewId);
  }

  protected selectView(viewId: string): void {
    this.openView(viewId);
  }

  protected toggleMenu(viewId: string): void {
    this.menuViewId.update((current) => (current === viewId ? null : viewId));
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const openId = this.menuViewId();
    if (!openId) return;

    const target = event.target as Node | null;
    if (!target) {
      this.menuViewId.set(null);
      return;
    }

    const menuRoot = this.host.nativeElement.querySelector(
      `[data-view-menu="${openId}"]`,
    );
    if (menuRoot?.contains(target)) return;
    this.menuViewId.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.menuViewId()) {
      this.menuViewId.set(null);
    }
  }

  protected toggleEditable(view: SavedView): void {
    this.editabilityChanged.emit({
      id: view.id,
      isEditable: !view.isEditable,
    });
  }

  protected togglePin(viewId: string): void {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const firstPositions = reduceMotion ? null : this.getCardPositions();

    this.menuViewId.set(null);
    this.poppingPinId.set(viewId);
    this.pinToggled.emit(viewId);

    if (!firstPositions) return;

    afterNextRender(
      () => {
        // One extra frame so layout has settled after Angular's DOM reorder.
        requestAnimationFrame(() => this.playFlip(firstPositions));
      },
      { injector: this.injector },
    );
  }

  protected onPinPopEnd(viewId: string): void {
    if (this.poppingPinId() === viewId) {
      this.poppingPinId.set(null);
    }
  }

  private playFlip(firstPositions: Map<string, DOMRect>): void {
    const cards = this.host.nativeElement.querySelectorAll<HTMLElement>('.view-card');

    for (const card of cards) {
      const id = card.dataset['viewId'];
      const previous = id ? firstPositions.get(id) : undefined;
      if (!previous) continue;

      const current = card.getBoundingClientRect();
      const deltaY = previous.top - current.top;
      if (Math.abs(deltaY) < 1) continue;

      card.classList.remove('is-flipping');
      card.style.transition = 'none';
      card.style.transform = `translateY(${deltaY}px)`;
      void card.offsetHeight;

      card.classList.add('is-flipping');
      card.style.transition = '';
      card.style.transform = '';

      const cleanup = (event: TransitionEvent): void => {
        if (event.propertyName !== 'transform') return;
        card.classList.remove('is-flipping');
        card.removeEventListener('transitionend', cleanup);
      };
      card.addEventListener('transitionend', cleanup);
    }
  }

  private getCardPositions(): Map<string, DOMRect> {
    return new Map(
      Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.view-card'))
        .map((card) => [card.dataset['viewId'], card.getBoundingClientRect()] as const)
        .filter((entry): entry is readonly [string, DOMRect] => Boolean(entry[0])),
    );
  }

  protected startRename(view: SavedView): void {
    this.menuViewId.set(null);
    this.renamingId.set(view.id);
    this.renameValue.set(view.name);
  }

  protected cancelRename(): void {
    this.renamingId.set(null);
    this.renameValue.set('');
  }

  protected commitRename(view: SavedView): void {
    const trimmed = this.renameValue().trim();
    if (!trimmed || this.renameError(view)) return;
    this.renamed.emit({ id: view.id, name: trimmed });
    this.cancelRename();
  }

  protected renameError(view: SavedView): string | null {
    const trimmed = this.renameValue().trim();
    if (!trimmed) return 'View name is required.';
    if (this.isNameTaken()(trimmed, view.id)) {
      return 'A view with this name already exists.';
    }
    return null;
  }

  protected toggleDefault(view: SavedView): void {
    this.menuViewId.set(null);
    if (this.defaultViewId() === view.id) {
      this.clearDefault.emit();
    } else {
      this.setDefault.emit(view.id);
    }
  }

  protected isDefaultView(view: SavedView): boolean {
    if (this.defaultViewId()) {
      return this.defaultViewId() === view.id;
    }
    return Boolean(view.isSystem);
  }

  protected requestDelete(view: SavedView): void {
    if (view.isSystem) return;
    this.menuViewId.set(null);
    this.deleteRequested.emit(view);
  }
}
