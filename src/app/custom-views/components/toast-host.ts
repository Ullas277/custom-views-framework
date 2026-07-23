import { Component, inject } from '@angular/core';
import { ToastService } from '../toast.service';

@Component({
  selector: 'app-toast-host',
  standalone: true,
  template: `
    <div
      class="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
      aria-relevant="additions"
    >
      @for (toast of toasts(); track toast.id) {
        <div
          class="pointer-events-auto flex items-start gap-3 rounded-prism-card border px-3 py-2.5 text-prism-14 shadow-prism-elevate"
          [class]="toneClass(toast.tone)"
          role="status"
        >
          <p class="flex-1 leading-5">{{ toast.message }}</p>
          <button
            type="button"
            class="rounded-prism px-1 text-prism-16 leading-none opacity-70 hover:opacity-100"
            (click)="toastService.dismiss(toast.id)"
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  protected readonly toastService = inject(ToastService);
  protected readonly toasts = this.toastService.toasts;

  protected toneClass(tone: 'success' | 'error' | 'info'): string {
    switch (tone) {
      case 'success':
        return 'border-prism-success/30 bg-white text-prism-success';
      case 'error':
        return 'border-prism-danger/30 bg-white text-prism-danger';
      default:
        return 'border-prism-border bg-white text-prism-text';
    }
  }
}
