const test = require('node:test');
const assert = require('node:assert/strict');
const { configuration, evaluateCoupon } = require('../src/services/couponRules');
const coupon = overrides => ({...configuration({code:' sale ',discount_type:'percent',discount_value:12.5,min_spend:200,max_discount_amount:75}), id:1, used_count:0, ...overrides});
test('normalization, complete constraints and partial update', () => {
  const c = coupon();
  assert.equal(c.code, 'SALE');
  assert.equal(configuration({title:'Promo'}, c).discount_value,'12.50');
  for (const value of [-1,100.01,NaN,Infinity,'abc','',[],true,'1.001']) assert.throws(()=>configuration({discount_value:value},c), {status:400});
  for (const value of [0,-1,1.5,'abc',{},false]) assert.throws(()=>configuration({usage_limit:value},c), {status:400});
  for (const invalid of [{code:'  '},{code:'x'.repeat(51)},{valid_from:'2027-02-30'},{valid_from:'2027-02-02',valid_until:'2027-02-01'},{min_spend:-1},{max_discount_amount:-1},{discount_type:'invalid'}]) assert.throws(()=>configuration(invalid,c),{status:400});
  assert.deepEqual(configuration({is_active:false}, coupon({discount_value:150})), {is_active:false});
});
test('minimum, percentage, proper decimal rounding, cap and flat limit', () => {
  assert.throws(()=>evaluateCoupon(coupon(),199.99),{status:400});
  assert.equal(evaluateCoupon(coupon(),200).discount_amount,25);
  assert.equal(evaluateCoupon(coupon(),200.04).discount_amount,25.01);
  assert.equal(evaluateCoupon(coupon(),1000).discount_amount,75);
  const flat = coupon({discount_type:'flat',discount_value:'600',min_spend:0,max_discount_amount:100});
  assert.equal(evaluateCoupon(flat,500).discount_amount,100);
  assert.equal(evaluateCoupon(flat,50).discount_amount,50);
  assert.equal(evaluateCoupon(flat,0).discount_amount,0);
  for (const value of ['abc',-1,NaN,{},true,null,undefined]) assert.throws(()=>evaluateCoupon(coupon(),value),{status:400});
});
test('invalid or exhausted coupon rejected; Malaysia midnight boundaries are inclusive', () => {
  assert.throws(()=>evaluateCoupon(coupon({is_active:false}),500),{status:400});
  assert.throws(()=>evaluateCoupon(coupon({usage_limit:2,used_count:2}),500),{status:400});
  assert.throws(()=>evaluateCoupon(coupon({discount_value:150}),500),{status:400});
  const c = coupon({valid_from:'2027-01-02',valid_until:'2027-01-02'});
  assert.throws(()=>evaluateCoupon(c,500,new Date('2027-01-01T15:59:59Z')), {status:400});
  assert.equal(evaluateCoupon(c,500,new Date('2027-01-01T16:00:00Z')).discount_amount,62.5);
  assert.equal(evaluateCoupon(c,500,new Date('2027-01-02T15:59:59Z')).discount_amount,62.5);
  assert.throws(()=>evaluateCoupon(c,500,new Date('2027-01-02T16:00:00Z')), {status:400});
});
