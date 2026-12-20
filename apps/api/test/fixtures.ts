import { Buffer } from 'node:buffer';
import type { Profile } from '@nemo/contracts';

export const demoProfile:Profile={
  step:7,complete:true,name:'Asha Rao',age:29,employment:'Employed',occupation:'Designer',
  currency:'INR',income:[{name:'Salary',amount:5_400_000,frequency:'monthly'},{name:'Freelance',amount:1_200_000,frequency:'quarterly'}],
  expenses:{Housing:1_400_000,Groceries:480_000,Transportation:240_000,'Utilities and bills':310_000,Shopping:170_000,Entertainment:130_000,Subscriptions:79_800,Healthcare:110_000},
  savings:9_200_000,debt:6_500_000,commitments:[{name:'Education loan',amount:450_000,includedInExpenses:false}],
  intentions:['Build savings','Reduce debt'],challenges:['Difficulty saving money'],voiceFields:[],customCategories:[],
};
export const statementLines=[
  ['2026-12-01 Monthly salary +54000.00','2026-12-02 Housing rent -14000.00','2026-12-03 Metro rail -850.00',
   '2026-12-04 Green grocery -2400.00','2026-12-05 Spotify subscription -299.00','2026-12-06 Electricity bill -1250.00'],
  ['2026-12-07 Local cinema -800.00','2026-12-08 Corner pharmacy -1100.00','2026-12-09 Online retail -1700.00',
   '2026-12-10 Online retail refund +500.00','2026-12-11 Savings transfer -4000.00'],
];
export const balanceStatementLines=[
  'Date  Description  Debit  Credit  Balance',
  '02/12/2026  Salary  -  1,23,456.00  3,23,456.00',
  '03-12-2026  Supermarket  1,234.56  -  322,221.44',
  '4 December 2026  Both columns  10.00  20.00  322,231.44',
];
export function pdf(pages:string[][],columns=false){
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_,i)=>`${4+i*2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  for(const lines of pages){
    const escape=(value:string)=>value.replace(/[()\\]/g,'\\$&');
    const stream=columns?'BT /F1 11 Tf\n'+lines.flatMap((line,row)=>line.split(/ {2,}/)
      .map((cell,column)=>`1 0 0 1 ${[36,164,295,385,475][column]} ${760-row*20} Tm (${escape(cell)}) Tj`)).join('\n')+'\nET':
      'BT /F1 12 Tf 40 760 Td 20 TL\n'+lines.map(line=>`(${escape(line)}) Tj T*`).join('\n')+'\nET';
    const contents=objects.length+2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contents} 0 R >>`,`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  let output='%PDF-1.4\n';
  const offsets=[0];
  for(const [index,object] of objects.entries()){
    offsets.push(Buffer.byteLength(output));
    output+=`${index+1} 0 obj\n${object}\nendobj\n`;
  }
  const xref=Buffer.byteLength(output);
  output+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(output);
}
