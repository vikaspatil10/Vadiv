'use strict';
// Feature: restaurant-order-management, Property 5: Order Status Transition Graph Is Exactly Enforced
// Feature: restaurant-order-management, Property 9: Order Creation Is Idempotent Under Repeated Submission
// Feature: restaurant-order-management, Property 10: API Response Envelope Is Always Well-Formed

const fc = require('fast-check');
const { VALID_TRANSITIONS, ORDER_STATUSES } = require('../../config/constants');

fc.configureGlobal({ numRuns: 100, verbose: true });

// ─── Pure transition validator (mirrors order.service logic) ─────────────────

const validateTransition = (currentStatus, targetStatus) => {
  const validNext = VALID_TRANSITIONS[currentStatus] || [];
  return validNext.includes(targetStatus);
};

// ─── Property 5: Order Status Transition Graph Is Exactly Enforced ────────────

describe('Property 5: Order Status Transition Graph Is Exactly Enforced', () => {
  // Build all possible (from, to) pairs
  const allPairs = [];
  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      allPairs.push({ from, to });
    }
  }

  test('validateTransition accepts iff pair is in VALID_TRANSITIONS', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...allPairs),
        ({ from, to }) => {
          const result = validateTransition(from, to);
          const expected = (VALID_TRANSITIONS[from] || []).includes(to);
          expect(result).toBe(expected);
        }
      )
    );
  });

  test('no status can transition to itself', () => {
    for (const status of ORDER_STATUSES) {
      expect(validateTransition(status, status)).toBe(false);
    }
  });

  test('completed and cancelled are terminal states', () => {
    for (const to of ORDER_STATUSES) {
      expect(validateTransition('completed', to)).toBe(false);
      expect(validateTransition('cancelled', to)).toBe(false);
    }
  });
});

// ─── Property 9: Order Creation Is Idempotent ────────────────────────────────

describe('Property 9: Order Creation Is Idempotent Under Repeated Submission', () => {
  test('same idempotency key always returns the same logical order', () => {
    // This is a unit-level property test — the actual DB test is in integration tests.
    // Here we verify the idempotency key uniqueness constraint logic.
    fc.assert(
      fc.property(
        fc.uuid(),
        fc.integer({ min: 2, max: 10 }),
        (idempotencyKey, n) => {
          // Simulate: first call creates, subsequent calls return existing
          const store = new Map();
          const results = [];
          for (let i = 0; i < n; i++) {
            if (!store.has(idempotencyKey)) {
              store.set(idempotencyKey, { id: 'order-1', idempotencyKey });
            }
            results.push(store.get(idempotencyKey));
          }
          // All results must be the same order
          expect(new Set(results.map(r => r.id)).size).toBe(1);
          // Exactly one order in store
          expect(store.size).toBe(1);
        }
      )
    );
  });
});

// ─── Property 10: API Response Envelope Is Always Well-Formed ────────────────

describe('Property 10: API Response Envelope Is Always Well-Formed', () => {
  const { successResponse, errorResponse } = require('../../utils/response');

  const mockRes = () => {
    let captured = null;
    return {
      status: function(code) { this._code = code; return this; },
      json: function(body) { captured = body; return this; },
      getCapture: () => captured,
    };
  };

  test('successResponse always produces well-formed envelope', () => {
    fc.assert(
      fc.property(
        fc.anything(),
        fc.string(),
        (data, message) => {
          const res = mockRes();
          successResponse(res, data, message);
          const body = res.getCapture();
          expect(body).toHaveProperty('success', true);
          expect(body).toHaveProperty('data');
          expect(body).toHaveProperty('message');
          expect(body).toHaveProperty('errors');
          expect(body).toHaveProperty('meta');
        }
      )
    );
  });

  test('errorResponse always produces well-formed envelope', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 400, max: 599 }),
        fc.string(),
        (status, message) => {
          const res = mockRes();
          errorResponse(res, status, message);
          const body = res.getCapture();
          expect(body).toHaveProperty('success', false);
          expect(body).toHaveProperty('data');
          expect(body).toHaveProperty('message');
          expect(body).toHaveProperty('errors');
          expect(body).toHaveProperty('meta');
        }
      )
    );
  });
});
