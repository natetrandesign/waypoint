#!/bin/zsh
# audit.sh <simulator> <name> <test>...   Runs already built tests and prints what they found.
cd "$(dirname "$0")"
phone=$1 name=$2; shift 2
rm -rf "build/$name.xcresult"
xcodebuild test-without-building -project Waypoint.xcodeproj -scheme Waypoint -destination "platform=iOS Simulator,name=$phone" \
  -derivedDataPath build -resultBundlePath "build/$name.xcresult" "${@/#/-only-testing:}" > "build/$name.log" 2>&1
code=$?
echo "== $name on $phone, exit $code"
grep -E "AUDIT |error: |Test Case .*(passed|failed)|Restarting" "build/$name.log" | sed -E 's/.*error: -\[[^]]*\] : /  FOUND /' | awk '!seen[$0]++' | cut -c1-240 | head -60
exit $code
