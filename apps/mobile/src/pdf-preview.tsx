import {useState} from 'react';
import {Platform} from 'react-native';
import {File} from 'expo-file-system';
import type {DocumentPickerAsset} from 'expo-document-picker';
import {Button,Issue} from './ui';

export function PdfPreview({file}:{file:DocumentPickerAsset}){
  const [error,setError]=useState('');
  const preview=async()=>{
    setError('');
    if(Platform.OS==='android'||Platform.OS==='ios'){
      try{
        const selected=new File(file.uri);
        const mimeType='application/pdf';
        if(!(await selected.canPreview({mimeType}))){
          setError(Platform.OS==='android'?'Install a local PDF viewer to preview this file, or continue to upload.':'This PDF can’t be previewed on this device.');
          return;
        }
        await selected.preview({title:file.name,mimeType});
      }catch{setError('The selected PDF could not be opened on this device.');}
    }else if(Platform.OS==='web'&&file.file){
      const url=URL.createObjectURL(file.file);
      const tab=window.open(url,'_blank');
      if(tab) tab.opener=null;
      else setError('Allow pop-ups to open the PDF preview.');
      setTimeout(()=>URL.revokeObjectURL(url),60_000);
    }
  };
  return <>
    <Button subtle onPress={()=>void preview()}>Preview selected PDF</Button>
    <Issue message={error}/>
  </>;
}
