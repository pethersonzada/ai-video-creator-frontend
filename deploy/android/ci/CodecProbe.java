package com.petherson.avc;

import android.app.Instrumentation;
import android.os.Bundle;
import android.os.Build;
import android.media.*;
import android.os.SystemClock;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Comparator;
import org.json.JSONObject;

/** Bounded synthetic codec proof. Not a cinematic renderer or production export. */
public final class CodecProbe extends Instrumentation {
    private static final int W=320,H=576,FPS=30,FRAMES=90,RATE=48000;
    private static final long LIMIT=10*1024*1024;
    private static final class Packet {
        byte[] bytes; long pts; int flags;
        Packet(byte[] bytes,long pts,int flags){this.bytes=bytes;this.pts=pts;this.flags=flags;}
    }
    private static final class Track {
        MediaFormat format;
        final List<Packet> samples=new ArrayList<>();
        String name; boolean hardware;
        long bytes,ms;
    }

    private String mode="codec";
    private MainActivity activity;
    private android.webkit.WebView web;
    private static final String FIXTURE_TOKEN="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    private void require(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    private int evaluation=0;
    private String stage="launch";
    private void note(String message){android.util.Log.i("AVC_CI",message);}
    private String js(String source)throws Exception{
        require(android.os.Looper.myLooper()!=android.os.Looper.getMainLooper(),"Instrumentation must not wait on UI thread");
        final int seq=++evaluation;
        java.util.concurrent.CountDownLatch latch=new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicReference<String> value=new java.util.concurrent.atomic.AtomicReference<>();
        note("JS dispatch #"+seq+" stage="+stage);
        runOnMainSync(()->{
            note("JS on UI #"+seq+" url="+web.getUrl()+" progress="+web.getProgress()+" attached="+web.isAttachedToWindow());
            web.evaluateJavascript(source,result->{value.set(result);note("JS callback #"+seq);latch.countDown();});
        });
        require(latch.await(5,java.util.concurrent.TimeUnit.SECONDS),"WebView evaluation timed out #"+seq+" stage="+stage);
        return value.get();
    }
    private String awaitJs(String source)throws Exception{
        long deadline=SystemClock.elapsedRealtime()+18000;
        do{String result=js(source);if("true".equals(result))return result;SystemClock.sleep(300);}while(SystemClock.elapsedRealtime()<deadline);
        throw new AssertionError("WebView assertion timed out stage="+stage);
    }
    private void openApp()throws Exception{
        stage="launch";
        android.content.Intent intent=new android.content.Intent(getTargetContext(),MainActivity.class);
        intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        activity=(MainActivity)startActivitySync(intent);
        waitForIdleSync();
        runOnMainSync(()->{
            if(!activity.captureAllowed())require((activity.getWindow().getAttributes().flags & android.view.WindowManager.LayoutParams.FLAG_SECURE)!=0,"Default FLAG_SECURE missing");
            web=activity.getBridge().getWebView();
        });
        require(web!=null,"WebView unavailable");
        // index.html redirects immediately. Do not send evaluation into an outgoing document.
        stage="local-navigation";
        long deadline=SystemClock.elapsedRealtime()+30000;
        boolean ready=false;
        while(SystemClock.elapsedRealtime()<deadline){
            java.util.concurrent.atomic.AtomicBoolean loaded=new java.util.concurrent.atomic.AtomicBoolean();
            runOnMainSync(()->{
                String url=web.getUrl();
                note("local navigation url="+url+" progress="+web.getProgress()+" attached="+web.isAttachedToWindow()+" finishing="+activity.isFinishing());
                if(url!=null){
                    android.net.Uri u=android.net.Uri.parse(url);
                    loaded.set("https".equals(u.getScheme())&&"localhost".equals(u.getHost())&&"/studio.html".equals(u.getPath())&&web.getProgress()==100&&web.isAttachedToWindow()&&!activity.isFinishing());
                }
            });
            if(loaded.get()){ready=true;break;}
            SystemClock.sleep(300);
        }
        require(ready,"Local studio navigation did not finish");
        stage="renderer-heartbeat";
        require("\"avc-ci-heartbeat\"".equals(js("'avc-ci-heartbeat'")),"Renderer heartbeat failed");
        stage="signed-out";
        awaitJs("document.body?.dataset.account==='signed-out'");
        stage="pre-auth-resource-isolation";
        require("true".equals(js("document.body.dataset.previewState==='idle' && document.querySelector('#board').value.trim()==='' && !performance.getEntriesByType('resource').some(e=>/\\/assets\\/(?:composite|export|production-panel|three)-[^/]+\\.js/.test(e.name))")),"Private engine loaded before valid authentication");
        stage="private-guard";
        require("true".equals(js("document.querySelector('[data-login]')?.getClientRects().length>0 && document.querySelector('[data-screen=estudio]')?.getClientRects().length===0")),"Private UI guard");
    }
    private void finishApp(){if(activity!=null)runOnMainSync(()->activity.finish());}
    private void assertCapture(boolean allowed,boolean secure){
        runOnMainSync(()->{
            require(activity.captureAllowed()==allowed,"Capture preference mismatch");
            require(activity.captureProtected()==secure,"Effective FLAG_SECURE mismatch");
        });
    }
    private void waitCapture(boolean allowed,boolean secure)throws Exception{
        long deadline=SystemClock.elapsedRealtime()+5000;
        while(SystemClock.elapsedRealtime()<deadline){
            java.util.concurrent.atomic.AtomicBoolean ready=new java.util.concurrent.atomic.AtomicBoolean();
            runOnMainSync(()->ready.set(activity.captureAllowed()==allowed&&activity.captureProtected()==secure));
            if(ready.get())return;
            SystemClock.sleep(100);
        }
        assertCapture(allowed,secure);
    }
    private void captureToggle(boolean checked)throws Exception{
        awaitJs("!!document.querySelector('[data-auth-recovery] [data-screen-capture]') && !document.querySelector('[data-auth-recovery] [data-screen-capture]').disabled");
        require("true".equals(js("(()=>{const c=document.querySelector('[data-auth-recovery] [data-screen-capture]');if(c.checked!=="+checked+")c.click();return true})()")),"Capture control missing");
        awaitJs("!document.querySelector('[data-auth-recovery] [data-screen-capture]').disabled && document.querySelector('[data-auth-recovery] [data-screen-capture]').checked==="+checked);
    }
    private void captureProbe()throws Exception{
        stage="capture-default";
        awaitJs("!!document.querySelector('[data-auth-recovery] [data-screen-capture]') && !document.querySelector('[data-auth-recovery] [data-screen-capture]').disabled");
        assertCapture(false,true);
        stage="capture-opt-in";
        captureToggle(true);waitCapture(true,false);
        awaitJs("document.querySelector('[data-login] input[name=password]').readOnly");
        stage="capture-credential-guard";
        js("document.querySelector('[data-login] input[name=password]').focus();true");
        awaitJs("!document.querySelector('[data-login] input[name=password]').readOnly");
        waitCapture(true,true);
        js("document.querySelector('[data-login] input[name=password]').value='fixture-only-password';document.querySelector('[data-login] [data-password-toggle]').click();true");
        awaitJs("document.querySelector('[data-login] input[name=password]').type==='text'");
        assertCapture(true,true);
        js("document.querySelector('[data-login]').reset();document.activeElement.blur();document.querySelector('[data-auth-recovery] .screen-capture-preference button').click();true");
        awaitJs("document.querySelector('[data-login] input[name=password]').readOnly");
        waitCapture(true,false);
        stage="capture-opt-out";
        captureToggle(false);waitCapture(false,true);
        // Leave the opt-in persisted for the N -> N+1 upgrade test, but protect
        // the window for the remaining authentication/Keystore fixture.
        captureToggle(true);waitCapture(true,false);
        js("document.querySelector('[data-login] input[name=password]').focus();true");
        awaitJs("!document.querySelector('[data-login] input[name=password]').readOnly");
        waitCapture(true,true);
        js("document.activeElement.blur();true");
        note("Capture default, immediate opt-in/out and guarded credential reveal passed");
    }

