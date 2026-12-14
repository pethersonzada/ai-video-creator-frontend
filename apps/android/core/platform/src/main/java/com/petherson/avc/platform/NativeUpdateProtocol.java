package com.petherson.avc.platform;
import android.os.SystemClock;
import android.util.Base64;
import java.io.*;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import org.json.JSONObject;

/** APK31 protocol retained without Capacitor. No network or signing key in this class. */
public final class NativeUpdateProtocol {
    private NativeUpdateProtocol() {}
    public static final String ORIGIN="https://137-131-243-114.sslip.io";
    public static final String PACKAGE="com.petherson.avc";
    public static final long MAX=128L*1024*1024;
    public static String hex(byte[] a){StringBuilder b=new StringBuilder();for(byte x:a)b.append(String.format(java.util.Locale.ROOT,"%02x",x&255));return b.toString();}
    public static String digest(byte[] a)throws Exception{return hex(MessageDigest.getInstance("SHA-256").digest(a));}
    public static String fileDigest(File f)throws Exception{
        MessageDigest md=MessageDigest.getInstance("SHA-256");try(InputStream in=new FileInputStream(f)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)md.update(buf,0,n);}return hex(md.digest());
    }
    public static JSONObject validateEnvelope(String raw,byte[] certificate,long current,int sdk,String channel)throws Exception{
        if(raw.length()>50000)throw new SecurityException("Manifesto excessivo");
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

    // Shared production transfer, also exercised by instrumentation with controlled HTTP fixtures.
    public interface TransferProgress {void update(long received,long total);}
    public static void transfer(HttpURLConnection c,File f,long offset,long total,java.util.function.BooleanSupplier allowed,TransferProgress progress)throws Exception{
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

}
