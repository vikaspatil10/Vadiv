'use strict';
const { ROLES, PERMISSIONS } = require('../../config/constants');
const requireBranch = require('../../middlewares/requireBranch');
const { setIO, emitToBranch } = require('../../sockets/io');

describe('Multi-Branch RBAC & Isolation Guards', () => {
  test('only super_admin has branch management permissions', () => {
    const branchPerms = ['branches:read', 'branches:create', 'branches:update', 'branches:delete'];
    for (const perm of branchPerms) {
      expect(PERMISSIONS[perm]).toEqual([ROLES.SUPER_ADMIN]);
    }
  });

  test('super_admin is included in all operational permissions', () => {
    for (const [, allowedRoles] of Object.entries(PERMISSIONS)) {
      expect(allowedRoles).toContain(ROLES.SUPER_ADMIN);
    }
  });

  test('all roles have settings:read so branch metadata loads on login', () => {
    expect(PERMISSIONS['settings:read']).toEqual(
      expect.arrayContaining([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.WAITER, ROLES.CHEF, ROLES.COUNTER_STAFF])
    );
  });

  test('requireBranch rejects requests without req.branchId and passes with req.branchId', () => {
    const nextMissing = jest.fn();
    requireBranch({}, {}, nextMissing);
    expect(nextMissing).toHaveBeenCalledTimes(1);
    expect(nextMissing.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(nextMissing.mock.calls[0][0].statusCode).toBe(422);

    const nextValid = jest.fn();
    requireBranch({ branchId: '65f000000000000000000001' }, {}, nextValid);
    expect(nextValid).toHaveBeenCalledWith();
  });

  test('emitToBranch emits strictly to branch room and never broadcasts globally', () => {
    const roomEmit = jest.fn();
    const to = jest.fn(() => ({ emit: roomEmit }));
    const globalEmit = jest.fn();
    setIO({ to, emit: globalEmit });

    emitToBranch('branch-abc', 'order:new', { id: '1' });

    expect(to).toHaveBeenCalledWith('branch:branch-abc');
    expect(roomEmit).toHaveBeenCalledWith('order:new', { id: '1' });
    expect(globalEmit).not.toHaveBeenCalled();

    setIO(null);
  });

  test('non-super_admin cannot query super_admin users via listUsers', async () => {
    const userService = require('../../services/user.service');
    const result = await userService.listUsers(
      { role: 'super_admin', page: 1, pageSize: 20 },
      { id: 'u1', role: 'admin', branchId: 'b1' }
    );
    expect(result.users).toEqual([]);
    expect(result.total).toBe(0);
  });

  test('chef role is read-only and cannot update orders or KDS statuses', () => {
    expect(PERMISSIONS['orders:update']).not.toContain(ROLES.CHEF);
    expect(PERMISSIONS['kds:update']).not.toContain(ROLES.CHEF);
    expect(PERMISSIONS['kds:read']).toContain(ROLES.CHEF);
    expect(PERMISSIONS['orders:read']).toContain(ROLES.CHEF);
  });

  test('counter_staff can manage floor operations and today sales, but not reports, branches, settings, users, or audit logs', () => {
    expect(PERMISSIONS['reports:read']).not.toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['branches:read']).not.toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['users:read']).not.toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['users:create']).not.toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['audit:read']).not.toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['settings:update']).not.toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['dashboard:read']).toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['orders:read']).toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['orders:create']).toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['menu:create']).toContain(ROLES.COUNTER_STAFF);
    expect(PERMISSIONS['tables:create']).toContain(ROLES.COUNTER_STAFF);
  });

  test('order validator allows parcel without tableId and requires tableId for dine_in', () => {
    const { createOrderSchema } = require('../../validators/order.validator');
    const sampleItem = { menuItemId: '65f000000000000000000001', quantity: 1 };

    const parcelOk = createOrderSchema.validate({ orderType: 'parcel', items: [sampleItem] });
    expect(parcelOk.error).toBeUndefined();

    const dineInMissingTable = createOrderSchema.validate({ orderType: 'dine_in', items: [sampleItem] });
    expect(dineInMissingTable.error).toBeDefined();

    const dineInOk = createOrderSchema.validate({
      orderType: 'dine_in',
      tableId: '65f000000000000000000002',
      items: [sampleItem],
    });
    expect(dineInOk.error).toBeUndefined();
  });
});
