import {create} from 'zustand';
import {localMonth} from './client';

export const useWorkspace=create<{period:string;setPeriod:(period:string)=>void}>(set=>({
  period:localMonth(),
  setPeriod:period=>set({period}),
}));
