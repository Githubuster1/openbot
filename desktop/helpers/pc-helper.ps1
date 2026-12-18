# OpenBot PC helper: reads one JSON command per line on stdin, writes one JSON result per line.
# Mouse/keyboard via SendInput, UI element discovery via Windows UI Automation. Coordinates are physical pixels.
# Local mode (default): stdin/stdout. Remote mode: -HubUrl ws://host:47821 -Code CODE -Name "Sandbox" connects out to the OpenBot hub.
param([string]$HubUrl = '', [string]$Code = '', [string]$Name = '')
$ErrorActionPreference = 'Stop'
try { [Console]::InputEncoding = [Text.Encoding]::UTF8 } catch {}
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
public static class BL {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);

  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }
  [StructLayout(LayoutKind.Explicit)] public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; [FieldOffset(0)] public HARDWAREINPUT hi; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion U; }

  public static void Init() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch {} } }

  static void Send(INPUT i) { SendInput(1, new INPUT[] { i }, Marshal.SizeOf(typeof(INPUT))); }
  static void Mouse(uint flags, uint data) { INPUT i = new INPUT(); i.type = 0; i.U.mi.dwFlags = flags; i.U.mi.mouseData = data; Send(i); }
  static bool IsExtended(ushort vk) { return (vk >= 0x21 && vk <= 0x2E) || vk == 0x5B || vk == 0x5C || vk == 0x6F || vk == 0x90; }
  public static void Key(ushort vk, bool up) {
    INPUT i = new INPUT(); i.type = 1; i.U.ki.wVk = vk;
    i.U.ki.dwFlags = (uint)((up ? 2 : 0) | (IsExtended(vk) ? 1 : 0)); Send(i);
  }
  public static void Uni(char c) {
    INPUT d = new INPUT(); d.type = 1; d.U.ki.wScan = c; d.U.ki.dwFlags = 4; Send(d);
    INPUT u = new INPUT(); u.type = 1; u.U.ki.wScan = c; u.U.ki.dwFlags = 4 | 2; Send(u);
  }
  public static void TypeText(string s, int delayMs) {
    foreach (char c in s) {
      if (c == '\r') continue;
      if (c == '\n') { Key(0x0D, false); Key(0x0D, true); }
      else if (c == '\t') { Key(0x09, false); Key(0x09, true); }
      else Uni(c);
      if (delayMs > 0) Thread.Sleep(delayMs);
    }
  }
  public static void Combo(ushort[] mods, ushort key) {
    foreach (ushort m in mods) Key(m, false);
    if (key != 0) { Key(key, false); Thread.Sleep(15); Key(key, true); }
    Array.Reverse(mods); foreach (ushort m in mods) Key(m, true);
  }
  public static int[] Pos() { POINT p; GetCursorPos(out p); return new int[] { p.X, p.Y }; }
  public static void Click(int x, int y, string button, int count, bool restore) {
    POINT old; GetCursorPos(out old);
    SetCursorPos(x, y); Thread.Sleep(35);
    uint down = 0x0002, up = 0x0004;
    if (button == "right") { down = 0x0008; up = 0x0010; }
    if (button == "middle") { down = 0x0020; up = 0x0040; }
    for (int k = 0; k < count; k++) { Mouse(down, 0); Thread.Sleep(20); Mouse(up, 0); Thread.Sleep(70); }
    if (restore) { Thread.Sleep(40); SetCursorPos(old.X, old.Y); }
  }
  public static void Drag(int x1, int y1, int x2, int y2, bool restore) {
    POINT old; GetCursorPos(out old);
    SetCursorPos(x1, y1); Thread.Sleep(40); Mouse(0x0002, 0); Thread.Sleep(60);
    for (int s = 1; s <= 20; s++) { SetCursorPos(x1 + (x2 - x1) * s / 20, y1 + (y2 - y1) * s / 20); Thread.Sleep(12); }
    Thread.Sleep(50); Mouse(0x0004, 0);
    if (restore) { Thread.Sleep(40); SetCursorPos(old.X, old.Y); }
  }
  public static void Scroll(int x, int y, int amount, bool restore) {
    POINT old; GetCursorPos(out old);
    SetCursorPos(x, y); Thread.Sleep(30);
    Mouse(0x0800, unchecked((uint)(amount * 120)));
    if (restore) { Thread.Sleep(30); SetCursorPos(old.X, old.Y); }
  }
  public static string Title(IntPtr h) { StringBuilder sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
  public static bool Focus(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    Key(0x12, false); Key(0x12, true); // ALT tap unlocks SetForegroundWindow
    return SetForegroundWindow(h);
  }
}
"@
[BL]::Init()

