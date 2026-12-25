#!/usr/bin/env bash
set -euo pipefail

if [ ! -d "android" ]; then
  echo "Adding Capacitor Android platform..."
  npm run android:bootstrap
else
  npm run android:sync
fi

echo "To generate an APK in Android Studio:"
echo "  npm run android:open"
echo "To run directly on a connected phone/emulator:"
echo "  npm run android:run"
echo "To generate a CLI APK in one command:"
echo "  npm run android:build:debug"
echo "  npm run android:build:release"
echo "  npm run android:install:debug"
