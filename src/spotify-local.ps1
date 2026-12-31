# Prints one JSON line every ~650 ms with what Spotify is playing, using Windows media controls.
# No Spotify API key and no Premium are needed.
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

$mgr = $null
try {
  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { $mgr = $null }

while ($true) {
  $out = @{ found = $false }
  try {
    if ($mgr) {
      $sessions = $mgr.GetSessions()
      $target = $null
      foreach ($s in $sessions) {
        if ([string]$s.SourceAppUserModelId -match '(?i)spotify') { $target = $s; break }
      }
      if (-not $target -and $sessions -and @($sessions).Count -gt 0) { $target = @($sessions)[0] }
      if ($target) {
        $p = Await ($target.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalMediaTransportControlsSessionMediaProperties])
        $info = $target.GetPlaybackInfo()
        $status = [string]$info.PlaybackStatus
        $out = @{
          found = $true
          title = [string]$p.Title
          artist = [string]$p.Artist
          album = [string]$p.AlbumTitle
          status = $status
          playing = ($status -eq 'Playing')
          app = [string]$target.SourceAppUserModelId
        }
      }
    }
  } catch { $out = @{ found = $false } }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 650
}