$VK = @{
  'ctrl'=0x11;'control'=0x11;'shift'=0x10;'alt'=0x12;'win'=0x5B;'windows'=0x5B;'meta'=0x5B;'cmd'=0x5B;
  'enter'=0x0D;'return'=0x0D;'tab'=0x09;'esc'=0x1B;'escape'=0x1B;'backspace'=0x08;'delete'=0x2E;'del'=0x2E;'insert'=0x2D;
  'space'=0x20;'up'=0x26;'down'=0x28;'left'=0x25;'right'=0x27;'home'=0x24;'end'=0x23;'pageup'=0x21;'pagedown'=0x22;
  'capslock'=0x14;'printscreen'=0x2C;'menu'=0x5D;'volumeup'=0xAF;'volumedown'=0xAE;'mute'=0xAD;'playpause'=0xB3;'nexttrack'=0xB0;'prevtrack'=0xB1;
  '-'=0xBD;'='=0xBB;'['=0xDB;']'=0xDD;';'=0xBA;"'"=0xDE;','=0xBC;'.'=0xBE;'/'=0xBF;'\'=0xDC;'`'=0xC0
}
function Get-VK([string]$k) {
  $k = $k.ToLower().Trim()
  if ($VK.ContainsKey($k)) { return [uint16]$VK[$k] }
  if ($k -match '^f([0-9]{1,2})$') { return [uint16](0x6F + [int]$Matches[1]) }
  if ($k.Length -eq 1) {
    $c = [char]$k.ToUpper()
    if (($c -ge 'A' -and $c -le 'Z') -or ($c -ge '0' -and $c -le '9')) { return [uint16][int]$c }
  }
  throw "Unknown key '$k'"
}
function Dec([string]$b64) { if (-not $b64) { return '' }; return [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)) }

$Interesting = @('Button','SplitButton','Edit','Hyperlink','MenuItem','ListItem','TabItem','CheckBox','RadioButton','ComboBox','TreeItem','DataItem','Text','Document','Slider','Spinner','HeaderItem','ToolBar','Image')
function Get-Elements($max) {
  $h = [BL]::GetForegroundWindow()
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
  $A = [System.Windows.Automation.AutomationElement]
  $cr = New-Object System.Windows.Automation.CacheRequest
  foreach ($p in @($A::NameProperty, $A::ControlTypeProperty, $A::BoundingRectangleProperty, $A::IsOffscreenProperty, $A::IsEnabledProperty, $A::HelpTextProperty, $A::ValueProperty)) { try { $cr.Add($p) } catch {} }
  try { $cr.Add([System.Windows.Automation.ValuePattern]::ValueProperty) } catch {}
  $cr.AutomationElementMode = [System.Windows.Automation.AutomationElementMode]::None
  $list = New-Object System.Collections.Generic.List[object]
  $texts = 0
  $null = $cr.Push()
  try {
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Automation]::ControlViewCondition)
  } finally { $cr.Pop() }
  foreach ($e in $all) {
    if ($list.Count -ge $max) { break }
    try {
      $c = $e.Cached
      $type = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
      if ($Interesting -notcontains $type) { continue }
      if ($c.IsOffscreen) { continue }
      $r = $c.BoundingRectangle
      if ($r.IsEmpty -or [double]::IsInfinity($r.X) -or $r.Width -lt 3 -or $r.Height -lt 3) { continue }
      $name = [string]$c.Name
      if ($name.Length -gt 80) { $name = $name.Substring(0, 80) + '…' }
      if ($type -eq 'Text') { if (-not $name -or $texts -gt 40) { continue }; $texts++ }
      if (($type -eq 'Image' -or $type -eq 'ToolBar') -and -not $name) { continue }
      $val = ''
      try { $v = $e.GetCachedPropertyValue([System.Windows.Automation.ValuePattern]::ValueProperty); if ($v -is [string]) { $val = $v } } catch {}
      if ($val.Length -gt 60) { $val = $val.Substring(0, 60) + '…' }
      $list.Add(@{ type = $type; name = $name; value = $val; enabled = [bool]$c.IsEnabled; x = [int]$r.X; y = [int]$r.Y; w = [int]$r.Width; h = [int]$r.Height })
    } catch {}
  }
  return @{ window = [BL]::Title($h); elements = $list.ToArray() }
}

function Get-Windows {
  $A = [System.Windows.Automation.AutomationElement]
  $cr = New-Object System.Windows.Automation.CacheRequest
  $cr.Add($A::NameProperty); $cr.Add($A::NativeWindowHandleProperty)
  $cr.AutomationElementMode = [System.Windows.Automation.AutomationElementMode]::None
  $null = $cr.Push()
  try { $wins = $A::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition) } finally { $cr.Pop() }
  $list = New-Object System.Collections.Generic.List[object]
  foreach ($w in $wins) { $n = [string]$w.Cached.Name; if ($n) { $list.Add(@{ title = $n; handle = [int64]$w.Cached.NativeWindowHandle }) } }
  return @{ windows = $list.ToArray(); active = [BL]::Title([BL]::GetForegroundWindow()) }
}

function Invoke-Cmd($c) {
  $restore = $true; if ($c.PSObject.Properties['restore']) { $restore = [bool]$c.restore }
  switch ($c.cmd) {
    'ping' { return @{ pong = $true; w = [BL]::GetSystemMetrics(0); h = [BL]::GetSystemMetrics(1) } }
    'pos' { $p = [BL]::Pos(); return @{ x = $p[0]; y = $p[1] } }
    'move' { [BL]::SetCursorPos([int]$c.x, [int]$c.y) | Out-Null; return @{ ok = $true } }
    'click' { $n = 1; if ($c.count) { $n = [int]$c.count }; $b = 'left'; if ($c.button) { $b = [string]$c.button }; [BL]::Click([int]$c.x, [int]$c.y, $b, $n, $restore); return @{ ok = $true } }
    'drag' { [BL]::Drag([int]$c.x, [int]$c.y, [int]$c.x2, [int]$c.y2, $restore); return @{ ok = $true } }
    'scroll' { [BL]::Scroll([int]$c.x, [int]$c.y, [int]$c.amount, $restore); return @{ ok = $true } }
    'type' { $d = 4; if ($c.delay -ne $null) { $d = [int]$c.delay }; [BL]::TypeText((Dec $c.b64), $d); return @{ ok = $true } }
    'keys' {
      $parts = @(([string]$c.combo) -split '\+' | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
      if ($parts.Count -eq 0) { throw 'Empty key combo' }
      $mods = New-Object System.Collections.Generic.List[uint16]
      $key = [uint16]0
      foreach ($p in $parts) {
        $vk = Get-VK $p
        if (@(0x11,0x10,0x12,0x5B) -contains $vk -and $p -ne $parts[-1]) { $mods.Add($vk) } else { $key = $vk }
      }
      $times = 1; if ($c.times) { $times = [Math]::Min(50, [int]$c.times) }
      for ($i = 0; $i -lt $times; $i++) { [BL]::Combo($mods.ToArray(), $key); Start-Sleep -Milliseconds 40 }
      return @{ ok = $true }
    }
    'elements' { $m = 160; if ($c.max) { $m = [int]$c.max }; return (Get-Elements $m) }
    'windows' { return (Get-Windows) }
    'focus' {
      $t = (Dec $c.b64).ToLower()
      $ws = (Get-Windows).windows
      $hit = $ws | Where-Object { $_.title.ToLower() -eq $t } | Select-Object -First 1
      if (-not $hit) { $hit = $ws | Where-Object { $_.title.ToLower().Contains($t) } | Select-Object -First 1 }
      if (-not $hit) { throw "No window matching '$t'" }
      $ok = [BL]::Focus([IntPtr]$hit.handle)
      return @{ ok = $ok; title = $hit.title }
    }
    'active' { return @{ title = [BL]::Title([BL]::GetForegroundWindow()) } }
    'shot' {
      $W = [BL]::GetSystemMetrics(0); $Hh = [BL]::GetSystemMetrics(1)
      $bmp = New-Object System.Drawing.Bitmap $W, $Hh
      $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen(0, 0, 0, 0, $bmp.Size); $g.Dispose()
      $max = 1280; if ($c.max) { $max = [int]$c.max }
      $scale = [Math]::Min(1.0, $max / $W); $tw = [int]($W * $scale); $th = [int]($Hh * $scale)
      $small = New-Object System.Drawing.Bitmap $tw, $th
      $g2 = [System.Drawing.Graphics]::FromImage($small); $g2.InterpolationMode = 'HighQualityBilinear'; $g2.DrawImage($bmp, 0, 0, $tw, $th); $g2.Dispose(); $bmp.Dispose()
      $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
      $ep = New-Object System.Drawing.Imaging.EncoderParameters 1
      $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([int64]70)
      $ms = New-Object System.IO.MemoryStream; $small.Save($ms, $codec, $ep); $small.Dispose()
      return @{ jpeg = [Convert]::ToBase64String($ms.ToArray()); w = $tw; h = $th; physW = $W; physH = $Hh }
    }
    'open' { $t = Dec $c.b64; try { Start-Process $t; return @{ ok = $true } } catch { return @{ ok = $false; error = $_.Exception.Message } } }
    'run' {
      $cmdText = Dec $c.b64
      $out = & powershell.exe -NoProfile -NonInteractive -Command $cmdText 2>&1 | Out-String
      if ($out.Length -gt 20000) { $out = $out.Substring($out.Length - 20000) }
      return @{ exitCode = $LASTEXITCODE; stdout = $out }
    }
    default { throw "Unknown command $($c.cmd)" }
  }
}

function Esc([string]$s) { return [regex]::Replace($s, '[^\x00-\x7F]', { param($m) '\u{0:x4}' -f [int][char]$m.Value }) }

function Handle([string]$line) {
  $id = $null
  try {
    $cmd = $line | ConvertFrom-Json
    $id = $cmd.id
    $res = Invoke-Cmd $cmd
    $out = @{ id = $id; ok = $true; result = $res }
  } catch {
    $out = @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
  return (Esc ($out | ConvertTo-Json -Compress -Depth 6))
}

if ($HubUrl) {
  # ---- remote mode: this machine (VM / Windows Sandbox / another PC) is driven by the hub ----
  if (-not $Name) { $Name = $env:COMPUTERNAME }
  if ($HubUrl -eq 'auto') {
    $gw = (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1).NextHop
    if (-not $gw) { $gw = '10.0.2.2' }
    $HubUrl = "ws://$($gw):47821"
  }
  $uri = [Uri]("$HubUrl/computer?code=$([Uri]::EscapeDataString($Code))&name=$([Uri]::EscapeDataString($Name))")
  while ($true) {
    $ws = New-Object System.Net.WebSockets.ClientWebSocket
    try {
      Write-Host "Connecting to $HubUrl as '$Name'..."
      $ws.ConnectAsync($uri, [Threading.CancellationToken]::None).Wait()
      Write-Host 'Connected. OpenBot can now use this computer. Close this window to disconnect.'
      $buf = New-Object byte[] 65536
      while ($ws.State -eq 'Open') {
        $ms = New-Object System.IO.MemoryStream
        do {
          $seg = New-Object System.ArraySegment[byte] -ArgumentList @(, $buf)
          $r = $ws.ReceiveAsync($seg, [Threading.CancellationToken]::None).Result
          if ($r.MessageType -eq 'Close') { break }
          $ms.Write($buf, 0, $r.Count)
        } while (-not $r.EndOfMessage)
        if ($r.MessageType -eq 'Close') { break }
        $line = [Text.Encoding]::UTF8.GetString($ms.ToArray())
        $reply = Handle $line
        $bytes = [Text.Encoding]::UTF8.GetBytes($reply)
        $ws.SendAsync((New-Object System.ArraySegment[byte] -ArgumentList @(, $bytes)), 'Text', $true, [Threading.CancellationToken]::None).Wait()
      }
    } catch { Write-Host "Disconnected: $($_.Exception.InnerException.Message) $($_.Exception.Message)" }
    try { $ws.Dispose() } catch {}
    Start-Sleep -Seconds 3
  }
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if (-not $line.Trim()) { continue }
  [Console]::Out.WriteLine((Handle $line))
  [Console]::Out.Flush()
}
