import * as Notifications from 'expo-notifications';
import {Platform} from 'react-native';
import type {Preferences} from '@nemo/contracts';

const channelId='nemo-money';
if(Platform.OS!=='web') Notifications.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:false,shouldSetBadge:false})});
export async function clearReminders(){
  if(Platform.OS!=='web'){
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
    Notifications.clearLastNotificationResponse();
  }
}
export async function setReminders(prefs:Preferences,requestPermission:boolean,owner:string,goal?:string){
  if(Platform.OS==='web') return 'Device reminders are available on Android and iOS.';
  if(Platform.OS==='android') await Notifications.setNotificationChannelAsync(channelId,{name:'Money reminders',importance:Notifications.AndroidImportance.DEFAULT});
  await Notifications.cancelAllScheduledNotificationsAsync();
  if(!prefs.budget&&!prefs.savings&&!prefs.spending&&!prefs.summary) return;
  let permission=await Notifications.getPermissionsAsync();
  if(!permission.granted&&requestPermission) permission=await Notifications.requestPermissionsAsync();
  if(!permission.granted) return 'Notifications are off in device settings.';
  const reminders=[
    {enabled:prefs.budget,day:1,title:'Set up this month’s budget',body:'Take a minute to plan what you want to spend.',kind:'monthlyBudget'},
    {enabled:prefs.savings&&!!goal,day:15,title:'Check in on your savings',body:'Review progress toward your goal in Nemo.',kind:'goal'},
    {enabled:prefs.summary,day:2,title:'Your monthly money review',body:'See the previous month’s recorded activity.',kind:'summary'},
  ];
  for(const item of reminders.filter(item=>item.enabled)) await Notifications.scheduleNotificationAsync({
    content:{title:item.title,body:item.body,data:{kind:item.kind,owner,...(item.kind==='goal'?{goal}:{})}},
    trigger:{type:Notifications.SchedulableTriggerInputTypes.MONTHLY,day:item.day,hour:10,minute:0,channelId},
  });
}
export type BudgetAlert={id:string;budgetId:string;month:string;category:string|null;threshold:'approaching'|'reached'|'exceeded'};
export const spendingTitle=(alert:BudgetAlert)=>alert.threshold==='exceeded'?'You’ve passed a spending limit':alert.threshold==='reached'?'You’ve reached a spending limit':'You’re approaching a spending limit';
export async function showBudgetNotification(owner:string,alert:BudgetAlert){
  if(Platform.OS==='web'||!(await Notifications.getPermissionsAsync()).granted) return;
  await Notifications.scheduleNotificationAsync({
    content:{title:spendingTitle(alert),body:'Open Nemo to review your budget.',data:{kind:'budgetAlert',owner,month:alert.month,budget:alert.budgetId}},
    trigger:Platform.OS==='android'?{channelId}:null,
  });
}
