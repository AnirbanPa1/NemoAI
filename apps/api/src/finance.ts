import { categories as standardCategories, type Profile, type RecordOf } from '@nemo/contracts';

const monthlyFactors = { weekly:52/12, biweekly:26/12, 'twice-monthly':2, monthly:1, quarterly:1/3, annually:1/12, irregular:0 };
export function monthlyIncome(incomes: Profile['income']) {
  const known = incomes.flatMap(item => item.frequency !== 'irregular' && item.amount !== undefined
    ? [Math.round(item.amount * monthlyFactors[item.frequency])] : []);
  return known.length ? known.reduce((sum, amount) => sum+amount,0) : null;
}
export function currentMonth() {
  return new Date().toISOString().slice(0,7);
}
export function offsetMonth(period:string,offset:number) {
  const date=new Date(period+'-15T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+offset);
  return date.toISOString().slice(0,7);
}
export function spendingByCategory(activity:Pick<RecordOf<'transaction'>,'type'|'amount'|'category'>[]){
  const categories=new Map<string,number>();
  for(const item of activity){
    if(item.type!=='expense'&&item.type!=='refund') continue;
    categories.set(item.category,(categories.get(item.category)??0)+item.amount*(item.type==='refund'?-1:1));
  }
  return categories;
}
export function summarize(profile: Profile, records: {
  transactions: RecordOf<'transaction'>[];
  incomes: RecordOf<'income'>[];
  budgets: RecordOf<'budget'>[];
  goals: RecordOf<'goal'>[];
  contributions: RecordOf<'contribution'>[];
}, month: string) {
  const activity = records.transactions.filter(item => item.date.startsWith(month));
  const incomeSources = [...profile.income,...records.incomes];
  const estimateIncome = monthlyIncome(incomeSources);
  const observedIncome = activity.filter(item => item.type === 'income');
  const actualIncome = observedIncome.length ? observedIncome.reduce((sum,item) => sum+item.amount,0) : null;
  const spend = activity.filter(item => item.type === 'expense' || item.type === 'refund');
  const categories = spendingByCategory(spend);
  const actualExpenses = spend.length ? [...categories.values()].reduce((sum,amount) => sum+amount,0) : null;
  const extraCommitments = profile.commitments.filter(item => !item.includedInExpenses);
  const estimates = [...Object.values(profile.expenses), ...extraCommitments.flatMap(item => item.amount === undefined ? [] : [item.amount])];
  const estimateExpenses = estimates.length ? estimates.reduce((sum, amount) => sum+amount, 0) : null;
  
  const estimatedCategories = new Map<string, number>(Object.entries(profile.expenses));

  for (const commitment of extraCommitments) {
    if (commitment.amount === undefined) continue;

    const category = 'Additional commitments';

    estimatedCategories.set(
      category,
      (estimatedCategories.get(category) ?? 0)
        + commitment.amount
    );
  }

  const estimateBreakdown = [...estimatedCategories]
    .map(([category, amount]) => ({
      category,
      amount,
    }))
    .sort((a, b) => b.amount - a.amount);
  const difference = (income: number | null, expenses: number | null) =>
    income === null || expenses === null ? null : income-expenses;
  const breakdown = [...categories].map(([category, amount]) => ({category, amount})).sort((a,b) => b.amount-a.amount);
  const budgets = records.budgets.filter(item => item.month === month).map(item => {
    const spent = item.category ? categories.get(item.category) ?? 0 : actualExpenses ?? 0;
    return {...item, spent, remaining:item.amount-spent};
  });
  const goals = records.goals.map(item => {
    const saved = item.initial + records.contributions.filter(entry => entry.goalId === item.id).reduce((sum,entry) => sum+entry.amount,0);
    return {...item, saved, remaining:Math.max(0,item.target-saved), progress:saved/item.target};
  });
  const priorSubscriptions = new Set(records.transactions
    .filter(item=>item.date.startsWith(offsetMonth(month,-1))&&item.type==='expense'&&item.category==='Subscriptions')
    .map(item=>item.description.trim().toLowerCase()));
  const recurringSubscriptions = new Map<string,number>();
  for (const item of activity) {
    const key=item.description.trim().toLowerCase();
    if(item.type==='expense'&&item.category==='Subscriptions'&&priorSubscriptions.has(key)) {
      recurringSubscriptions.set(key,(recurringSubscriptions.get(key)??0)+item.amount);
    }
  }
  const discretionary = breakdown.filter(item=>['Shopping','Entertainment','Subscriptions'].includes(item.category)&&item.amount>0);
  const plannedSavings = records.contributions.filter(item=>item.date.startsWith(month)).reduce((total,item)=>total+item.amount,0);
  return {
    month, currency:profile.currency, actualIncome, actualExpenses, estimateIncome, estimateExpenses,
    actualRemaining:difference(actualIncome,actualExpenses),
    estimatedRemaining:difference(estimateIncome,estimateExpenses), savings:profile.savings ?? null,
    incomeSources:incomeSources.map(({name,amount,frequency})=>({name,amount:amount??null,frequency})),
    commitments:profile.commitments.map(({name,amount,includedInExpenses}) => ({name,amount:amount ?? null,includedInExpenses})),
    existingDebt:profile.debt??null,
    breakdown, estimateBreakdown, budgets, goals,
    subscriptions:categories.get('Subscriptions') ?? null,
    recurringSubscriptions:{count:recurringSubscriptions.size,amount:[...recurringSubscriptions.values()].reduce((sum,item)=>sum+item,0)},
    discretionary, savingsContributions:plannedSavings,
    recordedCoverage:{incomeEntries:observedIncome.length,expenseEntries:spend.length,statementEntries:activity.filter(item=>item.source==='statement').length},
    missingExpenseCategories:standardCategories.filter(category=>profile.expenses[category]===undefined).length,
    unpricedIncomeSources:incomeSources.filter(item=>item.frequency!=='irregular'&&item.amount===undefined).length,
    recent:activity.sort((first,second) => second.date.localeCompare(first.date)).slice(0,5)
  };
}
export type Summary = ReturnType<typeof summarize>;
export function cashAfterPurchase(remaining:number|null,amount:number,plannedSavings=0) {
  return remaining===null ? null : remaining-amount-plannedSavings;
}
export function purchaseImpact(summary:Summary,amount:number,category?:string,plannedSavings=0) {
  return {
    amount, month:summary.month, currency:summary.currency,
    recordedRemaining:summary.actualRemaining, estimatedRemaining:summary.estimatedRemaining,
    recordedAfter:cashAfterPurchase(summary.actualRemaining,amount,plannedSavings),
    estimatedAfter:cashAfterPurchase(summary.estimatedRemaining,amount,plannedSavings),
    savingsContributions:summary.savingsContributions,
    plannedSavings,
    budgets:summary.budgets.filter(item=>item.category===null||item.category===category).map(item=>({
      category:item.category,remaining:item.remaining,after:item.remaining-amount
    })),
  };
}
export type PurchaseImpact = ReturnType<typeof purchaseImpact>;
