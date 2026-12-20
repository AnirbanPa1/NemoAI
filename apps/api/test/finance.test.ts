import assert from 'node:assert/strict';
import test from 'node:test';
import {formatMoney,parseAmount,profile,type RecordOf} from '@nemo/contracts';
import {monthlyIncome,offsetMonth,purchaseImpact,summarize} from '../src/finance.ts';
import {extractRows,fingerprint} from '../src/statements.ts';
import {demoProfile,statementLines} from './fixtures.ts';

test('normalizes income without mistaking irregular or missing amounts for recurring zero',()=>{
  assert.equal(monthlyIncome([]),null);
  assert.equal(monthlyIncome([{name:'Gift',frequency:'irregular',amount:10_000}]),null);
  assert.equal(monthlyIncome([{name:'Salary',frequency:'monthly',amount:0}]),0);
  assert.equal(monthlyIncome([{name:'Part-time',frequency:'biweekly',amount:120_000}]),260_000);
  assert.equal(monthlyIncome(demoProfile.income),5_800_000);
});
test('formats currency and parses decimal inputs exactly',()=>{
  assert.equal(formatMoney(12_345_650,'INR'),'₹1,23,456.50');
  assert.equal(formatMoney(-12500,'USD'),'-$125');
  assert.equal(formatMoney(null,'USD'),'—');
  assert.equal(parseAmount('0.29'),29);
  assert.equal(parseAmount('2.3'),230);
  assert.throws(()=>parseAmount('1.001'));
  assert.equal(offsetMonth('2025-12',1),'2026-01');
});
test('separates recorded, estimated, unknown and explicit zero values',()=>{
  const empty=summarize(profile.parse({}),{transactions:[],incomes:[],budgets:[],goals:[],contributions:[]},'2026-12');
  assert.equal(empty.actualExpenses,null);
  assert.equal(empty.estimateIncome,null);
  assert.equal(empty.estimatedRemaining,null);
  const zero=summarize(profile.parse({expenses:{Housing:0}}),{transactions:[],incomes:[],budgets:[],goals:[],contributions:[]},'2026-12');
  assert.equal(zero.estimateExpenses,0);
  assert.equal(zero.estimatedRemaining,null);
});
test('filters periods, nets refunds, excludes transfers and avoids commitment double-counting',()=>{
  const transactions=extractRows(statementLines.flat().join('\n'));
  transactions.push({...transactions[0]!,date:'2026-11-15'});
  const summary=summarize({...demoProfile,commitments:[...demoProfile.commitments,{name:'Already budgeted',amount:5000,includedInExpenses:true}]},{
    transactions,incomes:[],budgets:[{id:'monthly',amount:2_000_000,category:null,month:'2026-12'},{id:'housing',amount:1_300_000,category:'Housing',month:'2026-12'}],
    goals:[{id:'goal',name:'Emergency fund',initial:20_000,target:50_000}],
    contributions:[{id:'contribution',goalId:'goal',amount:35_000,date:'2026-12-01'}],
  },'2026-12');
  assert.equal(summary.actualIncome,5_400_000);
  assert.equal(summary.actualExpenses,2_189_900);
  assert.equal(summary.actualRemaining,3_210_100);
  assert.equal(summary.subscriptions,29_900);
  assert.equal(summary.estimateExpenses,3_369_800);
  assert.equal(summary.budgets[1]?.remaining,-100_000);
  assert.equal(summary.goals[0]?.saved,55_000);
  assert.equal(summary.goals[0]?.remaining,0);
  assert.equal(summary.recent.length,5);
  assert.equal(purchaseImpact(summary,20_000,'Housing').recordedAfter,3_190_100);
  assert.equal(purchaseImpact(summary,20_000,'Housing').budgets[1]?.after,-120_000);
});
test('keeps unclear directions excluded and normalizes duplicate identity',()=>{
  const [row]=extractRows('2026-12-01 Grocery Store 199.50');
  assert.ok(row);
  assert.equal(row.ambiguous,true);
  assert.equal(row.included,false);
  assert.equal(row.amount,19_950);
  const duplicate:RecordOf<'transaction'>={...row,description:'  grocery  STORE '};
  assert.equal(fingerprint(row),fingerprint(duplicate));
  assert.deepEqual(extractRows('2026-02-30 BAD DATE -2.00'),[]);
  assert.equal(extractRows('07-Dec-2026 Metro ₹50.00 DR','INR')[0]?.date,'2026-12-07');
  assert.equal(extractRows('07-Dec-2026 Metro +50.00 DR','INR')[0]?.ambiguous,true);
  assert.throws(()=>extractRows('07-Dec-2026 Metro $50.00 DR','INR'),/currency/);
});

test('reads recognized debit and credit columns without using running balances',()=>{
  const rows=extractRows([
    'Date  Description  Debit  Credit  Balance',
    '02/12/2026  Monthly salary  -  1,23,456.00  3,23,456.00',
    '03-12-2026  Supermarket  1,234.56  -  322,221.44',
    '4 December 2026  Ambiguous  10.00  20.00  322,231.44',
  ].join('\n'));
  assert.deepEqual(rows.map(({date,amount,type})=>({date,amount,type})),[
    {date:'2026-12-02',amount:12_345_600,type:'income'},
    {date:'2026-12-03',amount:123_456,type:'expense'},
  ]);
  assert.deepEqual(extractRows('Dec 4, 2026 Grocery Store -12.50 1000.00'),[]);
  const [wrapped]=extractRows('4 December 2026 Green Grocer\nWeekly shopping -425.50');
  assert.equal(wrapped?.description,'Green Grocer Weekly shopping');
  assert.equal(wrapped?.amount,42_550);
});
