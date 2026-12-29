# Only run on a disposable Windows test VM with an interactive desktop.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$release = 'https://github.com/cderinbogaz/zeitpal/releases/download/desktop-v0.2.0'
$expected = 'CFDED1ABE2948B6D69F104B655931C498CC79E9AB68FFC898ABF25458466706F'
$work = Join-Path $env:TEMP ("ZeitPal-pilot-" + [guid]::NewGuid())
$installer = Join-Path $work 'setup.exe'
$install = Join-Path $work 'app'
$exe = Join-Path $install 'zeitpal.exe'
$uninstaller = Join-Path $install 'uninstall.exe'
if ((Get-Process zeitpal -ErrorAction SilentlyContinue) -or
    (Test-Path "$env:LOCALAPPDATA\ZeitPal") -or
    (Test-Path "$env:APPDATA\com.zeitpal.desktop")) {
  throw 'Use a clean Windows test account.'
}
Write-Host ([Environment]::OSVersion.VersionString)
New-Item -ItemType Directory -Path $work | Out-Null
Invoke-WebRequest "$release/ZeitPal-Windows-x64.exe" -OutFile $installer -UseBasicParsing
if ((Get-FileHash $installer -Algorithm SHA256).Hash -ne $expected) { throw 'Unexpected installer hash' }
Write-Host 'Published Windows installer hash verified'
function Invoke-Setup([string]$Path, [string]$Arguments) {
  $setup = Start-Process $Path -ArgumentList $Arguments -PassThru
  if (!$setup.WaitForExit(90000)) { throw 'Setup did not finish' }
  if ($setup.ExitCode -ne 0) { throw "Setup exited with $($setup.ExitCode)" }
}
function Test-Splash([switch]$BeginLogin) {
  $process = Start-Process $exe -PassThru
  try {
    for ($i=0; $i -lt 45; $i++) {
      Start-Sleep -Seconds 1
      $process.Refresh()
      if ($process.HasExited) { throw "ZeitPal exited early with $($process.ExitCode)" }
      if (!$process.MainWindowHandle) { continue }
      $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
      $nodes = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
        [System.Windows.Automation.Condition]::TrueCondition)
      $names = @($nodes | ForEach-Object { $_.Current.Name })
      if ($names -contains 'Sign in & start tracking' -and $names -contains 'Connect your work account') {
        if ($names -contains 'Pause' -or $names -contains 'Stop') { throw 'Unexpected recording controls before sign-in' }
        Write-Host "Verified sign-in screen in native window. Title = $($window.Current.Name)"
        if ($BeginLogin) {
          $button = $nodes | Where-Object {
            $_.Current.Name -eq 'Sign in & start tracking' -and
            $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button
          } | Select-Object -First 1
          if (!$button.Current.IsEnabled) { continue }
          $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
          for ($attempt=0; $attempt -lt 10; $attempt++) {
            Start-Sleep -Seconds 1
            $elements = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,
              [System.Windows.Automation.Condition]::TrueCondition)
            $waiting = $elements | Where-Object { $_.Current.Name -like 'Finish signing in through your browser*' }
            if ($waiting -and (Get-NetTCPConnection -State Listen -OwningProcess $process.Id -LocalAddress '127.0.0.1' -ErrorAction SilentlyContinue)) {
              Write-Host 'Desktop sign-in started and the local callback is listening'
              return
            }
          }
          throw 'Desktop sign-in did not reach the browser handoff'
        }
        return
      }
    }
    throw "Sign-in screen unavailable. Window title = $($process.MainWindowTitle). Accessible elements = $($names.Count)"
  } finally {
    if (!$process.HasExited) {
      $null = $process.CloseMainWindow()
      if (!$process.WaitForExit(8000)) { $process.Kill(); throw 'ZeitPal did not close cleanly' }
    }
  }
}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
try {
  Invoke-Setup $installer "/S /D=$install"
  if (!(Test-Path $exe)) { throw 'App executable missing' }
  Write-Host "Installed ZeitPal $((Get-Item $exe).VersionInfo.ProductVersion)"
  Test-Splash -BeginLogin
  Test-Splash
  Write-Host 'Relaunch passed'
} finally {
  if (Test-Path $uninstaller) {
    Invoke-Setup $uninstaller '/S'
    for ($i=0; $i -lt 15 -and (Test-Path $exe); $i++) { Start-Sleep -Seconds 1 }
  }
  if (Test-Path $exe) { throw 'App executable still present after uninstall' }
}
Write-Host 'Uninstall passed'
