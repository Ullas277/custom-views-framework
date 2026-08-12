import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-confirm-dialog',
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
          aria-labelledby="confirm-title"
          (click)="$event.stopPropagation()"
        >
          <h2 id="confirm-title" class="text-prism-18 font-semibold text-prism-text">
            {{ title() }}
          </h2>
          <p class="mt-2 text-prism-14 text-prism-text-secondary">{{ message() }}</p>
          <div class="mt-4 flex justify-end gap-2">
            <button
              type="button"
              class="rounded-prism px-3 py-2 text-prism-14 hover:bg-prism-surface-hover"
              (click)="cancelled.emit()"
            >
              Cancel
            </button>
            <button
              type="button"
              class="rounded-prism px-3 py-2 text-prism-14 font-semibold text-white hover:opacity-90"
              [class.bg-prism-danger]="danger()"
              [class.bg-prism-primary]="!danger()"
              (click)="confirmed.emit()"
            >
              {{ confirmLabel() }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  readonly open = input(false);
  readonly title = input('Confirm');
  readonly message = input('');
  readonly confirmLabel = input('Delete');
  readonly danger = input(true);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancelled.emit();
    }
  }
}
