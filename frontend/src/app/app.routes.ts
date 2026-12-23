import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

export const routes: Routes = [
  { path: '', redirectTo: '/orders', pathMatch: 'full' },
  {
    path: 'auth',
    children: [
      {
        path: 'login',
        loadComponent: () => import('./features/auth/login/login.component').then(m => m.LoginComponent),
      },
      { path: '', redirectTo: 'login', pathMatch: 'full' },
    ],
  },
  {
    path: 'branches',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['super_admin'] },
    loadComponent: () => import('./features/branches/branch-list/branch-list.component').then(m => m.BranchListComponent),
  },
  {
    path: 'settings',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent),
  },
  {
    path: 'dashboard',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['super_admin', 'admin', 'counter_staff'] },
    children: [
      {
        path: '',
        loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
      },
      { path: 'orders', redirectTo: '/orders', pathMatch: 'full' },
    ],
  },
  {
    path: 'tables',
    canActivate: [authGuard],
    loadComponent: () => import('./features/tables/table-list/table-list.component').then(m => m.TableListComponent),
  },
  {
    path: 'menu',
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'items', pathMatch: 'full' },
      {
        path: 'categories',
        loadComponent: () => import('./features/menu/category-list/category-list.component').then(m => m.CategoryListComponent),
      },
      {
        path: 'items',
        loadComponent: () => import('./features/menu/menu-item-list/menu-item-list.component').then(m => m.MenuItemListComponent),
      },
    ],
  },
  {
    path: 'orders',
    canActivate: [authGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./features/orders/order-list/order-list.component').then(m => m.OrderListComponent),
      },
      {
        path: 'new',
        loadComponent: () => import('./features/orders/order-entry/order-entry.component').then(m => m.OrderEntryComponent),
      },
    ],
  },
  {
    path: 'kds',
    canActivate: [authGuard],
    loadComponent: () => import('./features/kds/kds.component').then(m => m.KdsComponent),
  },
  {
    path: 'billing',
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'generate', pathMatch: 'full' },
      {
        path: 'generate',
        loadComponent: () => import('./features/billing/billing-generate/billing-generate.component').then(m => m.BillingGenerateComponent),
      },
      {
        path: ':id',
        loadComponent: () => import('./features/billing/bill/bill.component').then(m => m.BillComponent),
      },
    ],
  },
  {
    path: 'reports',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadComponent: () => import('./features/reports/report.component').then(m => m.ReportComponent),
  },
  {
    path: 'users',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadComponent: () => import('./features/users/user-list/user-list.component').then(m => m.UserListComponent),
  },
  {
    path: 'audit',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadComponent: () => import('./features/audit/audit.component').then(m => m.AuditComponent),
  },
  {
    path: '403',
    loadComponent: () => import('./shared/components/forbidden/forbidden.component').then(m => m.ForbiddenComponent),
  },
  { path: '**', redirectTo: '/orders' },
];
