import { Component, Input, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="status-badge {{ status }}">{{ status }}</span>`,
})
export class StatusBadgeComponent {
  @Input() status = '';
}
