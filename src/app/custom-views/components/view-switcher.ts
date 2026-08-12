import { Component, ElementRef, HostListener, inject, input, output, signal } from '@angular/core';
import { SavedView } from '../models';

@Component({
  selector: 'app-view-switcher',
  standalone: true,
  template: `
    <div class="relative">
      <button
        type="button"
        class="inline-flex h-8 w-[240px] items-center justify-start gap-2 rounded-prism border border-prism-border bg-prism-surface px-2.5 text-left text-prism-14 hover:bg-prism-surface-hover"
        [attr.aria-expanded]="open()"
        aria-haspopup="listbox"
        (click)="toggle()"
      >
        <span class="min-w-0 flex-1 truncate text-left font-medium">
          {{ isModified() ? 'Unsaved view' : activeView().name }}
        </span>
        @if (isDefault() && !isModified()) {
          <span
            class="shrink-0 rounded-full bg-prism-primary-muted px-1.5 py-0.5 text-prism-13 font-semibold text-prism-primary"
            title="Default view"
          >
            Default
          </span>
        }
        <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      @if (open()) {
        <div
          class="absolute left-0 top-full z-40 mt-1 w-[240px] rounded-prism-card border border-prism-border bg-prism-surface py-1 shadow-prism-elevate"
          role="listbox"
          aria-label="Recent views"
        >
          <div class="flex items-center justify-between gap-2 px-3 py-1.5">
            <p class="text-prism-13 font-semibold uppercase tracking-wide text-prism-text-secondary">
              Recent views
            </p>
            <button
              type="button"
              class="shrink-0 text-prism-13 font-semibold text-prism-primary hover:underline"
              (click)="createView.emit(); open.set(false)"
            >
              + create view
            </button>
          </div>
          @for (view of views(); track view.id) {
            <button
              type="button"
              class="mx-1 flex w-[calc(100%-0.5rem)] min-w-0 items-center gap-2 rounded-prism px-2 py-1.5 text-left text-prism-14 hover:bg-prism-surface-hover"
              [class.bg-prism-primary-muted]="view.id === activeView().id && !isModified()"
              role="option"
              [attr.aria-selected]="view.id === activeView().id && !isModified()"
              (click)="select(view.id)"
            >
              <span class="truncate">{{ view.name }}</span>
              @if (defaultViewId() === view.id || (!defaultViewId() && view.isSystem)) {
                <span
                  class="shrink-0 rounded-full bg-prism-primary-muted px-1.5 py-0.5 text-prism-13 font-semibold text-prism-primary"
                >
                  Default
                </span>
              }
            </button>
          }

          <div class="my-1 border-t border-prism-border"></div>
          <button
            type="button"
            class="block w-full px-3 py-1.5 text-left text-prism-14 hover:bg-prism-surface-hover"
            (click)="manage.emit(); open.set(false)"
          >
            Manage views…
          </button>
          @if (!defaultViewId()) {
            <p class="px-3 py-1.5 text-prism-13 text-prism-text-secondary">
              Tip: save your filters as a view, then set it as default.
            </p>
          }
        </div>
      }
    </div>
  `,
})
export class ViewSwitcherComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  /** Recent views to list (max 5). */
  readonly views = input.required<SavedView[]>();
  readonly activeView = input.required<SavedView>();
  readonly defaultViewId = input<string | null>(null);
  readonly isDefault = input(false);
  readonly isModified = input(false);

  readonly viewSelected = output<string>();
  readonly manage = output<void>();
  readonly createView = output<void>();

  protected readonly open = signal(false);

  protected toggle(): void {
    this.open.update((value) => !value);
  }

  protected select(viewId: string): void {
    this.viewSelected.emit(viewId);
    this.open.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open.set(false);
  }
}
