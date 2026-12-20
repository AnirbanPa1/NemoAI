import {useState} from 'react';
import {Modal,Platform,View} from 'react-native';
import {getContentUriAsync} from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import {SafeAreaView} from 'react-native-safe-area-context';
import {WebView} from 'react-native-webview';
import type {DocumentPickerAsset} from 'expo-document-picker';
import {Button,Heading,Issue,styles} from './ui';

export function PdfPreview({file}:{file:DocumentPickerAsset}){
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const preview=async()=>{
    setError('');
    if(Platform.OS==='android'){
      try{
        const uri=await getContentUriAsync(file.uri);
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW',{data:uri,type:'application/pdf',flags:1});
      }catch{setError('Install a local PDF viewer to preview this file, or continue to upload.');}
    }else if(Platform.OS==='web'&&file.file){
      const url=URL.createObjectURL(file.file);
      const tab=window.open(url,'_blank');
      if(tab) tab.opener=null;
      else setError('Allow pop-ups to open the PDF preview.');
      setTimeout(()=>URL.revokeObjectURL(url),60_000);
    }else setOpen(true);
  };
  return <>
    <Button subtle onPress={()=>void preview()}>Preview selected PDF</Button>
    <Issue message={error}/>
    {Platform.OS==='ios'&&<Modal visible={open} animationType="slide" onRequestClose={()=>setOpen(false)}>
      <SafeAreaView style={styles.screen}>
        <View style={[styles.spread,{padding:12}]}><View style={{flex:1}}><Heading>{file.name}</Heading></View><Button subtle onPress={()=>setOpen(false)}>Done</Button></View>
        <WebView source={{uri:file.uri}} allowingReadAccessToURL={file.uri} originWhitelist={['file://*']} javaScriptEnabled={false}
          onError={()=>setError('The local PDF could not be displayed.')} style={{flex:1}}/>
        <Issue message={error}/>
      </SafeAreaView>
    </Modal>}
  </>;
}
