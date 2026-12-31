# Sends one playback command to Spotify through Windows media controls.
# Falls back to Windows media keys when no media session is open.
param([string]$Action = 'toggle')

$done = $false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
  }
  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  if ($mgr) {
    $sessions = $mgr.GetSessions()
    $target = $null
    foreach ($s in $sessions) {
      if ([string]$s.SourceAppUserModelId -match '(?i)spotify') { $target = $s; break }
    }
    if (-not $target -and $sessions -and @($sessions).Count -gt 0) { $target = @($sessions)[0] }
    if ($target) {
      if ($Action -eq 'toggle') {
        [void](Await ($target.TryTogglePlayPauseAsync()) ([bool]))
        $done = $true
      } elseif ($Action -eq 'next') {
        [void](Await ($target.TrySkipNextAsync()) ([bool]))
        $done = $true
      } elseif ($Action -eq 'prev') {
        [void](Await ($target.TrySkipPreviousAsync()) ([bool]))
        $done = $true
      }
    }
  }
} catch {}

if (-not $done) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KnarKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
  $vk = 0xB3
  if ($Action -eq 'next') { $vk = 0xB0 }
  elseif ($Action -eq 'prev') { $vk = 0xB1 }
  [KnarKey]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 40
  [KnarKey]::keybd_event([byte]$vk, 0, 2, [UIntPtr]::Zero)
}
