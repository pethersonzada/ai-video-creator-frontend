package com.petherson.avc;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.*;
import android.os.*;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.JSONObject;

@CapacitorPlugin(name="AvcUpdate")
public class AvcUpdate extends Plugin {
    static final String ORIGIN="https://137-131-243-114.sslip.io";
    static final String PACKAGE="com.petherson.avc";
    static final long MAX=128L*1024*1024;
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private volatile boolean running=false;
    private volatile JSONObject candidate;
    private SharedPreferences prefs(){return getContext().getSharedPreferences("avc_updates_v1",0);}
    private File dir(){File f=new File(getContext().getCacheDir(),"verified-updates");f.mkdirs();return f;}
    private long version(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
    private int sigFlags(){return Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;}
    private PackageInfo installed()throws Exception{return getContext().getPackageManager().getPackageInfo(PACKAGE,sigFlags());}
    private byte[] cert(PackageInfo p)throws Exception{
        android.content.pm.Signature[] signs=Build.VERSION.SDK_INT>=28?p.signingInfo.getApkContentsSigners():p.signatures;
        if(signs==null||signs.length!=1)throw new SecurityException("Certificado único obrigatório");
        return signs[0].toByteArray();
    }
    static String hex(byte[] a){StringBuilder b=new StringBuilder();for(byte x:a)b.append(String.format(java.util.Locale.ROOT,"%02x",x&255));return b.toString();}
    static String digest(byte[] a)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(a));}
    static String fileDigest(File f)throws Exception{
        MessageDigest md=MessageDigest.getInstance("SHA-256");try(InputStream in=new FileInputStream(f)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)md.update(buf,0,n);}return hex(md.digest());
    }
    static JSONObject validateEnvelope(String raw,byte[] certificate,long current,int sdk,String channel)throws Exception{
        JSONObject envelope=new JSONObject(raw);
        byte[] payload=Base64.decode(envelope.getString("payload"),Base64.NO_WRAP),signature=Base64.decode(envelope.getString("signature"),Base64.NO_WRAP);
        if(payload.length>24000||signature.length>1024)throw new SecurityException("Manifesto excessivo");
        X509Certificate x=(X509Certificate)CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(certificate));
        java.security.Signature verifier=java.security.Signature.getInstance("SHA256withRSA");verifier.initVerify(x.getPublicKey());verifier.update(payload);
        if(!verifier.verify(signature))throw new SecurityException("Assinatura do manifesto inválida");
        JSONObject m=new JSONObject(new String(payload,StandardCharsets.UTF_8));
        long code=m.getLong("versionCode"),size=m.getLong("size");
        if(!PACKAGE.equals(m.getString("packageName"))||!channel.equals(m.getString("channel"))||!digest(certificate).equals(m.getString("certificateSha256"))||code<1||code>=2100000000||size<1||size>MAX)throw new SecurityException("Identidade ou limites inválidos");
        String hash=m.getString("sha256");
        if(!hash.matches("[a-f0-9]{64}")||!m.getString("url").equals(ORIGIN+"/android-updates/apk/"+hash+".apk"))throw new SecurityException("Origem de APK inválida");
        if(!m.getString("versionName").matches("[A-Za-z0-9.\\-]{1,64}")||m.getString("changelog").length()>4000||!m.getString("publishedAt").matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z")||!"cinema-production-v1".equals(m.getString("minBackend"))||m.getInt("minAndroid")<23||m.getInt("minAndroid")>sdk)throw new SecurityException("Versão incompatível");
        m.getBoolean("critical");
        if(code<current)throw new SecurityException("Downgrade bloqueado");
        return m;
    }
    private HttpURLConnection connect(String url)throws Exception{
        if(!url.startsWith(ORIGIN+"/"))throw new SecurityException("Origem inválida");
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(12000);c.setReadTimeout(15000);
        c.setRequestProperty("Accept-Encoding","identity");c.setRequestProperty("Cache-Control","no-cache");return c;
    }
    private String text(String url,int limit)throws Exception{
        HttpURLConnection c=connect(url);
        try{if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1){if(out.size()+n>limit)throw new IOException("Resposta excessiva");out.write(b,0,n);}return out.toString("UTF-8");}
        }finally{c.disconnect();}
    }
    private String channel(){return prefs().getString("channel","experimental");}
    @PluginMethod public void settings(PluginCall call){
        try{PackageInfo p=installed();JSObject o=new JSObject();o.put("versionName",p.versionName);o.put("versionCode",version(p));o.put("channel",channel());o.put("auto",prefs().getBoolean("auto",false));o.put("wifi",prefs().getBoolean("wifi",true));o.put("history",prefs().getString("history",""));o.put("pendingInstall",pendingInstall());call.resolve(o);}catch(Exception e){call.reject("Versão indisponível");}
    }
    private boolean pendingInstall(){
        int id=prefs().getInt("pendingSession",-1);
        if(id<0)return false;
        if(getContext().getPackageManager().getPackageInstaller().getSessionInfo(id)==null){prefs().edit().remove("pendingSession").apply();return false;}
        return true;
    }
    @PluginMethod public void cancelInstall(PluginCall call){
        if(running){call.reject("Instalação sendo preparada");return;}
        int id=prefs().getInt("pendingSession",-1);
        try{if(pendingInstall())getContext().getPackageManager().getPackageInstaller().abandonSession(id);prefs().edit().remove("pendingSession").remove("pendingCode").remove("pendingVersion").apply();call.resolve();}
        catch(Exception e){call.reject("Confirme ou cancele a instalação no Android antes de continuar.");}
    }
    @PluginMethod public void configure(PluginCall call){
        if(running){call.reject("Atualização em andamento");return;}
        String ch=call.getString("channel");if(!"stable".equals(ch)&&!"experimental".equals(ch)){call.reject("Canal inválido");return;}
        candidate=null;prefs().edit().putString("channel",ch).putBoolean("auto",Boolean.TRUE.equals(call.getBoolean("auto"))).putBoolean("wifi",Boolean.TRUE.equals(call.getBoolean("wifi"))).apply();call.resolve();
    }
    private void perform(PluginCall call,Task work){
        synchronized(this){if(running){call.reject("Atualização em andamento");return;}running=true;}
        executor.execute(()->{try{JSObject result=work.run();running=false;call.resolve(result);}catch(Exception e){running=false;call.reject(e instanceof SecurityException?e.getMessage():"Atualização indisponível: "+e.getClass().getSimpleName());}});
    }
    interface Task{JSObject run()throws Exception;}
    @PluginMethod public void check(PluginCall call){perform(call,()->{
        candidate=null;PackageInfo p=installed();String ch=channel();
        JSONObject m=validateEnvelope(text(ORIGIN+"/android-updates/"+ch+"/manifest.json",50000),cert(p),version(p),Build.VERSION.SDK_INT,ch);
        long code=m.getLong("versionCode"),highest=prefs().getLong("highest_"+ch,0);
        if(code<highest)throw new SecurityException("Manifesto antigo rejeitado");
        prefs().edit().putLong("highest_"+ch,code).apply();
        JSObject result=new JSObject();result.put("installed",version(p));result.put("available",code>version(p));result.put("manifest",m);
        if(code>version(p))candidate=m;
        for(File file:dir().listFiles()==null?new File[0]:dir().listFiles())if(!file.getName().equals(m.getString("sha256")+".part.apk"))file.delete();
        return result;
    });}
    private JSONObject selected()throws Exception{
        JSONObject m=candidate;if(m==null||!channel().equals(m.getString("channel"))||m.getLong("versionCode")<=version(installed()))throw new SecurityException("Nenhuma atualização válida");return m;
    }
    private File part(JSONObject m)throws Exception{return new File(dir(),m.getString("sha256")+".part.apk");}
    private boolean networkAllowed(){
        if(!prefs().getBoolean("wifi",true))return true;
        ConnectivityManager cm=(ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        Network n=cm.getActiveNetwork();NetworkCapabilities cap=n==null?null:cm.getNetworkCapabilities(n);
        return cap!=null&&cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);
    }
    private void progress(long received,long total){JSObject p=new JSObject();p.put("bytes",received);p.put("total",total);notifyListeners("progress",p);}
    void verifyApk(File f,JSONObject m)throws Exception{
        if(f.length()!=m.getLong("size")||!fileDigest(f).equals(m.getString("sha256"))){f.delete();throw new SecurityException("SHA-256 do APK inválido");}
        PackageInfo p=getContext().getPackageManager().getPackageArchiveInfo(f.getAbsolutePath(),sigFlags());
        if(p==null||!PACKAGE.equals(p.packageName)||version(p)!=m.getLong("versionCode")||!m.getString("versionName").equals(p.versionName)||!MessageDigest.isEqual(cert(installed()),cert(p))){f.delete();throw new SecurityException("Pacote ou assinatura incompatível");}
    }
    // Shared production transfer, also exercised by instrumentation with controlled HTTP fixtures.
    interface TransferProgress {void update(long received,long total);}
    static void transfer(HttpURLConnection c,File f,long offset,long total,java.util.function.BooleanSupplier allowed,TransferProgress progress)throws Exception{
        if(total<1||total>MAX||offset<0||offset>=total||f.length()!=offset)throw new IOException("Limites de download inválidos");
        if(offset>0)c.setRequestProperty("Range","bytes="+offset+"-");
        int status=c.getResponseCode();
        if(status==200)offset=0;
        else if(status!=206||offset==0||! ("bytes "+offset+"-"+(total-1)+"/"+total).equals(c.getHeaderField("Content-Range")))throw new IOException("Range inválido");
        long deadline=SystemClock.elapsedRealtime()+15*60*1000L;
        try(InputStream in=c.getInputStream();RandomAccessFile out=new RandomAccessFile(f,"rw")){
            out.setLength(offset);out.seek(offset);byte[] buf=new byte[65536];long pos=offset,last=0;int n;
            progress.update(pos,total);
            while((n=in.read(buf))!=-1){
                if(!allowed.getAsBoolean()||SystemClock.elapsedRealtime()>deadline)throw new IOException("Download pausado");
                if(pos+n>total){out.setLength(0);throw new SecurityException("APK excede manifesto");}
                out.write(buf,0,n);pos+=n;
                if(SystemClock.elapsedRealtime()-last>400){progress.update(pos,total);last=SystemClock.elapsedRealtime();}
            }
            out.getFD().sync();if(pos!=total)throw new IOException("Download incompleto");
        }
    }
    @PluginMethod public void download(PluginCall call){perform(call,()->{
        JSONObject m=selected();if(!networkAllowed())throw new IOException("Wi-Fi necessário");
        File f=part(m);long total=m.getLong("size"),offset=f.length();
        if(offset>total){f.delete();offset=0;}
        if(offset<total){
            if(dir().getUsableSpace()<total-offset+8*1024*1024)throw new IOException("Espaço insuficiente");
            HttpURLConnection c=connect(m.getString("url"));
            try{
                transfer(c,f,offset,total,this::networkAllowed,this::progress);
            }finally{c.disconnect();}
        }
        verifyApk(f,m);progress(total,total);JSObject o=new JSObject();o.put("ready",true);return o;
    });}
    @PluginMethod public void install(PluginCall call){
        if(pendingInstall()||!Boolean.TRUE.equals(call.getBoolean("idle"))){call.reject("Finalize as operações do estúdio");return;}
        if(Build.VERSION.SDK_INT>=26&&!getContext().getPackageManager().canRequestPackageInstalls()){
            Intent i=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+PACKAGE));
            getActivity().startActivity(i);call.reject("Autorize a instalação desta fonte e tente novamente");return;
        }
        perform(call,()->{
            JSONObject m=selected();File f=part(m);verifyApk(f,m);
            JSONObject ready=new JSONObject(text(ORIGIN+"/ready",8192));
            if(!"ready".equals(ready.optString("status"))||!m.getString("minBackend").equals(ready.optString("release")))throw new SecurityException("Backend mínimo ainda indisponível");
            PackageInstaller pi=getContext().getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams sp=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            sp.setAppPackageName(PACKAGE);sp.setSize(f.length());
            if(Build.VERSION.SDK_INT>=31)sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
            int id=pi.createSession(sp);
            try(PackageInstaller.Session session=pi.openSession(id);InputStream in=new FileInputStream(f)){
                try(OutputStream out=session.openWrite("base.apk",0,f.length())){byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)out.write(b,0,n);session.fsync(out);}
                Intent intent=new Intent(getContext(),UpdateStatusActivity.class).setAction("com.petherson.avc.UPDATE_STATUS").putExtra("sessionId",id);
                PendingIntent callback=PendingIntent.getActivity(getContext(),id,intent,PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0));
                prefs().edit().putInt("pendingSession",id).putString("pendingVersion",m.getString("versionName")).putLong("pendingCode",m.getLong("versionCode")).commit();
                session.commit(callback.getIntentSender());
            }catch(Exception e){pi.abandonSession(id);prefs().edit().remove("pendingSession").remove("pendingCode").remove("pendingVersion").apply();throw e;}
            f.delete();
            JSObject o=new JSObject();o.put("submitted",true);return o;
        });
    }
    @Override public void load(){
        try{PackageInfo p=installed();long pending=prefs().getLong("pendingCode",0);
            if(pending>0&&version(p)>=pending){String history=prefs().getString("history","");history=p.versionName+" · "+new java.util.Date().toString()+"\n"+history;prefs().edit().putString("history",history.substring(0,Math.min(history.length(),4000))).remove("pendingCode").remove("pendingVersion").remove("pendingSession").apply();}
        }catch(Exception ignored){}
    }
}
