import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-unsaved-changes-dialog',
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
          aria-labelledby="unsaved-title"
          (click)="$event.stopPropagation()"
        >
          <h2 id="unsaved-title" class="text-prism-18 font-semibold text-prism-text">
            {{ title() }}
          </h2>
          <p class="mt-2 text-prism-14 text-prism-text-secondary">{{ message() }}</p>
          <div class="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              class="rounded-prism px-3 py-2 text-prism-14 hover:bg-prism-surface-hover"
              (click)="stay.emit()"
            >
              {{ stayLabel() }}
            </button>
            <button
              type="button"
              class="rounded-prism border border-prism-border px-3 py-2 text-prism-14 hover:bg-prism-surface-hover"
              (click)="discardAndLeave.emit()"
            >
              {{ discardLabel() }}
            </button>
            @if (showSave()) {
              <button
                type="button"
                class="rounded-prism bg-prism-primary px-3 py-2 text-prism-14 font-semibold text-prism-text-inverse hover:bg-prism-primary-hover"
                (click)="saveFirst.emit()"
              >
                {{ saveLabel() }}
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
})
export class UnsavedChangesDialogComponent {
  readonly open = input(false);
  readonly title = input('Unsaved changes');
  readonly message = input(
    'You have unsaved changes to this view. What would you like to do?',
  );
  readonly stayLabel = input('Stay');
  readonly discardLabel = input('Discard & leave');
  readonly saveLabel = input('Save first');
  readonly showSave = input(true);

  readonly stay = output<void>();
  readonly discardAndLeave = output<void>();
  readonly saveFirst = output<void>();

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.stay.emit();
    }
  }
}
