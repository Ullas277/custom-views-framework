import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, HostListener, Injector, afterNextRender, computed, effect, inject, input, output, signal } from '@angular/core';
import { SavedView } from '../models';

export type ManageViewsTab = 'recent' | 'my' | 'favourites' | 'all';

@Component({
  selector: 'app-manage-views-drawer',
  standalone: true,
  imports: [NgTemplateOutlet],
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
      border-color: var(--prism-primary);
      background: var(--prism-primary-muted);
    }

    .view-card-meta {
      color: var(--prism-status-meta-muted);
    }

    .view-card.is-selected .view-card-meta {
      color: var(--prism-primary-timeline-idle-text);
    }

    .view-card-badge {
      color: var(--prism-primary-timeline-idle-text);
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

    .favourite-button {
      color: var(--prism-text-secondary, #6b7280);
      transition:
        color 160ms ease,
        background-color 160ms ease,
        transform 160ms ease;
    }

    .favourite-button:hover {
      background-color: var(--prism-surface-hover, #f3f4f6);
    }

    .favourite-button:active {
      transform: scale(0.88);
    }

    .favourite-button.is-favourite {
      color: var(--prism-status-amber-ring, #f59e0b);
    }

    .favourite-button.is-favourite svg {
      color: var(--prism-status-amber-ring, #f59e0b);
      fill: var(--prism-status-amber-ring, #f59e0b);
    }

    .favourite-button svg {
      transform-origin: 50% 50%;
      transition:
        transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
        fill 160ms ease;
    }

    .favourite-button.is-favourite svg {
      transform: scale(1.08);
    }

    .favourite-button.is-popping svg {
      animation: favourite-pop 320ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes favourite-pop {
      0% { transform: scale(0.7); }
      55% { transform: scale(1.28); }
      100% { transform: scale(1.08); }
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
      .favourite-button,
      .favourite-button svg,
      .favourite-button.is-popping svg {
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
              activeTab() === 'recent'
                ? 'border-prism-primary text-prism-primary'
                : 'border-transparent text-prism-text-secondary'
            "
            (click)="setTab('recent')"
          >
            Recent views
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
            Explore views
          </button>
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
              activeTab() === 'favourites'
                ? 'border-prism-primary text-prism-primary'
                : 'border-transparent text-prism-text-secondary'
            "
            (click)="setTab('favourites')"
          >
            Favourites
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
                class="text-prism-text-hover-neutral hover:text-prism-text"
                (click)="searchQuery.set('')"
                aria-label="Clear search"
              >
                ×
              </button>
            }
          </label>
        </div>

        <div class="flex-1 overflow-auto p-3">
          @if (listedViews().length === 0) {
            <div class="px-3 py-10 text-center text-prism-14 text-prism-text">
              @if (searchQuery().trim()) {
                No views match “{{ searchQuery().trim() }}”.
              } @else if (activeTab() === 'recent') {
                No recent views yet.
              } @else if (activeTab() === 'favourites') {
                No favourite views yet.
              } @else if (activeTab() === 'my') {
                No personal views yet.
              } @else {
                No views available.
              }
            </div>
          } @else {
            @for (view of listedViews(); track view.id + ':' + (favouriteIds().has(view.id) ? '1' : '0')) {
              <ng-container
                [ngTemplateOutlet]="viewCard"
                [ngTemplateOutletContext]="{ $implicit: view, isFavourite: favouriteIds().has(view.id) }"
              />
            }
          }
        </div>
      </aside>
    }

    <ng-template #viewCard let-view let-isFavourite="isFavourite">
      <article
                class="view-card mb-2 rounded-prism-card border border-prism-border bg-prism-surface p-3"
                [class.is-selected]="activeViewId() === view.id"
                [class.is-menu-open]="menuViewId() === view.id"
                [attr.data-view-id]="view.id"
                [attr.aria-current]="activeViewId() === view.id ? 'true' : null"
              >
        <div class="flex items-start gap-2">
          <div
            class="min-w-0 flex-1 cursor-pointer"
            (click)="openView(view.id)"
          >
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
              <div class="flex min-w-0 items-start gap-2">
                <span
                  class="mt-0.5 inline-flex shrink-0 text-prism-text-secondary"
                  [attr.aria-label]="view.isSystem || !view.isEditable ? 'Read-only' : 'Editable'"
                  [attr.title]="view.isSystem || !view.isEditable ? 'Read-only' : 'Editable'"
                >
                  @if (view.isSystem || !view.isEditable) {
                    <svg class="h-4 w-4 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                      <path d="M8 11V8a4 4 0 0 1 8 0v3"></path>
                    </svg>
                  } @else {
                    <svg class="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                      <path d="M8 11V7a4 4 0 0 1 7.5-2"></path>
                    </svg>
                  }
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 class="min-w-0 truncate text-prism-14 font-semibold leading-5">
                      {{ view.name }}
                    </h3>
                    @if (defaultViewId() === view.id || (view.isSystem && !defaultViewId())) {
                      <span
                        class="view-card-badge inline-flex shrink-0 items-center rounded-full bg-prism-primary-muted px-2 py-1 text-prism-13 font-semibold leading-none"
                      >
                        Default
                      </span>
                    }
                  </div>
                  <p class="view-card-meta mt-0.5 text-prism-13 leading-5">
                    {{ view.createdBy }}
                  </p>
                </div>
              </div>
            }
          </div>

          @if (renamingId() !== view.id) {
            <button
              type="button"
              class="favourite-button grid h-9 w-9 shrink-0 place-items-center rounded-prism"
              [class.is-favourite]="isFavourite"
              [class.is-popping]="poppingFavouriteId() === view.id"
              [attr.aria-label]="isFavourite ? 'Remove from favourites' : 'Add to favourites'"
              [attr.aria-pressed]="isFavourite"
              [attr.title]="isFavourite ? 'Remove from favourites' : 'Add to favourites'"
              (click)="onFavouriteClick($event, view.id)"
              (animationend)="onFavouritePopEnd(view.id)"
            >
              @if (isFavourite) {
                <svg class="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                </svg>
              } @else {
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                </svg>
              }
            </button>

            <div class="relative shrink-0" [attr.data-view-menu]="view.id" (click)="$event.stopPropagation()">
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
                  class="absolute right-0 top-full z-30 mt-1 w-56 overflow-visible rounded-prism-card border border-prism-border bg-prism-surface py-1 shadow-prism-elevate"
                  (click)="$event.stopPropagation()"
                >
                  <button
                    type="button"
                    class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                    (click)="openView(view.id)"
                  >
                    <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4 12h12"></path>
                      <path d="m12 6 6 6-6 6"></path>
                    </svg>
                    Open view
                  </button>

                  @if (isOwned(view)) {
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleEditable(view)"
                    >
                      @if (view.isEditable) {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                          <path d="M8 11V8a4 4 0 0 1 8 0v3"></path>
                        </svg>
                        Don't allow edits
                      } @else {
                        <svg class="h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="5" y="11" width="14" height="10" rx="2"></rect>
                          <path d="M8 11V7a4 4 0 0 1 7.5-2"></path>
                        </svg>
                        Allow edits
                      }
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleDefault(view)"
                    >
                      <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"></path>
                      </svg>
                      {{ defaultViewId() === view.id ? 'Clear default' : 'Set as default' }}
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleFavourite(view.id)"
                    >
                      @if (isFavourite(view)) {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                        </svg>
                        Remove favourite
                      } @else {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                        </svg>
                        Mark as favourite
                      }
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="startRename(view)"
                    >
                      <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3z"></path>
                        <path d="M13.5 6.5l3 3"></path>
                      </svg>
                      Rename
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 text-prism-danger hover:bg-red-50"
                      (click)="requestDelete(view)"
                    >
                      <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 7h16"></path>
                        <path d="M9 7V5h6v2"></path>
                        <path d="M7 7l1 13h8l1-13"></path>
                        <path d="M10 11v6M14 11v6"></path>
                      </svg>
                      {{ isDefaultView(view) ? 'Delete default…' : 'Delete' }}
                    </button>
                  } @else if (view.isSystem) {
                    @if (!isDefaultView(view)) {
                      <button
                        type="button"
                        class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 hover:bg-prism-surface-hover"
                        (click)="toggleDefault(view)"
                      >
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"></path>
                        </svg>
                        Set as default
                      </button>
                    }
                  } @else if (view.isEditable) {
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleDefault(view)"
                    >
                      <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"></path>
                      </svg>
                      {{ isDefaultView(view) ? 'Clear default' : 'Set as default' }}
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleFavourite(view.id)"
                    >
                      @if (isFavourite(view)) {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                        </svg>
                        Remove favourite
                      } @else {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                        </svg>
                        Mark as favourite
                      }
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="startRename(view)"
                    >
                      <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3z"></path>
                        <path d="M13.5 6.5l3 3"></path>
                      </svg>
                      Rename
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 text-prism-danger hover:bg-red-50"
                      (click)="requestDelete(view)"
                    >
                      <svg class="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 7h16"></path>
                        <path d="M9 7V5h6v2"></path>
                        <path d="M7 7l1 13h8l1-13"></path>
                        <path d="M10 11v6M14 11v6"></path>
                      </svg>
                      {{ isDefaultView(view) ? 'Delete default…' : 'Delete' }}
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleDefault(view)"
                    >
                      <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z"></path>
                      </svg>
                      {{ isDefaultView(view) ? 'Clear default' : 'Set as default' }}
                    </button>
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 px-3 py-2 text-left text-prism-14 leading-5 hover:bg-prism-surface-hover"
                      (click)="toggleFavourite(view.id)"
                    >
                      @if (isFavourite(view)) {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                        </svg>
                        Remove favourite
                      } @else {
                        <svg class="h-4 w-4 shrink-0 text-prism-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4L7.5 16.7l.9-5L4.8 8.2l5-.7L12 3z"></path>
                        </svg>
                        Mark as favourite
                      }
                    </button>
                  }
                </div>
              }
            </div>
          }
        </div>
      </article>
    </ng-template>
  `,
})
export class ManageViewsDrawerComponent {
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);

  readonly open = input(false);
  readonly initialTab = input<ManageViewsTab>('recent');
  readonly recentViews = input.required<SavedView[]>();
  readonly myViews = input.required<SavedView[]>();
  readonly allViews = input.required<SavedView[]>();
  readonly currentUserId = input.required<string>();
  readonly activeViewId = input<string | null>(null);
  readonly defaultViewId = input<string | null>(null);
  readonly canSaveMore = input(true);
  readonly favouriteViewIds = input<string[] | null>(null);
  readonly isNameTaken = input<(name: string, excludingId?: string) => boolean>(
    () => false,
  );

  readonly closed = output<void>();
  readonly viewSelected = output<string>();
  readonly saveViewRequested = output<string>();
  readonly renamed = output<{ id: string; name: string }>();
  readonly deleteRequested = output<SavedView>();
  readonly favouriteToggled = output<string>();
  readonly setDefault = output<string>();
  readonly clearDefault = output<void>();
  readonly editabilityChanged = output<{ id: string; isEditable: boolean }>();

  protected readonly activeTab = signal<ManageViewsTab>('recent');
  protected readonly closing = signal(false);
  protected readonly searchQuery = signal('');
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameValue = signal('');
  protected readonly menuViewId = signal<string | null>(null);
  protected readonly poppingFavouriteId = signal<string | null>(null);
  protected readonly favouriteIds = signal<ReadonlySet<string>>(new Set());

  constructor() {
    effect(() => {
      if (this.open()) {
        this.activeTab.set(this.initialTab());
        const ids = this.favouriteViewIds();
        if (ids !== null) {
          this.favouriteIds.set(new Set(ids));
        }
      }
    });
  }

  protected readonly displayedViews = computed(() => {
    const favouriteIds = this.favouriteIds();
    const tab = this.activeTab();
    const tabViews =
      tab === 'recent'
        ? this.recentViews()
        : tab === 'my'
          ? this.myViews()
          : tab === 'favourites'
            ? [...this.allViews().filter((view) => favouriteIds.has(view.id))].sort(
                (a, b) => a.createdAt.localeCompare(b.createdAt),
              )
            : this.allViews();
    const query = this.searchQuery().trim().toLowerCase();
    if (!query) return tabViews;
    return tabViews.filter(
      (view) =>
        view.name.toLowerCase().includes(query) ||
        view.createdBy.toLowerCase().includes(query),
    );
  });

  protected readonly listedViews = computed(() => this.displayedViews());

  protected isOwned(view: SavedView): boolean {
    return !view.isSystem && view.ownerId === this.currentUserId();
  }

  protected isFavourite(view: SavedView): boolean {
    return this.favouriteIds().has(view.id);
  }

  protected onFavouriteClick(event: MouseEvent, viewId: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.toggleFavourite(viewId);
  }

  protected setTab(tab: ManageViewsTab): void {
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
      this.activeTab.set(this.initialTab());
      this.searchQuery.set('');
      this.menuViewId.set(null);
      this.poppingFavouriteId.set(null);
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
    this.menuViewId.set(null);
    this.editabilityChanged.emit({
      id: view.id,
      isEditable: !view.isEditable,
    });
  }

  protected toggleFavourite(viewId: string): void {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const firstPositions = reduceMotion ? null : this.getCardPositions();

    this.favouriteIds.update((current) => {
      const next = new Set(current);
      if (next.has(viewId)) {
        next.delete(viewId);
      } else {
        next.add(viewId);
      }
      return next;
    });

    this.menuViewId.set(null);
    this.poppingFavouriteId.set(viewId);
    this.favouriteToggled.emit(viewId);

    if (!firstPositions) return;

    afterNextRender(
      () => {
        // One extra frame so layout has settled after Angular's DOM reorder.
        requestAnimationFrame(() => this.playFlip(firstPositions));
      },
      { injector: this.injector },
    );
  }

  protected onFavouritePopEnd(viewId: string): void {
    if (this.poppingFavouriteId() === viewId) {
      this.poppingFavouriteId.set(null);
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
