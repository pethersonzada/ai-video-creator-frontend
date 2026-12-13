package com.petherson.avc;
import android.os.Bundle;
import android.os.Build;
import android.view.View;
import android.view.WindowManager;
import android.content.SharedPreferences;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {
 private static final String CAPTURE_PREFS="avc_screen_privacy";
 private static final String ALLOW="allow_screen_capture";
 // Never expose the loading screen, a recreated activity, or a background snapshot.
 private boolean sensitive=true,foreground=false;
 @Override public void onCreate(Bundle state){
  secureWindow();
  registerPlugin(AvcNative.class);
  registerPlugin(AvcUpdate.class);
  super.onCreate(state);
  secureWindow();
 }
 private SharedPreferences capturePrefs(){return getSharedPreferences(CAPTURE_PREFS,MODE_PRIVATE);}
 boolean captureAllowed(){return capturePrefs().getBoolean(ALLOW,false);}
 boolean captureProtected(){return (getWindow().getAttributes().flags&WindowManager.LayoutParams.FLAG_SECURE)!=0;}
 private void secureWindow(){getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);}
 private void applyCapturePolicy(){
  boolean secure=!foreground||sensitive||!captureAllowed();
  if(secure)secureWindow();
  // Prevent password-manager autofill from populating a capture-enabled WebView.
  if(Build.VERSION.SDK_INT>=26&&getBridge()!=null&&getBridge().getWebView()!=null){
   getBridge().getWebView().setImportantForAutofill(secure?View.IMPORTANT_FOR_AUTOFILL_AUTO:View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
  }
  if(!secure)getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
 }
 void updateCapturePolicy(Boolean allowed,boolean protect){
  if(android.os.Looper.myLooper()!=android.os.Looper.getMainLooper())throw new IllegalStateException("UI thread required");
  secureWindow();
  sensitive=true;
  if(allowed!=null&&!capturePrefs().edit().putBoolean(ALLOW,allowed).commit())throw new IllegalStateException("Preference unavailable");
  sensitive=protect;
  applyCapturePolicy();
 }
 @Override public void onResume(){super.onResume();foreground=true;applyCapturePolicy();}
 @Override public void onPause(){foreground=false;secureWindow();super.onPause();}
}
