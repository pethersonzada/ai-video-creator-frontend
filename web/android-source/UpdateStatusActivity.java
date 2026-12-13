package com.petherson.avc;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.Toast;
public class UpdateStatusActivity extends Activity {
 @Override public void onCreate(Bundle state){super.onCreate(state);getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  Intent i=getIntent();int status=i.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
  if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){Intent confirm=i.getParcelableExtra(Intent.EXTRA_INTENT);if(confirm!=null){try{startActivity(confirm);}catch(Exception e){Toast.makeText(this,"Confirmação indisponível; tente novamente.",Toast.LENGTH_LONG).show();}}}
  else if(status!=PackageInstaller.STATUS_SUCCESS)Toast.makeText(this,"Atualização não instalada.",Toast.LENGTH_LONG).show();
  finish();
 }
}
