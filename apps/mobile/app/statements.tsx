import * as DocumentPicker from 'expo-document-picker';
import {useQuery} from '@tanstack/react-query';
import {router} from 'expo-router';
import {useEffect,useState} from 'react';
import {File} from 'expo-file-system';
import {Alert,Image,Platform,View} from 'react-native';
import {categories,transaction,type StatementRow} from '@nemo/contracts';
import {apiRoot,call,erase,errorText,formatMoney,post,upload,useAccount,useRefresh,useSession} from '../src/client';
import {Back,Button,Chip,Copy,Heading,Input,Issue,Loading,Nemo,Progress,Screen,Title,styles} from '../src/ui';
import {MoneyField} from '../src/setup';
import {PdfPreview} from '../src/pdf-preview';
import {clearStatementDraft,readStatementDraft,storeStatementDraft} from '../src/setup-draft';

type Statement={id:string;name:string;status:'queued'|'extracting'|'categorizing'|'ready'|'confirmed'|'failed';rows?:StatementRow[];pages?:number;scannedPages?:number[];unreadablePages?:number[];error?:string;imported?:number;duplicates?:number};
const processing=(item:Statement)=>['queued','extracting','categorizing'].includes(item.status);
const names={queued:'Queued',extracting:'Extracting transactions',categorizing:'Checking categories',ready:'Ready to review',confirmed:'Imported',failed:'Processing failed'};
export default function Statements(){
  const [picked,setPicked]=useState<DocumentPicker.DocumentPickerAsset>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [selected,setSelected]=useState<string>();
  const [progress,setProgress]=useState<number|null>();
  const refresh=useRefresh();
  const list=useQuery({queryKey:['statements'],queryFn:()=>call<Statement[]>('/statements'),refetchInterval:query=>query.state.data?.some(processing)?1500:false});
  useEffect(()=>()=>{if(picked&&Platform.OS!=='web')try{new File(picked.uri).delete();}catch{/* Picker cache was already cleared. */}},[picked]);
  const run=async(task:()=>Promise<void>)=>{
    setError('');setBusy(true);
    try{await task();}catch(problem){setError(errorText(problem));}finally{setBusy(false);}
  };
  const pick=()=>void run(async()=>{
    const result=await DocumentPicker.getDocumentAsync({type:'application/pdf',copyToCacheDirectory:true});
    if(result.canceled) return;
    const file=result.assets[0];
    if(!file||!file.name.toLowerCase().endsWith('.pdf')) throw new Error('Choose a PDF statement.');
    if((file.size??0)>10*1024*1024) throw new Error('Choose a PDF under 10 MB.');
    setPicked(file);
  });
  const uploadFile=()=>void run(async()=>{
    if(!picked) return;
    const form=new FormData();
    if(Platform.OS==='web'&&picked.file) form.append('file',picked.file,picked.name);
    else form.append('file',{uri:picked.uri,type:'application/pdf',name:picked.name} as unknown as Blob);
    setProgress(null);
    try{
      const item=await upload<Statement>('/statements',form,setProgress);
      setPicked(undefined);setSelected(item.id);await refresh('statements');
    }finally{setProgress(undefined);}
  });
  const item=list.data?.find(value=>value.id===selected);
  return <Screen>
    <Back onPress={()=>selected?setSelected(undefined):router.canGoBack()?router.back():router.replace('/')}/>
    <Title>Bank statements</Title>
    {item?<Review key={item.id} item={item} close={()=>setSelected(undefined)}/>:<>
      <Copy>Import recorded activity from a text PDF or a clear English scan. Review the actual pages and each extracted transaction before saving.</Copy>
      <Copy small>Choose a PDF up to 10 MB and 30 pages. Nemo reads signed amounts, CR/DR markers, and suitably labeled debit and credit columns.</Copy>
      <Button onPress={pick} busy={busy}>{picked?'Replace PDF':'Choose PDF'}</Button>
      {picked&&<View style={styles.surface}><Heading>{picked.name}</Heading><Copy small>{picked.size===undefined?'PDF selected':`${Math.ceil(picked.size/1024)} KB · Selected`}</Copy>
        <PdfPreview key={picked.uri} file={picked}/>
        {progress===null?<Copy small>Uploading…</Copy>:progress!==undefined?<><Progress value={progress} label="Statement upload"/><Copy small>{Math.round(progress*100)}% uploaded</Copy></>:null}
        <Button onPress={uploadFile} busy={busy}>Upload and process</Button><Button subtle disabled={busy} onPress={()=>setPicked(undefined)}>Remove selection</Button>
      </View>}
      <Issue message={error}/>
      <Heading>Import history</Heading>
      {list.isPending?<Loading/>:list.isError?<><Issue message={errorText(list.error)}/><Button subtle onPress={()=>void list.refetch()}>Try again</Button></>:!list.data?.length?<Copy small>No uploads yet.</Copy>:list.data.map(value=><View style={styles.surface} key={value.id}><Heading>{value.name}</Heading><Copy small>{names[value.status]}</Copy><Button subtle onPress={()=>setSelected(value.id)}>Open statement</Button></View>)}
    </>}
  </Screen>;
}
function Review({item,close}:{item:Statement;close:()=>void}){
  const {session}=useSession();
  const account=useAccount();
  const [rows,setRows]=useState<StatementRow[]>();
  const [edit,setEdit]=useState<StatementRow>();
  const [page,setPage]=useState(1);
  const [visible,setVisible]=useState(20);
  const [pageError,setPageError]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const refresh=useRefresh();
  const owner=session?.user.id;
  const hints=useQuery({queryKey:['statements',item.id,'review-hints'],enabled:item.status==='ready',queryFn:()=>call<{potentialDuplicates:string[]}>('/statements/'+item.id+'/review-hints')});
  useEffect(()=>{
    if(!owner||item.status!=='ready') return;
    try{
      const draft=readStatementDraft(owner,item.id);
      const ids=new Set(item.rows?.map(row=>row.id));
      if(draft?.length===ids.size&&draft.every(row=>ids.has(row.id)))setRows(draft);
    }catch{setError('Saved corrections on this device could not be opened.');}
  },[owner,item.id,item.status,item.rows]);
  const data=rows??item.rows??[];
  const dates=data.map(row=>row.date).sort();
  const excluded=data.filter(row=>!row.included).length;
  const unclear=data.filter(row=>row.ambiguous).length;
  const money=(amount:number)=>formatMoney(amount,account.data?.profile.currency??'INR');
  const updateRow=(value:StatementRow)=>{
    const next=data.map(row=>row.id===value.id?value:row);
    setRows(next);setEdit(undefined);
    if(owner)try{storeStatementDraft(owner,item.id,next);}catch{setError('Corrections couldn’t be saved on this device. Keep this review open until you import.');}
  };
  const totals=data.reduce((sum,row)=>{
    if(row.included&&row.type==='income') sum.income+=row.amount;
    if(row.included&&row.type==='expense') sum.expense+=row.amount;
    if(row.included&&row.type==='refund') sum.expense-=row.amount;
    return sum;
  },{income:0,expense:0});
  const run=async(remove=false)=>{
    setBusy(true);setError('');
    try{
      if(remove){await call('/statements/'+item.id,erase);close();}
      else await call('/statements/'+item.id+'/confirm',post(data));
      if(owner)try{clearStatementDraft(owner,item.id);}catch{/* The completed server record takes precedence. */}
      await refresh('statements','summary','records');
    }catch(problem){setError(errorText(problem));}finally{setBusy(false);}
  };
  return <>
    <Heading>{item.name}</Heading><Copy>{names[item.status]}</Copy>
    {processing(item)&&<><Nemo size={93} state="thinking"/><Copy small>You can leave this screen while Nemo processes the PDF.</Copy></>}
    {!!item.pages&&<View style={styles.surface}>
      <Heading>PDF preview</Heading>
      <Image accessibilityLabel={`Actual PDF page ${page}`} source={{uri:`${apiRoot}/v1/statements/${item.id}/preview?page=${page}`,headers:{Authorization:'Bearer '+session?.access_token}}} onError={()=>setPageError('This page could not be displayed.')} onLoad={()=>setPageError('')} resizeMode="contain" style={{width:'100%',height:380}}/>
      <Issue message={pageError}/>
      <View style={styles.spread}><Button subtle disabled={page===1} onPress={()=>setPage(page-1)}>Previous</Button><Copy small>{page} / {item.pages}</Copy><Button subtle disabled={page===item.pages} onPress={()=>setPage(page+1)}>Next</Button></View>
    </View>}
    {item.status==='ready'&&<>
      {!!item.scannedPages?.length&&<Copy small>Nemo read scanned pages {item.scannedPages.join(', ')} using OCR. Check amounts, dates, and directions before including those rows.</Copy>}
      {!!item.unreadablePages?.length&&<Copy small>No rows could be read on pages {item.unreadablePages.join(', ')}. Add any missing transactions manually.</Copy>}
      <View style={styles.surface}><Heading>Review extracted amounts</Heading>
        {!!dates.length&&<Copy small>Extracted dates {dates[0]} to {dates.at(-1)}</Copy>}
        <Copy small>{data.length} extracted · {unclear} unclear · {excluded} excluded</Copy>
        {!!hints.data?.potentialDuplicates.length&&<Copy small>{hints.data.potentialDuplicates.length} original rows may already be in Activity.</Copy>}
        <Copy>Income {money(totals.income)} · Net expenses {money(totals.expense)}</Copy><Copy small>These totals reflect selected rows. Nemo checks for matching activity at import.</Copy></View>
      {edit&&<ReviewRow key={edit.id} item={edit} cancel={()=>setEdit(undefined)} save={updateRow}/>}
      {data.slice(0,visible).map(value=><View style={styles.surface} key={value.id}>
        <View style={styles.spread}><View style={{flex:1}}><Copy>{value.description}</Copy><Copy small>{value.date} · {value.category} · {value.type}</Copy></View><Copy>{money(value.amount)}</Copy></View>
        {value.ambiguous&&<Copy small>Direction was unclear. Check the PDF before including this row.</Copy>}
        {hints.data?.potentialDuplicates.includes(value.id)&&<Copy small>Possible match in Activity before corrections.</Copy>}
        <View style={styles.row}><Chip label={value.included?'Included':'Excluded'} selected={value.included} onPress={()=>updateRow({...value,included:!value.included})}/><Chip label="Edit" onPress={()=>setEdit(value)}/></View>
      </View>)}
      {visible<data.length&&<Button subtle onPress={()=>setVisible(visible+20)}>{`Show more rows (${visible} of ${data.length} shown)`}</Button>}
      <Button busy={busy} disabled={!!edit||!data.some(row=>row.included)||data.some(row=>row.included&&row.ambiguous)} onPress={()=>void run()}>Confirm selected transactions</Button>
    </>}
    {item.status==='confirmed'&&<Copy>{item.imported??0} transactions added.{item.duplicates?` ${item.duplicates} already in Activity.`:''}</Copy>}
    <Issue message={error||item.error}/>
    {item.status==='failed'&&<Button subtle busy={busy} onPress={()=>void (async()=>{
      setBusy(true);setError('');
      try{await call('/statements/'+item.id+'/retry',post({}));await refresh('statements');}
      catch(problem){setError(errorText(problem));}finally{setBusy(false);}
    })()}>Retry processing</Button>}
    <Button subtle disabled={busy} onPress={()=>Alert.alert('Delete statement?','This removes the PDF and its review. Confirmed transactions will remain in Activity.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void run(true)}])}>Delete statement</Button>
  </>;
}
function ReviewRow({item,save,cancel}:{item:StatementRow;save:(row:StatementRow)=>void;cancel:()=>void}){
  const [value,setValue]=useState(item);
  const [error,setError]=useState('');
  return <View style={styles.surface}>
    <Heading>Correct transaction</Heading>
    <Input label="Description" value={value.description} onChangeText={description=>setValue({...value,description})}/>
    <Input label="Date (YYYY-MM-DD)" value={value.date} onChangeText={date=>setValue({...value,date})}/>
    <MoneyField label="Amount" value={value.amount} apply={amount=>setValue({...value,amount:amount??0})}/>
    <Input label="Category" value={value.category} onChangeText={category=>setValue({...value,category})}/>
    <View style={{...styles.row,flexWrap:'wrap'}}>{categories.map(category=><Chip key={category} label={category} selected={category===value.category} onPress={()=>setValue({...value,category})}/>)}</View>
    <View style={{...styles.row,flexWrap:'wrap'}}>{(['income','expense','refund','transfer'] as const).map(type=><Chip key={type} label={type} selected={type===value.type} onPress={()=>setValue({...value,type,ambiguous:false})}/>)}</View>
    <Issue message={error}/>
    <Button onPress={()=>{
      const {id,ambiguous,included,...data}=value;
      const parsed=transaction.safeParse(data);
      if(parsed.success)save({id,ambiguous,included,...parsed.data});else setError(parsed.error.issues[0]?.message??'Check the transaction details.');
    }}>Save correction</Button><Button subtle onPress={cancel}>Cancel correction</Button>
  </View>;
}
