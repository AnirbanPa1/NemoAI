import {useInfiniteQuery} from '@tanstack/react-query';
import {router,useLocalSearchParams} from 'expo-router';
import {useEffect,useState} from 'react';
import {Alert,FlatList,Pressable,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {ArrowDownLeft,ArrowLeftRight,ArrowUpRight} from 'lucide-react-native';
import {categories,frequencies,income,transaction,type RecordOf} from '@nemo/contracts';
import {call,erase,errorText,formatMoney,localDate,parseAmount,post,put,useAccount,useRefresh} from '../../src/client';
import {Back,Button,Chip,Copy,Heading,Input,Issue,Loading,Screen,Title,color,styles} from '../../src/ui';
import {monthName} from '../../src/finance';
import {useTabBarClearance} from '../../src/tab-bar';

const types=['expense','income','transfer','refund'] as const;
type Type=typeof types[number];
export default function Activity(){
  const tabClearance=useTabBarClearance();
  const params=useLocalSearchParams<{action?:Type;month?:string;category?:string}>();
  const [tab,setTab]=useState<'transaction'|'income'>('transaction');
  const [edit,setEdit]=useState<{type:Type|'recurring';item?:RecordOf<'transaction'>|RecordOf<'income'>}>();
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const [period,setPeriod]=useState('');
  const [type,setType]=useState<Type>();
  const [filter,setFilter]=useState(false);
  const account=useAccount();
  const currency=account.data?.profile.currency??'INR';
  const refresh=useRefresh();
  useEffect(()=>{if(params.action){setEdit({type:params.action});router.setParams({action:undefined});}},[params.action]);
  useEffect(()=>{
    if(!params.month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)) return;
    setTab('transaction');setSearch('');setQuery('');setCategory(typeof params.category==='string'?params.category.slice(0,100):'');setType(undefined);setPeriod(params.month);setFilter(!!params.category);
    router.setParams({month:undefined,category:undefined});
  },[params.month,params.category]);
  useEffect(()=>{const timer=setTimeout(()=>setQuery(search.trim()),260);return ()=>clearTimeout(timer);},[search]);
  const pages=useInfiniteQuery({
    queryKey:['records',tab,query,category,period,type],initialPageParam:0,
    queryFn:({pageParam})=>{
      const args=new URLSearchParams({page:String(pageParam)});
      if(query) args.set('query',query);
      if(category) args.set('category',category);
      if(/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) args.set('period',period);
      if(type) args.set('type',type);
      return call<{items:(RecordOf<'transaction'>|RecordOf<'income'>)[];next:number|null}>('/records/'+tab+'?'+args);
    },
    getNextPageParam:page=>page.next??undefined,
  });
  if(edit) return <Editor key={edit.item?.id??edit.type} {...edit} currency={currency} close={()=>setEdit(undefined)} updated={async()=>{await refresh('records','summary');setEdit(undefined);}}/>;
  const items=pages.data?.pages.flatMap(page=>page.items)??[];
  return <SafeAreaView style={styles.screen} edges={['top','left','right']}>
    <FlatList data={items} keyExtractor={item=>item.id} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content,activityStyles.content,{paddingBottom:tabClearance+14}]}
      refreshing={pages.isRefetching} onRefresh={()=>void pages.refetch()} onEndReached={()=>{if(pages.hasNextPage&&!pages.isFetchingNextPage) void pages.fetchNextPage();}}
      ItemSeparatorComponent={()=> <View style={styles.divider}/>}
      ListHeaderComponent={<View style={activityStyles.header}>
        <Title>Activity</Title>
        <View style={[styles.row,{flexWrap:'wrap'}]}><Chip label="Transactions" selected={tab==='transaction'} onPress={()=>setTab('transaction')}/><Chip label="Income sources" selected={tab==='income'} onPress={()=>setTab('income')}/></View>
        {tab==='transaction'?<>
          <View style={[styles.row,{flexWrap:'wrap',gap:6}]}><Chip selected label="Add transaction" onPress={()=>setEdit({type:'expense'})}/><Chip label="Import PDF" onPress={()=>router.push('/statements')}/></View>
          <View style={[styles.row,{gap:6}]}><View style={{flex:1}}><Input hideLabel label="Search transactions" placeholder="Search transactions" value={search} onChangeText={setSearch}/></View>
            <Chip label={filter?'Hide filters':'Filters'} selected={filter} onPress={()=>setFilter(!filter)}/>
          </View>
          {!filter&&/^\d{4}-(0[1-9]|1[0-2])$/.test(period)&&<View style={{alignSelf:'flex-start'}}><Chip label={monthName(period)+' ×'} selected onPress={()=>setPeriod('')}/></View>}
          {filter&&<><Input label="Filter month (YYYY-MM)" value={period} onChangeText={setPeriod}/><View style={{...styles.row,flexWrap:'wrap'}}>{types.map(item=><Chip key={item} label={item} selected={type===item} onPress={()=>setType(type===item?undefined:item)}/>)}</View><View style={{...styles.row,flexWrap:'wrap'}}>{[...new Set([...categories,...Object.keys(account.data?.profile.expenses??{})])].map(item=><Chip key={item} label={item} selected={category===item} onPress={()=>setCategory(category===item?'':item)}/>)}</View></>}
        </>:<>
          <Copy small>Recurring amounts help Nemo estimate typical monthly income. Add payments you’ve received under Transactions.</Copy>
          <Button onPress={()=>setEdit({type:'recurring'})}>Add income source</Button>
          {!!account.data?.profile.income.length&&<Button subtle onPress={()=>router.push('/financial-profile')}>Edit sources from setup</Button>}
        </>}
        {pages.isError&&<><Issue message={errorText(pages.error)}/><Button subtle onPress={()=>void pages.refetch()}>Try again</Button></>}
        <Heading>{tab==='transaction'?'Recorded activity':'Additional income sources'}</Heading>
      </View>}
      ListEmptyComponent={pages.isPending?<Loading/>:!pages.isError?<Copy small>{tab==='transaction'?'No matching transactions.':'No additional recurring sources.'}</Copy>:undefined}
      ListFooterComponent={pages.hasNextPage?<Button subtle busy={pages.isFetchingNextPage} onPress={()=>void pages.fetchNextPage()}>Load more</Button>:undefined}
      renderItem={({item})=>{
        const outgoing='type' in item&&item.type==='expense';
        const Icon=outgoing?ArrowUpRight:'type' in item&&item.type==='transfer'?ArrowLeftRight:ArrowDownLeft;
        return <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${'description' in item?item.description:item.name}`} onPress={()=>setEdit({type:'type' in item?item.type:'recurring',item})} style={({pressed})=>[styles.spread,activityStyles.record,pressed&&{backgroundColor:color.mint}]}>
          <View style={[styles.row,{flex:1}]}><View style={activityStyles.icon}><Icon size={16} color={color.green}/></View><View style={{flex:1}}><Text style={activityStyles.recordTitle} numberOfLines={1}>{'description' in item?item.description:item.name}</Text><Copy small>{'date' in item?`${item.type} · ${item.category} · ${item.date}${item.source==='statement'?' · Statement':''}`:item.frequency}</Copy></View></View>
          <Text style={[styles.text,styles.amount]}>{outgoing?'−':''}{formatMoney(item.amount,currency)}</Text>
        </Pressable>;
      }}/>
  </SafeAreaView>;
}
const activityStyles=StyleSheet.create({
  content:{gap:0},
  header:{gap:8,paddingBottom:8},
  record:{paddingVertical:6,minHeight:52},
  recordTitle:{fontSize:15,color:color.ink,fontWeight:'600'},
  icon:{width:30,height:30,justifyContent:'center',alignItems:'center',borderRadius:10,backgroundColor:color.mint},
});
function Editor({type:initial,item,currency,close,updated}:{type:Type|'recurring';item?:RecordOf<'transaction'>|RecordOf<'income'>;currency:string;close:()=>void;updated:()=>Promise<void>}){
  const [type,setType]=useState(initial);
  const [name,setName]=useState(item?('name' in item?item.name:item.description):'');
  const [amount,setAmount]=useState(item?String(item.amount/100):'');
  const [category,setCategory]=useState(item&&'category' in item?item.category:initial==='income'?'Income':'Other');
  const [date,setDate]=useState(item&&'date' in item?item.date:localDate());
  const [frequency,setFrequency]=useState(item&&'frequency' in item?item.frequency:'monthly');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const path='/records/'+(type==='recurring'?'income':'transaction')+(item?'/'+item.id:'');
  const run=async(remove=false)=>{
    setBusy(true);setError('');
    try{
      if(remove) await call(path,erase);
      else{
        const fields=type==='recurring'?income.safeParse({name,amount:parseAmount(amount),frequency}):transaction.safeParse({description:name,amount:parseAmount(amount),type,date,category});
        if(!fields.success) throw new Error(fields.error.issues[0]?.message);
        await call(path,item?put(fields.data):post(fields.data));
      }
      await updated();
    }catch(problem){setError(errorText(problem));}finally{setBusy(false);}
  };
  return <Screen tab>
    <Back onPress={close}/><Title>{item?'Edit': 'Add'} {type==='recurring'?'income source':type}</Title>
    {type!=='recurring'&&<View style={{...styles.row,flexWrap:'wrap'}}>{types.map(value=><Chip key={value} label={value} selected={type===value} onPress={()=>{setType(value);if(!item) setCategory(value==='income'?'Income':'Other');}}/>)}</View>}
    <Input label={type==='recurring'?'Income source':'Description'} value={name} onChangeText={setName}/>
    <Input label={`Amount (${currency})`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
    {type!=='recurring'?<><Input label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate}/><Input label="Category" value={category} onChangeText={setCategory}/><View style={{...styles.row,flexWrap:'wrap'}}>{categories.map(value=><Chip key={value} label={value} selected={category===value} onPress={()=>setCategory(value)}/>)}</View></>:<><Heading>Payment frequency</Heading><View style={{...styles.row,flexWrap:'wrap'}}>{frequencies.map(value=><Chip key={value} label={value.replaceAll('-',' ')} selected={frequency===value} onPress={()=>setFrequency(value)}/>)}</View></>}
    <Issue message={error}/><Button busy={busy} onPress={()=>void run()}>Save</Button>
    {item&&<Button subtle onPress={()=>Alert.alert('Delete this record?','This removes it from your workspace.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void run(true)}])}>Delete record</Button>}
  </Screen>;
}
