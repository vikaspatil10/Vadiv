import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { MenuService } from '../menu.service';

@Component({
  selector: 'app-category-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="padding:24px">
      <h2>Menu Categories</h2>
      <div cdkDropList (cdkDropListDropped)="drop($event)" style="display:flex;flex-direction:column;gap:8px">
        <mat-card *ngFor="let cat of categories" cdkDrag style="display:flex;align-items:center;padding:12px 16px">
          <mat-icon cdkDragHandle style="cursor:move;margin-right:12px;color:#999">drag_handle</mat-icon>
          <span style="flex:1">{{ cat.name }}</span>
          <app-status-badge [status]="cat.isActive ? 'active' : 'inactive'"></app-status-badge>
        </mat-card>
      </div>
    </div>
  `,
})
export class CategoryListComponent implements OnInit {
  categories: any[] = [];
  constructor(private menuService: MenuService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.menuService.getCategories().subscribe(res => {
      this.categories = (res.data as any) || [];
      this.cdr.markForCheck();
    });
  }

  drop(event: CdkDragDrop<any[]>): void {
    moveItemInArray(this.categories, event.previousIndex, event.currentIndex);
    this.categories.forEach((cat, i) => {
      this.menuService.updateCategory(cat._id, { displayOrder: i }).subscribe();
    });
  }
}
