#!/bin/bash
# usage: build_apk.sh customer|plumber
set -eo pipefail
F=$1; SRC=/home/claude/manfa3a/android/app/src/main; B=/tmp/apk_$F
J=/usr/lib/android-sdk/platforms/android-23/android.jar
mkdir -p /tmp/keep; [ -f /tmp/keep/test.keystore ] || cp /tmp/apk/test.keystore /tmp/keep/
rm -rf $B; mkdir -p $B/src $B/classes /home/claude/out; cp -r $SRC/res $B/res
cp $SRC/java/app/manfa3a/*.java $B/src/
python3 - "$F" <<PY
import sys,re
f=sys.argv[1]; B="/tmp/apk_"+f; SRC="$SRC"
p=B+"/src/MainActivity.java"; s=open(p).read()
a=s.index("        // Keep the page clear"); b=s.index("        setContentView(root);")
s=s[:a]+s[b:]
s=s.replace("import android.os.Build;\n","").replace("import android.view.WindowInsets;\n","")
s=s.replace("            @Override\n            public boolean shouldOverrideUrlLoading","            public boolean shouldOverrideUrlLoading")
if f=="plumber": s=s.replace('"https://" + HOST + "/";','"https://" + HOST + "/?role=worker";')
open(p,"w").write(s)
m=open(SRC+"/AndroidManifest.xml").read()
m=m.replace(' android:enableOnBackInvokedCallback="false"','').replace("\n        android:enableOnBackInvokedCallback=\"false\"","")
pkg="app.manfa3a.plumber" if f=="plumber" else "app.manfa3a"
m=m.replace("<manifest ", '<manifest package="%s" android:versionCode="3" android:versionName="1.2" '%pkg,1)
m=m.replace("<application", '<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="34" />\n    <application',1)
m=m.replace('android:name=".MainActivity"','android:name="app.manfa3a.MainActivity"').replace('android:name=".PhotoProvider"','android:name="app.manfa3a.PhotoProvider"')
m=m.replace('android:authorities="app.manfa3a.photos"','android:authorities="%s.photos"'%pkg)
if f=="plumber": m=m.replace('android:label="منفعة"','android:label="منفعة سباك"')
open(B+"/AndroidManifest.xml","w").write(m)
if f=="plumber":
    ic=B+"/res/drawable/icon.xml"; t=open(ic).read().replace("#1D5FD8","#0B3A8F"); open(ic,"w").write(t)
PY
javac -nowarn -Xlint:-options -encoding utf-8 --release 8 -cp $J -d $B/classes $B/src/*.java 2>&1 | grep -v "Picked up" || true
dalvik-exchange --dex --min-sdk-version=26 --output=$B/classes.dex $B/classes 2>&1 | grep -v "Picked up" || true
aapt package -f -M $B/AndroidManifest.xml -S $B/res -I $J -F $B/unsigned.apk
(cd $B && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f 4 $B/unsigned.apk $B/aligned.apk
OUT=/home/claude/out/manfa3a$([ $F = plumber ] && echo -plumber || true).apk; rm -f $OUT
apksigner sign --ks /tmp/keep/test.keystore --ks-pass pass:android --v4-signing-enabled false --out $OUT $B/aligned.apk 2>&1 | grep -v "Picked up" || true
apksigner verify $OUT 2>&1 | grep -v "Picked up" || true
aapt dump badging $OUT | head -1; aapt dump xmltree $OUT AndroidManifest.xml | grep -E "authorities|label" | head -3
unzip -l $OUT | grep classes
