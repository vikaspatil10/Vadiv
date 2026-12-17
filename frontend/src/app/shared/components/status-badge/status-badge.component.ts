import { Component, ChangeDetectionStrategy, computed, input } from '@angular/core';
import { TagModule } from 'primeng/tag';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './status-badge.component.html',
  styleUrls: ['./status-badge.component.scss'],
})
export class StatusBadgeComponent {
  readonly status = input('');

  readonly displayLabel = computed(() => {
    const s = this.status();
    if (s === 'pending') return 'KOT Active';
    if (s === 'parcel') return 'PARCEL';
    if (s === 'dine_in') return 'DINE-IN';
    return s;
  });
}
