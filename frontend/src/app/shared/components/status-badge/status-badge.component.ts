import { Component, Input, ChangeDetectionStrategy } from '@angular/core';

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './status-badge.component.html',
  styleUrls: ['./status-badge.component.scss'],
})
export class StatusBadgeComponent {
  @Input() status = '';

  get displayLabel(): string {
    if (this.status === 'pending') return 'KOT Active';
    if (this.status === 'parcel') return 'PARCEL';
    if (this.status === 'dine_in') return 'DINE-IN';
    return this.status;
  }
}
