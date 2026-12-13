import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard } from './core/guards/auth.guard';
import { RoleGuard } from './core/guards/role.guard';

const routes: Routes = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  {
    path: 'auth',
    loadChildren: () => import('./features/auth/auth.module').then(m => m.AuthModule),
  },
  {
    path: 'branches',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['super_admin'] },
    loadChildren: () => import('./features/branches/branches.module').then(m => m.BranchesModule),
  },
  {
    path: 'settings',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadChildren: () => import('./features/settings/settings.module').then(m => m.SettingsModule),
  },
  {
    path: 'dashboard',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['super_admin', 'admin', 'counter_staff'] },
    loadChildren: () => import('./features/dashboard/dashboard.module').then(m => m.DashboardModule),
  },
  {
    path: 'tables',
    canActivate: [AuthGuard],
    loadChildren: () => import('./features/tables/tables.module').then(m => m.TablesModule),
  },
  {
    path: 'menu',
    canActivate: [AuthGuard],
    loadChildren: () => import('./features/menu/menu.module').then(m => m.MenuModule),
  },
  {
    path: 'orders',
    canActivate: [AuthGuard],
    loadChildren: () => import('./features/orders/orders.module').then(m => m.OrdersModule),
  },
  {
    path: 'kds',
    canActivate: [AuthGuard],
    loadChildren: () => import('./features/kds/kds.module').then(m => m.KdsModule),
  },
  {
    path: 'billing',
    canActivate: [AuthGuard],
    loadChildren: () => import('./features/billing/billing.module').then(m => m.BillingModule),
  },
  {
    path: 'reports',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadChildren: () => import('./features/reports/reports.module').then(m => m.ReportsModule),
  },
  {
    path: 'users',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadChildren: () => import('./features/users/users.module').then(m => m.UsersModule),
  },
  {
    path: 'audit',
    canActivate: [AuthGuard, RoleGuard],
    data: { roles: ['super_admin', 'admin'] },
    loadChildren: () => import('./features/audit/audit.module').then(m => m.AuditModule),
  },
  { path: '403', loadChildren: () => import('./features/auth/auth.module').then(m => m.AuthModule) },
  { path: '**', redirectTo: '/dashboard' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
