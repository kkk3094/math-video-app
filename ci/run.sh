adb install -r -g app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
adb shell am start -W -n com.rahim.myreels/com.rahim.mathvideo.MainActivity
for i in $(seq 1 120); do sleep 5; adb logcat -d | grep -qE 'SELFTEST (reload|FAIL)' && break; done
sleep 3
echo "::notice title=log::$(adb logcat -d | grep -E 'SELFTEST|CONSOLE|E MathVideo|E chromium|FATAL|AndroidRuntime|E ACodec|E OMX' | grep -v MediaProvider | cut -c1-260 | tail -14 | tr '\n' ' ')"
f=$(adb shell ls /sdcard/Movies/MyReels/ | tr -d "\r" | grep selftest.mp4 | head -1); adb pull "/sdcard/Movies/MyReels/$f" out.mp4 || { echo "::error title=noFile::no video in gallery"; exit 1; }
sudo apt-get install -y ffmpeg >/dev/null 2>&1 || true
echo "::notice title=probe::$(ffprobe -v error -show_entries stream=codec_name,width,height,duration,nb_frames -of compact out.mp4 | tr '\n' ' ') size=$(stat -c%s out.mp4)"
ffmpeg -v error -i out.mp4 -f null - 2> dec.txt; echo "::notice title=decode::errors=$(wc -l < dec.txt)"
ffmpeg -v error -ss 6 -i out.mp4 -frames:v 1 -vf signalstats,metadata=print:file=stats.txt -f null -
echo "::notice title=picture::$(grep -E 'YAVG|SATAVG' stats.txt | tr '\n' ' ')"
echo "::notice title=sound::$(ffmpeg -i out.mp4 -vn -af volumedetect -f null - 2>&1 | grep -E 'mean_volume|max_volume' | sed 's/.*] //' | tr '\n' ' ')"
