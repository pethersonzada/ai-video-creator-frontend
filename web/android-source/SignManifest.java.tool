import java.nio.file.*;
import java.security.*;
import java.util.Base64;
public class SignManifest {
 public static void main(String[] args)throws Exception{
  char[] password=System.getenv("AVC_STORE_PASSWORD").toCharArray();
  try{
   KeyStore store=KeyStore.getInstance("PKCS12");try(var in=Files.newInputStream(Path.of(args[0]))){store.load(in,password);}
   var cert=store.getCertificate("avc-owner");
   var fp=java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
   if(!fp.equals(args[2]))throw new SecurityException("APK signer mismatch");
   byte[] bytes=Files.readAllBytes(Path.of(args[1]));if(bytes.length>24000)throw new IllegalArgumentException("Manifest size");
   Signature sig=Signature.getInstance("SHA256withRSA");sig.initSign((PrivateKey)store.getKey("avc-owner",password));sig.update(bytes);
   System.out.print(Base64.getEncoder().encodeToString(sig.sign()));
  }finally{java.util.Arrays.fill(password,'\0');}
 }
}
