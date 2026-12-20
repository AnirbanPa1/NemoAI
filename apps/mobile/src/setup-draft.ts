import {Directory,File,Paths} from 'expo-file-system';
import {Platform} from 'react-native';
import {reviewedRows,type Profile,type StatementRow} from '@nemo/contracts';

const key=(owner:string)=>'nemo-setup-'+owner;
const file=(owner:string)=>new File(Paths.document,key(owner)+'.json');
const pending=(owner:string)=>new File(Paths.document,key(owner)+'.pending');

export function readSetupDraft(owner:string):Profile|undefined{
  const contents=Platform.OS==='web'?localStorage.getItem(key(owner)):file(owner).exists?file(owner).textSync():pending(owner).exists?pending(owner).textSync():null;
  if(!contents) return;
  return JSON.parse(contents);
}

export function storeSetupDraft(owner:string,draft:Profile){
  const contents=JSON.stringify(draft);
  if(Platform.OS==='web') localStorage.setItem(key(owner),contents);
  else{
    const destination=file(owner);
    const temp=pending(owner);
    temp.writeSync(contents);
    if(destination.exists) destination.delete();
    temp.rename(destination.name);
  }
}

export function clearSetupDraft(owner:string){
  if(Platform.OS==='web') localStorage.removeItem(key(owner));
  else for(const ext of ['.json','.pending']){
    const entry=new File(Paths.document,key(owner)+ext);
    if(entry.exists)entry.delete();
  }
}

const reviewDirectory=(owner:string)=>new Directory(Paths.document,'nemo-reviews-'+owner);
const reviewKey=(owner:string,id:string)=>`nemo-review-${owner}-${id}`;
export function readStatementDraft(owner:string,id:string){
  const file=Platform.OS==='web'?undefined:new File(reviewDirectory(owner),id+'.json');
  const contents=file?.exists?file.textSync():Platform.OS==='web'?localStorage.getItem(reviewKey(owner,id)):null;
  if(!contents) return;
  return reviewedRows.parse(JSON.parse(contents));
}
export function storeStatementDraft(owner:string,id:string,rows:StatementRow[]){
  const serialized=JSON.stringify(rows);
  if(Platform.OS==='web') localStorage.setItem(reviewKey(owner,id),serialized);
  else{
    const directory=reviewDirectory(owner);
    if(!directory.exists)directory.create();
    new File(directory,id+'.json').writeSync(serialized);
  }
}
export function clearStatementDraft(owner:string,id:string){
  if(Platform.OS==='web')localStorage.removeItem(reviewKey(owner,id));
  else{
    const file=new File(reviewDirectory(owner),id+'.json');
    if(file.exists)file.delete();
  }
}
export function clearStatementDrafts(owner:string){
  if(Platform.OS==='web'){
    const keys=Object.keys(localStorage).filter(key=>key.startsWith(`nemo-review-${owner}-`));
    for(const key of keys)localStorage.removeItem(key);
  }else{
    const directory=reviewDirectory(owner);
    if(directory.exists)directory.delete();
  }
}
