#!/usr/bin/env bash
set -euo pipefail

readonly TEST_CLASS="com.texasprojection.app.FieldNotebookShareInstrumentedTest"
readonly TEST_PACKAGE="com.texasprojection.app.test"
readonly TEST_RUNNER="androidx.test.runner.AndroidJUnitRunner"

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
readonly project_root=$(cd -- "${script_dir}/.." && pwd)
readonly android_dir="${project_root}/android"
readonly app_apk="${android_dir}/app/build/outputs/apk/debug/app-debug.apk"
readonly test_apk="${android_dir}/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"

if ! command -v adb >/dev/null 2>&1; then
    printf 'Android worksheet-share smoke requires adb on PATH.\n' >&2
    exit 2
fi

adb_args=()
if [[ -n "${ANDROID_SERIAL:-}" ]]; then
    adb_args=(-s "${ANDROID_SERIAL}")
    device_state=$(adb "${adb_args[@]}" get-state 2>/dev/null || true)
    if [[ "${device_state}" != "device" ]]; then
        printf 'ANDROID_SERIAL=%s is not an attached, authorized device.\n' "${ANDROID_SERIAL}" >&2
        exit 2
    fi
else
    mapfile -t attached_devices < <(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }')
    if (( ${#attached_devices[@]} != 1 )); then
        printf 'Android worksheet-share smoke requires exactly one attached, authorized device; found %d.\n' "${#attached_devices[@]}" >&2
        printf 'Set ANDROID_SERIAL when more than one device is attached.\n' >&2
        exit 2
    fi
    adb_args=(-s "${attached_devices[0]}")
fi
readonly -a adb_command=(adb "${adb_args[@]}")
test_package_installed=false

device_sdk=$("${adb_command[@]}" shell getprop ro.build.version.sdk | tr -d '\r')
if [[ ! "${device_sdk}" =~ ^[0-9]+$ ]] || (( device_sdk < 26 )); then
    printf 'Android worksheet-share smoke requires API 26 or newer; device reported %s.\n' "${device_sdk:-unknown}" >&2
    exit 2
fi

cd -- "${project_root}"
npm run android:sync

cd -- "${android_dir}"
gradle_log=$(mktemp)
readonly gradle_log
cleanup() {
    rm -f -- "${gradle_log}"
    if [[ "${test_package_installed}" == true ]]; then
        "${adb_command[@]}" uninstall "${TEST_PACKAGE}" >/dev/null 2>&1 || true
    fi
}
trap cleanup EXIT

build_android_apks() {
    ./gradlew \
        :app:assembleDebug \
        :app:assembleDebugAndroidTest \
        -Dorg.gradle.jvmargs="-Xmx768m -XX:MaxMetaspaceSize=384m -Xss512k -XX:+UseSerialGC -XX:ActiveProcessorCount=2" \
        --no-daemon \
        --max-workers=1 \
        --no-watch-fs
}

for build_attempt in 1 2; do
    set +e
    build_android_apks 2>&1 | tee "${gradle_log}"
    build_status=${PIPESTATUS[0]}
    set -e
    if (( build_status == 0 )); then
        break
    fi
    if (( build_attempt == 2 )) || ! grep -Fq 'unable to create native thread' "${gradle_log}"; then
        exit "${build_status}"
    fi
    printf 'Gradle hit the host native-thread ceiling; retrying once with the same bounded settings.\n' >&2
    sleep 1
done

"${adb_command[@]}" install -r "${app_apk}"
"${adb_command[@]}" install -r -t "${test_apk}"
test_package_installed=true

set +e
instrumentation_output=$("${adb_command[@]}" shell am instrument -w -r \
    -e class "${TEST_CLASS}" \
    "${TEST_PACKAGE}/${TEST_RUNNER}" 2>&1)
instrumentation_status=$?
set -e

printf '%s\n' "${instrumentation_output}"
if (( instrumentation_status != 0 )) || ! grep -Fq 'OK (1 test)' <<<"${instrumentation_output}"; then
    printf 'Android worksheet-share instrumentation did not complete exactly one passing test.\n' >&2
    exit 1
fi
