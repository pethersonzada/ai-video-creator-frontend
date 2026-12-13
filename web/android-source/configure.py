from pathlib import Path
import os,re,xml.etree.ElementTree as E
p=Path('android/app/src/main/AndroidManifest.xml')
ns='http://schemas.android.com/apk/res/android'
E.register_namespace('android',ns)
a=lambda name:'{'+ns+'}'+name
tree=E.parse(p);root=tree.getroot();app=root.find('application')
app.set(a('allowBackup'),'false');app.set(a('usesCleartextTraffic'),'false')
activity=app.find('activity')
activity.set(a('launchMode'),'singleTask')
intent=E.SubElement(activity,'intent-filter',{a('autoVerify'):'true'})
E.SubElement(intent,'action',{a('name'):'android.intent.action.VIEW'})
for category in ('DEFAULT','BROWSABLE'):E.SubElement(intent,'category',{a('name'):'android.intent.category.'+category})
E.SubElement(intent,'data',{a('scheme'):'https',a('host'):'ai-video-creator-pearl.vercel.app',a('path'):'/android-oauth-return.html'})
E.SubElement(root,'uses-permission',{a('name'):'android.permission.REQUEST_INSTALL_PACKAGES'})
E.SubElement(root,'uses-permission',{a('name'):'android.permission.ACCESS_NETWORK_STATE'})
E.SubElement(app,'activity',{a('name'):'.UpdateStatusActivity',a('exported'):'false',a('excludeFromRecents'):'true'})
tree.write(p,encoding='utf-8',xml_declaration=True)
p=Path('android/app/build.gradle')
s=p.read_text()
code=int(os.getenv('AVC_VERSION_CODE',os.getenv('GITHUB_RUN_NUMBER','1')))
assert 1<=code<2100000000
s=re.sub(r'versionCode\s+\d+',f'versionCode {code}',s,count=1)
s=re.sub(r'versionName\s+"[^"]+"','versionName "0.1.0-exp.'+str(code)+'"',s,count=1)
s=re.sub(r'testInstrumentationRunner\s+"[^"]+"','testInstrumentationRunner "com.petherson.avc.CodecProbe"',s,count=1)
if 'testInstrumentationRunner "com.petherson.avc.CodecProbe"' not in s:raise RuntimeError('Instrumentation runner not configured')
p.write_text(s)
