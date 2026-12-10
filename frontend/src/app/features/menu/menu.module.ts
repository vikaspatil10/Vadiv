import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CategoryListComponent } from './category-list/category-list.component';
import { MenuItemListComponent } from './menu-item-list/menu-item-list.component';

const routes: Routes = [
  { path: '', redirectTo: 'items', pathMatch: 'full' },
  { path: 'categories', component: CategoryListComponent },
  { path: 'items', component: MenuItemListComponent },
];

@NgModule({
  declarations: [CategoryListComponent, MenuItemListComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class MenuModule {}
