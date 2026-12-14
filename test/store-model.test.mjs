import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartIssue, cartTotal, inStock, selectProducts } from '../public/store-model.mjs';

const product = (overrides) => ({
    id: 'p', type: 'movies', name: 'فيلم', price: 1000, stock: 5, created_at: '2026-01-01T00:00:00Z', ...overrides
});

const catalog = [
    product({ id: 'movie', name: 'ظلّ الساموراي', price: 5000, created_at: '2026-03-01T00:00:00Z', specs: { الدقة: '4K' } }),
    product({ id: 'series', type: 'series', name: 'شوارع لندن', price: 9000 }),
    product({ id: 'pcgame', type: 'pcgames', name: 'Neon Circuit', price: 12000, created_at: '2026-05-01T00:00:00Z' }),
    product({ id: 'ps', type: 'playstation', name: 'لعبة بلايستيشن', price: 18000, stock: 0 }),
    product({ id: 'cpu', type: 'component', component_type: 'cpu', name: 'Ryzen 5 7600', price: 25000 })
];

test('Arabic and Latin search share the same normalization', () => {
    assert.deepEqual(selectProducts(catalog, { query: 'الساموراي' }).map(p => p.id), ['movie']);
    assert.deepEqual(selectProducts(catalog, { query: 'ساموراي' }).map(p => p.id), ['movie']);
    assert.deepEqual(selectProducts(catalog, { query: 'neon' }).map(p => p.id), ['pcgame']);
    assert.deepEqual(selectProducts(catalog, { query: 'ألعاب' }).map(p => p.id), ['pcgame', 'ps']);
    assert.deepEqual(selectProducts(catalog, { query: 'شوارع لندن' }).map(p => p.id), ['series']);
    assert.deepEqual(selectProducts(catalog, { query: 'معالج' }).map(p => p.id), ['cpu']);
    assert.deepEqual(selectProducts(catalog, { query: '٤k' }).map(p => p.id), ['movie']);
});

test('filters combine category, availability and price range', () => {
    assert.deepEqual(selectProducts(catalog, { category: 'games' }).map(p => p.id), ['pcgame', 'ps']);
    assert.deepEqual(selectProducts(catalog, { category: 'games', available: true }).map(p => p.id), ['pcgame']);
    assert.deepEqual(selectProducts(catalog, { min: 6000, max: 13000 }).map(p => p.id), ['pcgame', 'series']);
    assert.equal(selectProducts(catalog, { query: 'غير موجود' }).length, 0);
});

test('sorting is stable for prices and newest items', () => {
    assert.deepEqual(selectProducts(catalog, { sort: 'price-asc' }).map(p => p.price), [5000, 9000, 12000, 18000, 25000]);
    assert.deepEqual(selectProducts(catalog, { sort: 'price-desc' }).map(p => p.price), [25000, 18000, 12000, 9000, 5000]);
    assert.equal(selectProducts(catalog, { sort: 'latest' })[0].id, 'pcgame');
});

test('cart totals add lines without floating point drift', () => {
    assert.equal(cartTotal([{ price: 5000, quantity: 2 }, { price: 12000, quantity: 1 }]), 22000);
    assert.equal(cartTotal([]), 0);
    assert.equal(inStock({ stock: 0 }), false);
    assert.equal(inStock({ stock: '3' }), true);
});

test('cart validation mirrors server quantity, stock and line limits', () => {
    const byId = new Map(catalog.map(p => [p.id, p]));
    assert.equal(cartIssue([{ ...catalog[0], quantity: 2 }], byId), '');
    assert.match(cartIssue([{ ...catalog[0], quantity: 6 }], byId), /الحد المتاح/);
    assert.match(cartIssue([{ ...catalog[3], quantity: 1 }], byId), /غير متوفر/);
    assert.match(cartIssue([{ ...catalog[0], quantity: 11 }, { ...catalog[0], quantity: 10 }], byId), /الحد المتاح/);
    assert.match(cartIssue([{ ...catalog[0], quantity: 31 }], byId), /الحد المتاح/);
    assert.equal(cartIssue([{ ...catalog[0], quantity: 1, type: 'custom_build', components: [{ id: 'cpu' }] }], byId), '');
    const many = Array.from({ length: 31 }, (_, index) => ({ ...catalog[0], id: `line-${index}`, quantity: 1 }));
    const manyById = new Map(many.map(p => [p.id, p]));
    assert.match(cartIssue(many, manyById), /30/);
});