    private void appProbe()throws Exception{
        openApp();
        stage="native-bridge";
        // Verify the real WebView and native bridge without contacting an identity provider.
        awaitJs("typeof Capacitor?.Plugins?.AvcNative?.saveSession==='function'");
        captureProbe();
        stage="webgl";
        require("true".equals(js("!!document.createElement('canvas').getContext('webgl2') || !!document.createElement('canvas').getContext('webgl')")),"WebGL unavailable");
        String codecs=js("typeof VideoEncoder==='function' && typeof AudioEncoder==='function'");
        stage="registration";
        require("true".equals(js("(()=>{let a=document.querySelector('[data-auth-create]');a.click();return true})()")),"Registration navigation");
        awaitJs("document.querySelector('[data-auth-view=register]')?.getClientRects().length>0");
        js("document.querySelector('[data-auth-back]').click()");
        awaitJs("document.querySelector('[data-login]')?.getClientRects().length>0");
        stage="invalid-oauth";
        // A controlled invalid return must not unlock private screens.
        android.content.Intent invalid=new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse("https://ai-video-creator-pearl.vercel.app/android-oauth-return.html?state=invalid&code=invalid"),getTargetContext(),MainActivity.class);
        invalid.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK|android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP);
        getTargetContext().startActivity(invalid);
        SystemClock.sleep(800);
        awaitJs("document.body.dataset.account==='signed-out'");
        stage="keystore";
        // Exercise the real Keystore plugin, but keep the fixture separate from production session state.
        js("window.__ciVault=false;Capacitor.Plugins.AvcNative.saveSession({token:'"+FIXTURE_TOKEN+"'}).then(()=>Capacitor.Plugins.AvcNative.readSession()).then(r=>window.__ciVault=r.token==='"+FIXTURE_TOKEN+"').catch(()=>window.__ciVault=false);true");
        awaitJs("window.__ciVault===true");
        java.io.File prefs=new java.io.File(getTargetContext().getApplicationInfo().dataDir,"shared_prefs/avc_vault.xml");
        require(prefs.isFile()&&!readText(prefs).contains(FIXTURE_TOKEN),"Vault plaintext exposed");
        java.io.File privateFile=new java.io.File(getTargetContext().getFilesDir(),"upgrade-proof.txt");
        try(java.io.FileOutputStream out=new java.io.FileOutputStream(privateFile)){out.write("retained".getBytes(java.nio.charset.StandardCharsets.UTF_8));}
        // Preserve encrypted fixture independently of the session restored by the production startup.
        String ciphertext=getTargetContext().getSharedPreferences("avc_vault",0).getString("session",null);
        require(ciphertext!=null,"Encrypted fixture absent");
        getTargetContext().getSharedPreferences("avc_ci_fixture",0).edit().putString("ciphertext",ciphertext).commit();
        js("window.__ciClear=false;Capacitor.Plugins.AvcNative.clearSession().then(()=>window.__ciClear=true);true");
        awaitJs("window.__ciClear===true");
        finishApp();
        android.util.Log.i("AVC_CI","WebView, secure flag, private guard, auth navigation, invalid OAuth and real encrypted vault passed; WebCodecs="+codecs);
    }
    private String readText(java.io.File file)throws Exception{
        try(java.io.FileInputStream in=new java.io.FileInputStream(file);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            byte[] buffer=new byte[4096];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>65536)throw new java.io.IOException("Fixture too large");out.write(buffer,0,n);}
            return new String(out.toByteArray(),java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    private static final class DownloadFixture extends java.net.HttpURLConnection {
        private final int status;private final String range;private final byte[] bytes;
        DownloadFixture(int status,String range,byte[] bytes)throws Exception{
            super(new java.net.URL("https://example.invalid/fixture"));this.status=status;this.range=range;this.bytes=bytes;
        }
        @Override public void connect(){}
        @Override public void disconnect(){}
        @Override public boolean usingProxy(){return false;}
        @Override public int getResponseCode(){return status;}
        @Override public String getHeaderField(String key){return "Content-Range".equalsIgnoreCase(key)?range:null;}
        @Override public java.io.InputStream getInputStream(){return new java.io.ByteArrayInputStream(bytes);}
    }
    private void resumeProbe()throws Exception{
        byte[] bytes=new byte[131089];for(int i=0;i<bytes.length;i++)bytes[i]=(byte)(i*17);
        int half=65536;
        java.io.File file=new java.io.File(getTargetContext().getCacheDir(),"ci-resume.part.apk");
        file.delete();
        try{
            // Simulate a connection interrupted before its advertised content length.
            DownloadFixture interrupted=new DownloadFixture(200,null,java.util.Arrays.copyOf(bytes,half));
            try{AvcUpdate.transfer(interrupted,file,0,bytes.length,()->true,(n,t)->{});throw new AssertionError("Truncated response accepted");}
            catch(java.io.IOException expected){}
            require(file.length()==half,"Partial download not retained");
            DownloadFixture wrong=new DownloadFixture(206,"bytes 1-2/3",new byte[]{1});
            try{AvcUpdate.transfer(wrong,file,half,bytes.length,()->true,(n,t)->{});throw new AssertionError("Incorrect Range accepted");}
            catch(java.io.IOException expected){}
            require(file.length()==half,"Bad Range damaged partial");
            DownloadFixture resumed=new DownloadFixture(206,"bytes "+half+"-"+(bytes.length-1)+"/"+bytes.length,java.util.Arrays.copyOfRange(bytes,half,bytes.length));
            AvcUpdate.transfer(resumed,file,half,bytes.length,()->true,(n,t)->{});
            require(("bytes="+half+"-").equals(resumed.getRequestProperty("Range")),"Range request missing");
            require(AvcUpdate.fileDigest(file).equals(AvcUpdate.digest(bytes)),"Resumed bytes mismatch");
            try(java.io.RandomAccessFile f=new java.io.RandomAccessFile(file,"rw")){f.setLength(half);}
            DownloadFixture restart=new DownloadFixture(200,null,bytes);
            AvcUpdate.transfer(restart,file,half,bytes.length,()->true,(n,t)->{});
            require(AvcUpdate.fileDigest(file).equals(AvcUpdate.digest(bytes)),"HTTP 200 restart appended instead of replacing");
        }finally{file.delete();}
    }
    private void updateProbe()throws Exception{
        resumeProbe();
        String cipher=getTargetContext().getSharedPreferences("avc_ci_fixture",0).getString("ciphertext",null);
        require(cipher!=null,"Encrypted fixture lost during N+1 upgrade");
        openApp();
        stage="capture-persisted-after-update";
        require(activity.captureAllowed(),"Capture opt-in lost after N+1 upgrade");
        awaitJs("document.querySelector('[data-auth-recovery] [data-screen-capture]')?.checked===true && document.querySelector('[data-login] input[name=password]')?.readOnly===true");
        waitCapture(true,false);
        captureToggle(false);waitCapture(false,true);
        require(getTargetContext().getSharedPreferences("avc_vault",0).edit().putString("session",cipher).commit(),"Fixture restoration failed");
        js("window.__ciVault=false;Capacitor.Plugins.AvcNative.readSession().then(r=>window.__ciVault=r.token==='"+FIXTURE_TOKEN+"');true");
        awaitJs("window.__ciVault===true");
        js("window.__ciClear=false;Capacitor.Plugins.AvcNative.clearSession().then(()=>window.__ciClear=true);true");
        awaitJs("window.__ciClear===true");
        getTargetContext().getSharedPreferences("avc_ci_fixture",0).edit().clear().commit();
        java.io.File dir=getTargetContext().getFilesDir();
        String envelope=readText(new java.io.File(dir,"fixture-manifest.json"));
        byte[] certificate;
        try(java.io.FileInputStream in=new java.io.FileInputStream(new java.io.File(dir,"fixture-cert.der"));java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)out.write(b,0,n);certificate=out.toByteArray();
        }
        JSONObject m=AvcUpdate.validateEnvelope(envelope,certificate,1,Build.VERSION.SDK_INT,"experimental");
        require(m.getLong("versionCode")>1,"Fixture version");
        try{AvcUpdate.validateEnvelope(envelope,certificate,m.getLong("versionCode")+1,Build.VERSION.SDK_INT,"experimental");throw new AssertionError("Downgrade accepted");}catch(SecurityException expected){}
        JSONObject bad=new JSONObject(envelope);
        byte[] raw=android.util.Base64.decode(bad.getString("payload"),android.util.Base64.NO_WRAP);raw[0]^=1;
        bad.put("payload",android.util.Base64.encodeToString(raw,android.util.Base64.NO_WRAP));
        try{AvcUpdate.validateEnvelope(bad.toString(),certificate,1,Build.VERSION.SDK_INT,"experimental");throw new AssertionError("Tampered manifest accepted");}catch(SecurityException expected){}
        finishApp();
    }

    @Override public void onCreate(Bundle args){super.onCreate(args);mode=args==null?"codec":args.getString("mode","codec");start();}
    @Override public void onStart(){
        Bundle result=new Bundle();
        try{
            if("application".equals(mode)){appProbe();result.putString("report","application passed");finish(0,result);return;}
            if("update".equals(mode)){updateProbe();result.putString("report","update passed");finish(0,result);return;}
            require("codec".equals(mode),"Unknown test mode");
            File output=new File(getTargetContext().getCacheDir(),"codec-proof.mp4");
            Track video=encode(true),audio=encode(false);
            MediaMuxer mux=new MediaMuxer(output.getAbsolutePath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            try{
                int vi=mux.addTrack(video.format),ai=mux.addTrack(audio.format);
                mux.start();
                // No decoded frame queue. Only short, bounded encoded proof packets.
                int v=0,a=0;
                while(v<video.samples.size()||a<audio.samples.size()){
                    boolean useVideo=a==audio.samples.size()||(v<video.samples.size()&&video.samples.get(v).pts<=audio.samples.get(a).pts);
                    Packet p=useVideo?video.samples.get(v++):audio.samples.get(a++);
                    MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
                    info.set(0,p.bytes.length,p.pts,p.flags);
                    mux.writeSampleData(useVideo?vi:ai,ByteBuffer.wrap(p.bytes),info);
                }
                mux.stop();
            }finally{mux.release();}
            JSONObject j=new JSONObject();
            j.put("synthetic",true);j.put("width",W);j.put("height",H);j.put("frames",FRAMES);
            j.put("videoEncoder",video.name);j.put("videoHardwareReported",video.hardware);j.put("videoMs",video.ms);
            j.put("audioEncoder",audio.name);j.put("audioHardwareReported",audio.hardware);j.put("audioMs",audio.ms);
            j.put("bytes",output.length());j.put("path","cache/codec-proof.mp4");
            result.putString("report",j.toString());finish(0,result);
        }catch(Throwable e){result.putString("error",e.getClass().getSimpleName()+": "+e.getMessage());finish(1,result);}
    }
    private Track encode(boolean video)throws Exception{
        String mime=video?"video/avc":"audio/mp4a-latm";
        List<MediaCodecInfo> list=new ArrayList<>();
        for(MediaCodecInfo info:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
            if(!info.isEncoder())continue;
            for(String type:info.getSupportedTypes())if(type.equalsIgnoreCase(mime)){list.add(info);break;}
        }
        list.sort(Comparator.comparingInt(i->Build.VERSION.SDK_INT>=29&&i.isHardwareAccelerated()?0:1));
        Exception last=new IllegalStateException("No encoder for "+mime);
        for(MediaCodecInfo info:list){
            MediaFormat format=video?MediaFormat.createVideoFormat(mime,W,H):MediaFormat.createAudioFormat(mime,RATE,1);
            int color=0;
            if(video){
                for(int c:info.getCapabilitiesForType(mime).colorFormats){
                    if(c==MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Planar||c==MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420SemiPlanar){color=c;break;}
                }
                if(color==0)continue;
                format.setInteger(MediaFormat.KEY_COLOR_FORMAT,color);
                format.setInteger(MediaFormat.KEY_BIT_RATE,900000);
                format.setInteger(MediaFormat.KEY_FRAME_RATE,FPS);
                format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,1);
                // Disable reordered frames for this simple proof.
                if(Build.VERSION.SDK_INT>=29)format.setInteger(MediaFormat.KEY_MAX_B_FRAMES,0);
            }else{
                format.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);
                format.setInteger(MediaFormat.KEY_BIT_RATE,96000);
            }
            MediaCodec codec=null;
            try{
                codec=MediaCodec.createByCodecName(info.getName());
                codec.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
                codec.start();
                Track t=new Track();t.name=codec.getName();t.hardware=Build.VERSION.SDK_INT>=29&&info.isHardwareAccelerated();
                long start=SystemClock.elapsedRealtime(),deadline=start+30000;
                int index=0,total=video?FRAMES:RATE*3;boolean sent=false,done=false;
                MediaCodec.BufferInfo bi=new MediaCodec.BufferInfo();
                byte[] frame=video?new byte[W*H*3/2]:null;
                while(!done&&SystemClock.elapsedRealtime()<deadline){
                    if(!sent){
                        int in=codec.dequeueInputBuffer(5000);
                        if(in>=0){
                            ByteBuffer buffer=codec.getInputBuffer(in);if(buffer==null)throw new IllegalStateException("No input");
                            buffer.clear();
                            long pts=video?index*1000000L/FPS:index*1000000L/RATE;
                            if(index==total){codec.queueInputBuffer(in,0,0,pts,MediaCodec.BUFFER_FLAG_END_OF_STREAM);sent=true;}
                            else if(video){
                                for(int y=0;y<H;y++)for(int x=0;x<W;x++)frame[y*W+x]=(byte)(40+((x+y+index*4)%180));
                                int pixels=W*H;
                                for(int i=pixels;i<frame.length;i++)frame[i]=(byte)128;
                                buffer.put(frame);codec.queueInputBuffer(in,0,frame.length,pts,0);index++;
                            }else{
                                int count=Math.min(total-index,Math.min(1024,buffer.remaining()/2));
                                if(count<=0)throw new IllegalStateException("PCM capacity");
                                buffer.order(ByteOrder.LITTLE_ENDIAN);
                                for(int i=0;i<count;i++)buffer.putShort((short)(Math.sin((index+i)*2*Math.PI*440/RATE)*4000));
                                codec.queueInputBuffer(in,0,count*2,pts,0);index+=count;
                            }
                        }
                    }
                    int out=codec.dequeueOutputBuffer(bi,5000);
                    if(out==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED)t.format=codec.getOutputFormat();
                    else if(out>=0){
                        if(bi.size>0&&(bi.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0){
                            if(t.bytes+bi.size>LIMIT)throw new IllegalStateException("Encoded proof limit");
                            ByteBuffer data=codec.getOutputBuffer(out);if(data==null)throw new IllegalStateException("No output");
                            data.position(bi.offset);data.limit(bi.offset+bi.size);
                            byte[] bytes=new byte[bi.size];data.get(bytes);t.bytes+=bytes.length;
                            t.samples.add(new Packet(bytes,bi.presentationTimeUs,bi.flags&~MediaCodec.BUFFER_FLAG_END_OF_STREAM));
                        }
                        done=(bi.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                        codec.releaseOutputBuffer(out,false);
                    }
                }
                if(!done||t.format==null||t.samples.isEmpty())throw new IllegalStateException("Encoder incomplete");
                t.ms=SystemClock.elapsedRealtime()-start;return t;
            }catch(Exception e){last=e;}
            finally{if(codec!=null){try{codec.stop();}catch(Exception ignored){}codec.release();}}
        }
        throw last;
    }
}
