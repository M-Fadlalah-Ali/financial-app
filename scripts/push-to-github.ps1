#requires -version 5.1
<#
    يرفع المشروع إلى GitHub عبر REST API بلا الحاجة إلى تثبيت Git.

    المتطلبات:
      1) حساب GitHub.
      2) رمز وصول شخصي (Personal Access Token) بصلاحيات:
           - repo        (لإنشاء المستودع ورفع الملفات)
           - workflow    (لرفع ملف .github/workflows/android.yml)
         المسار: GitHub ← Settings ← Developer settings ← Personal access tokens
                 ← Tokens (classic) ← Generate new token (classic)

    مثال:
        powershell -ExecutionPolicy Bypass -File scripts\push-to-github.ps1 -Repo financial-app

    سيطبع السكربت رابط المستودع في النهاية. بعد الرفع يبدأ بناء APK تلقائياً
    (تبويب Actions)، ثم يُنزَّل من قسم Artifacts في صفحة التشغيل.
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Repo,
    [string]$Owner,
    [string]$Token = $env:GITHUB_TOKEN,
    [switch]$Public,
    [string]$Branch = 'main',
    [string]$Message = 'تهيئة المشروع: PWA + Capacitor'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path $PSScriptRoot -Parent
$api = 'https://api.github.com'

# إظهار الرسائل العربية كما هي في الكونسول (يتجاهَل الخطأ في البيئات بلا كونسول).
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }

# ضمان TLS 1.2 (يقبله GitHub، ويقوّي التوافق على .NET الأقدم).
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

if (-not $Token) {
    Write-Host 'مطلوب رمز وصول: مرّر -Token أو اضبط المتغيّر GITHUB_TOKEN.' -ForegroundColor Yellow
    exit 1
}

$headers = @{
    Authorization          = "Bearer $Token"
    Accept                 = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
    'User-Agent'           = 'financial-app-push-script'
}

