package com.petherson.avc;

import android.app.ActivityManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.content.pm.verify.domain.DomainVerificationManager;
import android.content.pm.verify.domain.DomainVerificationUserState;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.content.ContentValues;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import java.nio.charset.StandardCharsets;
import java.io.*;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name="AvcNative")
public class AvcNative extends Plugin {
    private static final String ALIAS="avc.session.v1";
    private static final long MAX_BYTES=256L*1024*1024;
    private File temp;
    private String transfer;
    private long received, expected;
    private SharedPreferences prefs(){return getContext().getSharedPreferences("avc_vault",Context.MODE_PRIVATE);}
    private SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias(ALIAS)){
            KeyGenerator kg=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
            kg.generateKey();
        }
        return (SecretKey)ks.getKey(ALIAS,null);
    }
    private void put(String name,String value)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        String encoded=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
        if(!prefs().edit().putString(name,encoded).commit())throw new IOException("vault");
    }
    private String read(String name)throws Exception{
        String value=prefs().getString(name,null);if(value==null)return null;
        String[] parts=value.split(":",2);
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
        c.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        return new String(c.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }
    @PluginMethod public void screenCapture(PluginCall call){
        if(!(getActivity() instanceof MainActivity)){call.reject("Proteção de tela indisponível");return;}
        final MainActivity activity=(MainActivity)getActivity();
        activity.runOnUiThread(()->{
            try{
                Boolean allowed=call.getBoolean("allowed");
                Boolean sensitive=call.getBoolean("sensitive");
                if(call.getData().has("allowed")&&allowed==null||call.getData().has("sensitive")&&sensitive==null||allowed!=null&&sensitive==null)throw new IllegalArgumentException("Invalid policy");
                if(sensitive!=null)activity.updateCapturePolicy(allowed,sensitive);
                JSObject result=new JSObject();
                result.put("allowed",activity.captureAllowed());
                result.put("protected",activity.captureProtected());
                call.resolve(result);
            }catch(Exception e){call.reject("Não foi possível alterar a proteção de tela");}
        });
    }
    @PluginMethod public void saveSession(PluginCall call){
        String t=call.getString("token");if(t==null||!t.matches("[A-Za-z0-9_-]{32,128}")){call.reject("Sessão inválida");return;}
        try{put("session",t);call.resolve();}catch(Exception e){call.reject("Cofre indisponível");}
    }
    @PluginMethod public void readSession(PluginCall call){
        try{JSObject out=new JSObject();String t=read("session");if(t!=null)out.put("token",t);call.resolve(out);}
        catch(Exception e){prefs().edit().remove("session").commit();call.reject("Cofre indisponível");}
    }
    @PluginMethod public void clearSession(PluginCall call){
        if(prefs().edit().remove("session").remove("oauth").commit())call.resolve();else call.reject("Falha ao apagar sessão");
    }
    @PluginMethod public void clearStoredSession(PluginCall call){if(prefs().edit().remove("session").commit())call.resolve();else call.reject("Falha ao apagar sessão");}
    private boolean linksVerified(){
        if(Build.VERSION.SDK_INT<31)return true; // no public domain verification state API before Android 12
        try{DomainVerificationManager m=getContext().getSystemService(DomainVerificationManager.class);DomainVerificationUserState s=m.getDomainVerificationUserState(getContext().getPackageName());return s!=null&&s.isLinkHandlingAllowed()&&Integer.valueOf(DomainVerificationUserState.DOMAIN_STATE_VERIFIED).equals(s.getHostToStateMap().get("ai-video-creator-pearl.vercel.app"));}catch(Exception e){return false;}
    }
    @PluginMethod public void appLinks(PluginCall call){JSObject out=new JSObject();out.put("verified",linksVerified());out.put("stateObservable",Build.VERSION.SDK_INT>=31);call.resolve(out);}
    @PluginMethod public void openOAuth(PluginCall call){
        if(!linksVerified()){call.reject("Domínio Google ainda não associado a este certificado Android. Use senha até a associação ser publicada e verificada.");return;}
        try{
            String state=call.getString("state"),browser=call.getString("browser"),url=call.getString("url");
            Uri u=Uri.parse(url);
            if(!"https".equals(u.getScheme())||!"accounts.google.com".equals(u.getHost())||u.getPort()!=-1||u.getUserInfo()!=null
                ||!"/o/oauth2/v2/auth".equals(u.getPath())||state==null||!state.matches("[A-Za-z0-9_-]{43,128}")||!state.equals(u.getQueryParameter("state"))
                ||browser==null||!browser.matches("[a-f0-9]{64}")||!"S256".equals(u.getQueryParameter("code_challenge_method"))
                ||!"https://ai-video-creator-pearl.vercel.app/oauth-google.html".equals(u.getQueryParameter("redirect_uri")))throw new IllegalArgumentException();
            put("oauth",state+"\n"+browser+"\n"+(System.currentTimeMillis()+300000));
            Intent i=new Intent(Intent.ACTION_VIEW,u);i.addCategory(Intent.CATEGORY_BROWSABLE);getActivity().startActivity(i);call.resolve();
        }catch(Exception e){prefs().edit().remove("oauth").commit();call.reject("Não foi possível abrir o navegador externo");}
    }
    @PluginMethod public void takeOAuth(PluginCall call){
        try{
            String saved=read("oauth"),state=call.getString("state");JSObject out=new JSObject();
            if(saved!=null){String[] p=saved.split("\n");
                if(p.length==3&&System.currentTimeMillis()<=Long.parseLong(p[2])&&p[0].equals(state)){
                    if(!prefs().edit().remove("oauth").commit())throw new IOException();out.put("browser",p[1]);
                }}
            call.resolve(out);
        }catch(Exception e){call.reject("Retorno inválido");}
    }
    @PluginMethod public void capabilities(PluginCall call){
        JSObject out=new JSObject();ActivityManager am=(ActivityManager)getContext().getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo m=new ActivityManager.MemoryInfo();am.getMemoryInfo(m);
        out.put("availableMiB",m.availMem/1048576);out.put("totalMiB",m.totalMem/1048576);out.put("lowMemory",m.lowMemory);
        out.put("sdk",Build.VERSION.SDK_INT);out.put("gallery",Build.VERSION.SDK_INT>=29);
        if(Build.VERSION.SDK_INT>=29){PowerManager pm=(PowerManager)getContext().getSystemService(Context.POWER_SERVICE);out.put("thermal",pm.getCurrentThermalStatus());}
        boolean avc=false,aac=false;
        for(MediaCodecInfo ci:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
            if(!ci.isEncoder()||Build.VERSION.SDK_INT<29||!ci.isHardwareAccelerated())continue;
            for(String type:ci.getSupportedTypes()){if("video/avc".equalsIgnoreCase(type))avc=true;if("audio/mp4a-latm".equalsIgnoreCase(type))aac=true;}
        }
        out.put("hardwareAvcListed",avc);out.put("hardwareAacListed",aac);call.resolve(out);
    }
    private void cleanup(){if(temp!=null)temp.delete();temp=null;transfer=null;expected=received=0;}
    @Override public void load(){
        File[] stale=getContext().getCacheDir().listFiles((dir,name)->name.startsWith("avc-export-"));
        if(stale!=null)for(File f:stale)f.delete();
    }
    @PluginMethod public void beginVideo(PluginCall call){
        Long length=call.getLong("size");if(Build.VERSION.SDK_INT<29||length==null||length<=0||length>MAX_BYTES||transfer!=null){call.reject("Exportação nativa indisponível ou limite excedido");return;}
        try{temp=File.createTempFile("avc-export-",".mp4",getContext().getCacheDir());transfer=UUID.randomUUID().toString();expected=length;received=0;JSObject out=new JSObject();out.put("id",transfer);call.resolve(out);}
        catch(Exception e){cleanup();call.reject("Sem espaço para exportar");}
    }
    @PluginMethod public void appendVideo(PluginCall call){
        try{
            String id=call.getString("id"),data=call.getString("data");
            if(transfer==null||!transfer.equals(id)||data==null||data.length()>360000)throw new IllegalArgumentException();
            byte[] bytes=Base64.decode(data,Base64.DEFAULT);if(bytes.length==0||received+bytes.length>expected)throw new IOException();
            try(FileOutputStream os=new FileOutputStream(temp,true)){os.write(bytes);}received+=bytes.length;call.resolve();
        }catch(Exception e){cleanup();call.reject("Falha ao gravar vídeo");}
    }
    @PluginMethod public void cancelVideo(PluginCall call){if(transfer!=null&&transfer.equals(call.getString("id")))cleanup();call.resolve();}
    @PluginMethod public void finishVideo(PluginCall call){
        Uri uri=null;
        try{
            String name=call.getString("name");
            if(transfer==null||!transfer.equals(call.getString("id"))||received!=expected||name==null||!name.matches("[A-Za-z0-9_-]{1,90}\\.mp4"))throw new IllegalArgumentException();
            ContentValues values=new ContentValues();values.put(MediaStore.Video.Media.DISPLAY_NAME,name);values.put(MediaStore.Video.Media.MIME_TYPE,"video/mp4");
            values.put(MediaStore.Video.Media.RELATIVE_PATH,"Movies/AI Video Creator");values.put(MediaStore.Video.Media.IS_PENDING,1);
            uri=getContext().getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI,values);if(uri==null)throw new IOException();
            try(InputStream in=new FileInputStream(temp);OutputStream out=getContext().getContentResolver().openOutputStream(uri)){if(out==null)throw new IOException();byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)out.write(b,0,n);}
            ContentValues ready=new ContentValues();ready.put(MediaStore.Video.Media.IS_PENDING,0);getContext().getContentResolver().update(uri,ready,null,null);
            cleanup();JSObject result=new JSObject();result.put("uri",uri.toString());call.resolve(result);
        }catch(Exception e){if(uri!=null)getContext().getContentResolver().delete(uri,null,null);cleanup();call.reject("Não foi possível salvar na galeria");}
    }
}
