#requires -version 5.1
<#
    يبني APK محلياً من الشيفرة الحالية.

    المتطلبات (مرّة واحدة):
        powershell -ExecutionPolicy Bypass -File scripts\install-android-tools.ps1

    مثال:
        powershell -ExecutionPolicy Bypass -File scripts\build-apk.ps1

    المخرج:
        apk\app-debug.apk
#>

[CmdletBinding()]
param(
    [string]$SdkRoot = $env:ANDROID_HOME,
    [string]$JavaHome = $env:JAVA_HOME
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

# إظهار الرسائل العربية كما هي في الكونسول (يتجاهَل الخطأ في البيئات بلا كونسول).
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }

function Write-Step([string]$text) {
    Write-Host ''
    Write-Host "==> $text" -ForegroundColor Cyan
}

# ------------------------------------------------- اكتشاف JDK و Android SDK ----
# Capacitor 8 يستهدف Java 21، فيلزم JDK بمستوى 21 أو أحدث.
function Get-JavaMajor([string]$home) {
    $release = Join-Path $home 'release'
    if (Test-Path $release) {
        $match = Select-String -Path $release -Pattern '^JAVA_VERSION="(\d+)' |
            Select-Object -First 1
        if ($match) { return [int]$match.Matches[0].Groups[1].Value }
    }
    return 0
}

if (-not $JavaHome) {
    $candidate = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Android\jdk') -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName 'bin\javac.exe') } |
        Where-Object { (Get-JavaMajor $_.FullName) -ge 21 } |
        Sort-Object Name -Descending |
        Select-Object -First 1 |
        ForEach-Object { $_.FullName }
    if ($candidate) { $JavaHome = $candidate }
}

if (-not $SdkRoot) {
    $candidate = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
    if (Test-Path $candidate) { $SdkRoot = $candidate }
}

if (-not $JavaHome -or -not (Test-Path (Join-Path $JavaHome 'bin\javac.exe'))) {
    Write-Host 'لم يُعثر على JDK 21.' -ForegroundColor Yellow
    Write-Host 'شغّل أولاً: powershell -ExecutionPolicy Bypass -File scripts\install-android-tools.ps1'
    exit 1
}

$javaMajor = Get-JavaMajor $JavaHome
if ($javaMajor -lt 21) {
    Write-Host "JDK الموجود إصداره $javaMajor، والتطبيق يحتاج 21 أو أحدث." -ForegroundColor Yellow
    Write-Host 'شغّل: powershell -ExecutionPolicy Bypass -File scripts\install-android-tools.ps1'
    exit 1
}

if (-not $SdkRoot -or -not (Test-Path (Join-Path $SdkRoot 'platform-tools'))) {
    Write-Host 'لم يُعثر على Android SDK (platform-tools).' -ForegroundColor Yellow
    Write-Host 'شغّل أولاً: powershell -ExecutionPolicy Bypass -File scripts\install-android-tools.ps1'
    exit 1
}

$env:JAVA_HOME = $JavaHome
$env:ANDROID_HOME = $SdkRoot
$env:ANDROID_SDK_ROOT = $SdkRoot

Push-Location $root
try {
    Write-Step '1/4  بناء نسخة الويب (npm run build)'
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'فشل بناء نسخة الويب.' }

    Write-Step '2/4  مزامنة Capacitor (npx cap sync android)'
    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'فشلت مزامنة Capacitor.' }

    Write-Step '3/4  بناء APK (gradlew assembleDebug)'
    Push-Location (Join-Path $root 'android')
    try {
        & .\gradlew.bat assembleDebug --no-daemon
        if ($LASTEXITCODE -ne 0) { throw 'فشل بناء Gradle.' }
    } finally {
        Pop-Location
    }

    $built = Join-Path $root 'android\app\build\outputs\apk\debug\app-debug.apk'
    if (-not (Test-Path $built)) { throw "لم يُنتج الملف المتوقّع: $built" }

    $outDir = Join-Path $root 'apk'
    New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    $out = Join-Path $outDir 'app-debug.apk'
    Copy-Item $built $out -Force

    $sizeMb = [math]::Round((Get-Item $out).Length / 1MB, 1)
    Write-Step '4/4  تم'
    Write-Host "الملف: $out  ($sizeMb ميجا)" -ForegroundColor Green
} finally {
    Pop-Location
}