function Invoke-GitHub {
    param(
        [string]$Method,
        [string]$Path,
        $Body
    )

    # إعادة محاولة عند حدّ المعدل (403/429) أو أخطاء الخادم (5xx)، مع احترام Retry-After.
    $maxAttempts = 5
    $attempt = 0
    while ($true) {
        $attempt++
        $params = @{ Method = $Method; Uri = "$api$Path"; Headers = $headers }
        if ($null -ne $Body) {
            # نُرسل الجسم كبايتات UTF-8 صريحة، لأن PowerShell 5.1 يرسل النصوص
            # بترميز النظام (Latin-1) وتتلف أسماء الملفات العربية.
            $json = $Body | ConvertTo-Json -Depth 12 -Compress
            $params.Body = [System.Text.Encoding]::UTF8.GetBytes($json)
            $params.ContentType = 'application/json; charset=utf-8'
        }
        try {
            return Invoke-RestMethod @params
        } catch {
            $response = $_.Exception.Response
            $code = 0
            if ($response) { $code = [int]$response.StatusCode }
            $retryable = ($code -eq 429) -or ($code -ge 500 -and $code -le 599) -or `
                         ($code -eq 403)  # يشمل حدّ المعدل الثانوي؛ خطأ الصلاحيات يتكرّر خمس مرات ثم يقف — مقبول
            if ($retryable -and $attempt -le $maxAttempts) {
                $delay = [Math]::Min([int][Math]::Pow(2, $attempt), 60)
                if ($response) {
                    try {
                        $retryAfter = $response.Headers['Retry-After']
                        if ($retryAfter) { $delay = [Math]::Max($delay, [int]$retryAfter) }
                    } catch { }
                }
                Write-Host "    خطأ $code في $Path — المحاولة $attempt من $maxAttempts بعد $delay ثانية..." -ForegroundColor Yellow
                Start-Sleep -Seconds $delay
                continue
            }
            throw
        }
    }
}

# ------------------------------------------------------------------ المالك ----
if (-not $Owner) {
    $Owner = (Invoke-GitHub -Method GET -Path '/user').login
    Write-Host "المالك: $Owner"
}

# --------------------------------------------------------------- المستودع ----
$exists = $true
try {
    Invoke-GitHub -Method GET -Path "/repos/$Owner/$Repo" | Out-Null
} catch {
    $exists = $false
}

if (-not $exists) {
    Write-Host "إنشاء المستودع $Owner/$Repo ..."
    Invoke-GitHub -Method POST -Path '/user/repos' -Body @{
        name    = $Repo
        private = -not $Public
        description = 'تطبيق إدارة الأموال الشخصية (PWA + Capacitor)'
    } | Out-Null
}

# ------------------------------------------------- الإيداع الأول (مستودع فارغ) ----
# GitHub يرفض إنشاء blobs في مستودع بلا أي مرجع ويعيد الخطأ
# 409 "Git Repository is empty"، لذا نُنشئ إيداعاً أولياً عبر Contents API
# ثم نبني الشجرة الحقيقية فوقه كإيداع تالٍ.
$parents = @()
try {
    $current = Invoke-GitHub -Method GET -Path "/repos/$Owner/$Repo/git/ref/heads/$Branch"
    $parents = @($current.object.sha)
} catch {
    Write-Host "الفرع $Branch غير موجود بعد."
}

if ($parents.Count -eq 0) {
    $seedPath = Join-Path $root '.gitattributes'
    if (-not (Test-Path $seedPath)) {
        throw 'لم يُعثر على الملف .gitattributes اللازم لتهيئة المستودع الفارغ.'
    }

    Write-Host 'تهيئة المستودع بإيداع أوّل...'
    $seedCommit = Invoke-GitHub -Method PUT -Path "/repos/$Owner/$Repo/contents/.gitattributes" -Body @{
        message = $Message
        content = [Convert]::ToBase64String([IO.File]::ReadAllBytes($seedPath))
        branch  = $Branch
    }
    $parents = @($seedCommit.commit.sha)
    Write-Host "    الإيداع الأوّل: $($parents[0])"
}

# ------------------------------------------------------------------ الملفات ----
$excludeDirs = @('node_modules', 'dist', 'dist-probe', 'apk', '.git', 'probe', '.gradle', '.idea')

# أنماط مسارات (نسبةً إلى جذر المشروع) تُولَّد آلياً ولا تُرفع.
$excludePatterns = @(
    '^android/capacitor-cordova-android-plugins/',
    '^android/app/src/main/assets/',
    '^android/app/src/main/res/xml/config\.xml$',
    '^android/local\.properties$'
)

# أسماء ملفات تُستثنى دائماً: أدوات البناء الملغومة (build.log عبر النمط *.log بالأسفل)
# وملاحظات صاحب المشروع الشخصية وسجلّ الجلسة — لا تُرفع إلى المستودع مطلقاً.
$excludeFileNames = @(
    'vetbuild.log',
    'build.log',
    'ملاحظاتي.txt',
    'نتيجة المحادثة مع opencode بعد الانتهاء'
)

$files = Get-ChildItem -Path $root -Recurse -File | Where-Object {
    $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
    $parts = $rel -split '/'
    $skip = $false
    foreach ($part in $parts) {
        if ($excludeDirs -contains $part) { $skip = $true }
        if ($part -eq 'build' -and $parts[0] -eq 'android') { $skip = $true }
    }
    foreach ($pattern in $excludePatterns) {
        if ($rel -match $pattern) { $skip = $true }
    }
    if ($excludeFileNames -contains $_.Name) { $skip = $true }
    if ($_.Name -like '*.tsbuildinfo') { $skip = $true }
    if ($_.Name -like '*.log') { $skip = $true }
    if ($_.Name -like '*.keystore' -or $_.Name -like '*.jks') { $skip = $true }
    if ($_.Name -like '*.apk' -or $_.Name -like '*.aab') { $skip = $true }
    -not $skip
}

Write-Host "عدد الملفات: $($files.Count)"

# رفع كل ملف كـ blob ثم بناء شجرة واحدة
$tree = @()
$i = 0
foreach ($file in $files) {
    $i++
    $rel = $file.FullName.Substring($root.Length + 1).Replace('\', '/')
    Write-Progress -Activity 'رفع الملفات' -Status $rel -PercentComplete (100 * $i / $files.Count)

    $bytes = [System.IO.File]::ReadAllBytes($file.FullName)
    $sha = (Invoke-GitHub -Method POST -Path "/repos/$Owner/$Repo/git/blobs" -Body @{
        content  = [Convert]::ToBase64String($bytes)
        encoding = 'base64'
    }).sha

    $tree += @{
        path = $rel
        mode = if ($file.Name -eq 'gradlew') { '100755' } else { '100644' }
        type = 'blob'
        sha  = $sha
    }
}
Write-Progress -Activity 'رفع الملفات' -Completed

Write-Host 'بناء الشجرة...'
$treeSha = (Invoke-GitHub -Method POST -Path "/repos/$Owner/$Repo/git/trees" -Body @{ tree = $tree }).sha

# ------------------------------------------------------------------ الإيداع ----
# الإيداع الأوّل مضمون الوجود (أُنشئ أعلاه عند الحاجة)، فالمرجع موجود دائماً.
$commitBody = @{ message = $Message; tree = $treeSha; parents = $parents }
$commitSha = (Invoke-GitHub -Method POST -Path "/repos/$Owner/$Repo/git/commits" -Body $commitBody).sha

Invoke-GitHub -Method PATCH -Path "/repos/$Owner/$Repo/git/refs/heads/$Branch" -Body @{
    sha   = $commitSha
    force = $false
} | Out-Null

Write-Host ''
Write-Host "تم الرفع: https://github.com/$Owner/$Repo" -ForegroundColor Green
Write-Host "صفحة البناء: https://github.com/$Owner/$Repo/actions" -ForegroundColor Green
