#requires -version 5.1
<#
    يُنزّل متطلبات بناء APK على Windows بلا صلاحيات مدير:
      - JDK 21 (Eclipse Temurin)        ~200 ميجا
      - Android Command-line Tools      ~150 ميجا
      - platform-tools + Platform 36 + Build-Tools 36   ~130 ميجا
    الإجمالي ~480 ميجا (إضافة إلى تنزيل Gradle عند أول بناء ~130 ميجا).

    كل شيء يُثبَّت داخل مجلد المستخدم، ولا يُعدَّل PATH ولا متغيّرات النظام.
    سكربت build-apk.ps1 يكتشف المسارات بنفسه.

    مثال:
        powershell -ExecutionPolicy Bypass -File scripts\install-android-tools.ps1
#>

[CmdletBinding()]
param(
    [string]$SdkRoot = (Join-Path $env:LOCALAPPDATA 'Android\Sdk'),
    [string]$JdkRoot = (Join-Path $env:LOCALAPPDATA 'Android\jdk'),
    [string]$Platform = 'android-36',
    [string]$BuildTools = '36.0.0'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # يُسرّع التنزيل كثيراً في PS 5.1

# إظهار الرسائل العربية كما هي في الكونسول (يتجاهَل الخطأ في البيئات بلا كونسول).
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }

function Write-Step([string]$text) {
    Write-Host ''
    Write-Host "==> $text" -ForegroundColor Cyan
}

function Invoke-Download([string]$uri, [string]$outFile) {
    Write-Host "    تنزيل: $uri"
    Invoke-WebRequest -Uri $uri -OutFile $outFile -UseBasicParsing
    $sizeMb = [math]::Round((Get-Item $outFile).Length / 1MB, 1)
    Write-Host "    تم ($sizeMb ميجا)"
}

# ---------------------------------------------------------------- JDK 21 ----
Write-Step 'Java JDK 21'

# يُختار فقط JDK بمستوى 21 أو أحدث (Capacitor 8 يستهدف Java 21).
function Get-JavaMajor([string]$home) {
    $release = Join-Path $home 'release'
    if (Test-Path $release) {
        $match = Select-String -Path $release -Pattern '^JAVA_VERSION="(\d+)' |
            Select-Object -First 1
        if ($match) { return [int]$match.Matches[0].Groups[1].Value }
    }
    return 0
}

$javaHome = $null
if (Test-Path $JdkRoot) {
    $javaHome = Get-ChildItem $JdkRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName 'bin\javac.exe') } |
        Where-Object { (Get-JavaMajor $_.FullName) -ge 21 } |
        Sort-Object Name -Descending |
        Select-Object -First 1 |
        ForEach-Object { $_.FullName }
}

if ($javaHome) {
    Write-Host "    موجود مسبقاً: $javaHome (Java $(Get-JavaMajor $javaHome))"
} else {
    $tmp = Join-Path $env:TEMP ('jdk21-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp -Force | Out-Null
    $zip = Join-Path $tmp 'jdk21.zip'
    Invoke-Download 'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse' $zip

    Write-Host '    فكّ الضغط...'
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $inner = Get-ChildItem $tmp -Directory | Where-Object { $_.Name -like 'jdk-*' } | Select-Object -First 1
    if (-not $inner) { throw 'تعذّر العثور على مجلد JDK بعد فكّ الضغط.' }

    New-Item -ItemType Directory -Path $JdkRoot -Force | Out-Null
    $target = Join-Path $JdkRoot $inner.Name
    if (Test-Path $target) { Remove-Item $target -Recurse -Force }
    Move-Item $inner.FullName $target
    Remove-Item $tmp -Recurse -Force
    $javaHome = $target
    Write-Host "    ثُبّت في: $javaHome"
}

# -------------------------------------------------------- cmdline-tools ----
Write-Step 'Android Command-line Tools'
$sdkManager = Join-Path $SdkRoot 'cmdline-tools\latest\bin\sdkmanager.bat'

if (Test-Path $sdkManager) {
    Write-Host "    موجود مسبقاً: $sdkManager"
} else {
    $tmp = Join-Path $env:TEMP ('cmdtools-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp -Force | Out-Null

    Write-Host '    البحث عن أحدث إصدار من مستودع Google...'
    $repoXml = Join-Path $tmp 'repository2-3.xml'
    Invoke-Download 'https://dl.google.com/android/repository/repository2-3.xml' $repoXml

    $xml = [xml](Get-Content $repoXml -Raw)
    $package = $xml.sdkRepository.remotePackage |
        Where-Object { $_.path -eq 'cmdline-tools;latest' } | Select-Object -First 1
    $archive = $package.archives.archive |
        Where-Object { $_.hostOs -eq 'windows' } | Select-Object -First 1

    $url = $archive.complete.url
    $checksum = $archive.complete.sha1
    if (-not $url) { throw 'تعذّر إيجاد رابط cmdline-tools في مستودع Google.' }

    $zip = Join-Path $tmp 'cmdtools.zip'
    Invoke-Download $url $zip

    if ($checksum) {
        $actual = (Get-FileHash $zip -Algorithm SHA1).Hash.ToLower()
        if ($actual -ne $checksum.ToLower()) { throw 'فشل التحقق من بصمة الملف (SHA1).' }
        Write-Host '    بصمة SHA1 مطابقة.'
    }

    Write-Host '    فكّ الضغط...'
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    New-Item -ItemType Directory -Path (Split-Path $sdkManager) -Force | Out-Null
    $extracted = Join-Path $tmp 'cmdline-tools'
    if (-not (Test-Path $extracted)) { throw 'بنية ملف cmdline-tools غير متوقّعة.' }
    Move-Item $extracted (Join-Path $SdkRoot 'cmdline-tools\latest')
    Remove-Item $tmp -Recurse -Force
    Write-Host "    ثُبّت في: $sdkManager"
}

# ------------------------------------------------------------- حِزم SDK ----
Write-Step 'Platform 36 و Build-Tools 36 و platform-tools'
$env:JAVA_HOME = $javaHome
$packages = @('platform-tools', "platforms;$Platform", "build-tools;$BuildTools")

# قبول التراخيص (يتطلب إدخال y متكرراً)
$answers = ("y`n" * 40)
$answers | & $sdkManager --sdk_root="$SdkRoot" --licenses | Out-Null

& $sdkManager --sdk_root="$SdkRoot" @packages

Write-Step 'تم'
Write-Host "JAVA_HOME    = $javaHome"
Write-Host "ANDROID_HOME = $SdkRoot"
Write-Host ''
Write-Host 'الخطوة التالية:'
Write-Host '    powershell -ExecutionPolicy Bypass -File scripts\build-apk.ps1'
Write-Host ''
