import { Component, computed, effect, input, output, signal } from '@angular/core';

@Component({
  selector: 'app-save-view-dialog',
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
          aria-labelledby="save-view-title"
          (click)="$event.stopPropagation()"
        >
          <h2 id="save-view-title" class="text-prism-18 font-semibold text-prism-text">
            Save as new view
          </h2>
          <p class="mt-1 text-prism-13 text-prism-text-secondary">
            Suggested from your current filters. Edit the name before saving.
          </p>

          <label class="mt-4 block text-prism-13 font-medium text-prism-text">
            View name
            <input
              class="mt-1 w-full rounded-prism border border-prism-border-muted px-3 py-2 text-prism-14 outline-none focus:border-prism-primary focus:ring-2 focus:ring-prism-primary/30"
              [class.border-prism-danger]="!!nameTakenError()"
              [value]="name()"
              (input)="onInput($event)"
              (keydown.enter)="confirm()"
              autofocus
            />
          </label>

          @if (sameStateHint()) {
            <p class="mt-2 text-prism-13 text-prism-text-secondary">
              {{ sameStateHint() }}
            </p>
          }

          @if (nameTakenError()) {
            <p class="mt-2 text-prism-13 text-prism-danger">
              {{ nameTakenError() }}
              @if (suggestedUniqueName()) {
                <button
                  type="button"
                  class="ml-1 font-semibold text-prism-primary underline"
                  (click)="useSuggested()"
                >
                  Use “{{ suggestedUniqueName() }}”
                </button>
              }
            </p>
          } @else if (error()) {
            <p class="mt-2 text-prism-13 text-prism-danger">{{ error() }}</p>
          }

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
              class="rounded-prism bg-prism-primary px-3 py-2 text-prism-14 font-semibold text-prism-text-inverse hover:bg-prism-primary-hover disabled:opacity-50"
              [disabled]="!canConfirm()"
              (click)="confirm()"
            >
              Save view
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class SaveViewDialogComponent {
  readonly open = input(false);
  readonly suggestedName = input('My view');
  readonly error = input<string | null>(null);
  readonly isNameTaken = input<(name: string) => boolean>(() => false);
  readonly suggestUniqueName = input<(name: string) => string>((name) => name);
  readonly sameStateHint = input<string | null>(null);

  readonly confirmed = output<string>();
  readonly cancelled = output<void>();

  protected readonly name = signal('My view');

  protected readonly nameTakenError = computed(() => {
    const trimmed = this.name().trim();
    if (!trimmed) return null;
    if (this.isNameTaken()(trimmed)) {
      return 'A view with this name already exists.';
    }
    return null;
  });

  protected readonly suggestedUniqueName = computed(() => {
    if (!this.nameTakenError()) return null;
    return this.suggestUniqueName()(this.name().trim());
  });

  protected readonly canConfirm = computed(() => {
    const trimmed = this.name().trim();
    return Boolean(trimmed) && !this.nameTakenError();
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        this.name.set(this.suggestedName());
      }
    });
  }

  protected onInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected useSuggested(): void {
    const suggested = this.suggestedUniqueName();
    if (suggested) this.name.set(suggested);
  }

  protected confirm(): void {
    if (!this.canConfirm()) return;
    this.confirmed.emit(this.name().trim());
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancelled.emit();
    }
  }
}
