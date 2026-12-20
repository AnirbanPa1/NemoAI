import {useEffect,useRef} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Alert,AppState,Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {router} from 'expo-router';
import {call} from './client';
import {showBudgetNotification,spendingTitle,type BudgetAlert} from './reminders';
import {registeredForPush} from './push-device';

export function useSpendingAlerts(owner:string|undefined,enabled:boolean){
  const alerts=useQuery({queryKey:['budget-alerts',owner],enabled:!!owner&&enabled,
    queryFn:()=>call<BudgetAlert[]>('/budget-alerts'),refetchInterval:45_000});
  const seen=useRef(new Set<string>());
  const running=useRef(false);
  useEffect(()=>{
    if(!enabled||!owner||!alerts.data?.length||Platform.OS==='web') return;
    const data=alerts.data;
    let cancelled=false;
    const display=async()=>{
      if(running.current||AppState.currentState!=='active'||cancelled) return;
      running.current=true;
      try{
        const key='nemo-seen-budget-alerts-'+owner;
        const persisted: string[]=JSON.parse(await SecureStore.getItemAsync(key)??'[]');
        if(cancelled) return;
        const fresh=data.filter(alert=>!seen.current.has(alert.id)&&!persisted.includes(alert.id));
        const latest=fresh[0];
        if(!latest) return;
        for(const event of fresh) seen.current.add(event.id);
        await SecureStore.setItemAsync(key,JSON.stringify([...persisted,...fresh.map(event=>event.id)].slice(-60)));
        if(cancelled) return;
        Alert.alert(spendingTitle(latest),'Review your budget in Plan.',[
          {text:'Dismiss',style:'cancel'},
          {text:'View budget',onPress:()=>router.navigate({pathname:'/plan',params:{month:latest.month,budget:latest.budgetId}})},
        ]);
        if(!(await registeredForPush(owner)))await showBudgetNotification(owner,latest);
      }finally{running.current=false;}
    };
    void display().catch(()=>{});
    const activation=AppState.addEventListener('change',state=>{if(state==='active')void display().catch(()=>{});});
    return ()=>{cancelled=true;activation.remove();};
  },[alerts.data,enabled,owner]);
}
