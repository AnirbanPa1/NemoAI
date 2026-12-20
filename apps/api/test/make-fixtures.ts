import {mkdir,writeFile} from 'node:fs/promises';
import {balanceStatementLines,demoProfile,pdf,statementLines} from './fixtures.ts';
import {extractRows} from '../src/statements.ts';

const directory=new URL('../../../fixtures/',import.meta.url);
await mkdir(directory,{recursive:true});
const december=extractRows(statementLines.flat().join('\n')).map(({id:_id,ambiguous:_ambiguous,included:_included,...row})=>row);
const november=december.map(row=>({...row,date:row.date.replace('2026-12','2026-11'),amount:row.category==='Groceries'?225_000:row.amount}));
const october=december.map(row=>({...row,date:row.date.replace('2026-12','2026-10'),amount:row.category==='Healthcare'?75_000:row.amount}));
const workspace={
  profile:demoProfile,
  transactions:[...october,...november,...december],
  budgets:[
    {month:'2026-12',category:null,amount:2_700_000},
    {month:'2026-12',category:'Groceries',amount:450_000},
    {month:'2026-12',category:'Shopping',amount:150_000},
  ],
  goals:[{name:'Emergency fund',target:15_000_000,initial:6_200_000,deadline:'2027-09-01'}],
};
const files={
  'statement.pdf':pdf([statementLines.flat()]),
  'statement-multipage.pdf':pdf(statementLines),
  'statement-duplicate.pdf':pdf([statementLines.flat()]),
  'statement-overlap.pdf':pdf([statementLines[1]!]),
  'statement-ambiguous.pdf':pdf([['2026-12-12 Market purchase 25.50','2026-12-13 Metro rail -6.00']]),
  'statement-unsupported.pdf':pdf([['This synthetic document has no recognizable transactions.']]),
  'statement-invalid.pdf':Buffer.from('This synthetic fixture is not a PDF.'),
  'profile.json':JSON.stringify(demoProfile,null,2)+'\n',
  'profile-incomplete.json':JSON.stringify({name:'Asha Rao',currency:'INR',step:2},null,2)+'\n',
  'workspace.json':JSON.stringify(workspace,null,2)+'\n',
};
for(const [name,file] of Object.entries(files)) await writeFile(new URL(name,directory),file);
await writeFile(new URL('../../../test/09-debit-credit-balance.pdf',import.meta.url),pdf([balanceStatementLines],true));
