import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-shared-save-confirm-dialog',
  standalone: true,
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-[70] flex items-center justify-center bg-[color:var(--prism-overlay)] p-4"
        role="presentation"
        (click)="onBackdrop($event)"
      >
        <div
          class="w-full max-w-md rounded-prism-card bg-prism-surface p-4 shadow-prism-elevate"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-view-title"
          (click)="$event.stopPropagation()"
        >
          <h2 id="update-view-title" class="text-prism-18 font-semibold text-prism-text">
            {{ isShared() ? 'Update shared view?' : 'Update existing view?' }}
          </h2>
          <p class="mt-2 text-prism-14 text-prism-text-secondary">
            @if (isShared()) {
              Saving will change
              <span class="font-semibold text-prism-text">“{{ viewName() }}”</span>
              for everyone. Created by {{ createdBy() }}.
            } @else {
              Saving will overwrite your existing view
              <span class="font-semibold text-prism-text">“{{ viewName() }}”</span>
              with the current filters and settings.
            }
          </p>
          <div class="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              class="rounded-prism px-3 py-2 text-prism-14 hover:bg-prism-surface-hover"
              (click)="cancelled.emit()"
            >
              Cancel
            </button>
            <button
              type="button"
              class="rounded-prism border border-prism-border px-3 py-2 text-prism-14 hover:bg-prism-surface-hover disabled:opacity-50"
              [disabled]="!canSaveAsNew()"
              (click)="saveAsNew.emit()"
            >
              Save as new view
            </button>
            <button
              type="button"
              class="rounded-prism px-3 py-2 text-prism-14 font-semibold text-white hover:opacity-90"
              [class.bg-prism-danger]="isShared()"
              [class.bg-prism-primary]="!isShared()"
              (click)="confirmed.emit()"
            >
              {{ isShared() ? 'Update shared view' : 'Update view' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class SharedSaveConfirmDialogComponent {
  readonly open = input(false);
  readonly viewName = input('');
  readonly createdBy = input('');
  readonly canSaveAsNew = input(true);
  /** When true, warn that the update affects other users. */
  readonly isShared = input(false);

  readonly confirmed = output<void>();
  readonly saveAsNew = output<void>();
  readonly cancelled = output<void>();

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancelled.emit();
    }
  }
}
