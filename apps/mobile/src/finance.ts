import {useQuery} from '@tanstack/react-query';
import {call,localMonth} from './client';
import type {Summary} from '../../api/src/finance';
import type {Kind,RecordOf} from '@nemo/contracts';

export type Page<K extends Kind>={items:RecordOf<K>[];next:number|null};
export function useSummary(period=localMonth()){
  return useQuery({queryKey:['summary',period],queryFn:()=>call<Summary>('/summary?month='+period)});
}
export function shiftMonth(period:string,offset:number){
  const [year,month]=period.split('-').map(Number);
  if(!year||!month) return localMonth();
  const date=new Date(year,month-1+offset,5);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0')].join('-');
}
export function monthName(period:string){
  return new Intl.DateTimeFormat('en',{month:'long',year:'numeric'}).format(new Date(period+'-15T12:00:00'));
}
