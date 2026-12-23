# Zero-dependency Windows Local Print Agent for Vadhiv POS
# Automatically detects the connected USB/POS thermal printer (e.g., RP326-POS80, POS-58, Epson TM, etc.)
# and receives POST http://127.0.0.1:9100/print with JSON { "type": "...", "rawBase64": "..." }.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\scripts\windows-print-agent.ps1
#   (Optional) -PrinterName "Exact Printer Name" -Port 9100

param(
    [string]$PrinterName = "",
    [int]$Port = 9100,
    [string[]]$AllowedOrigins = @(
        "http://localhost:4200",
        "http://127.0.0.1:4200",
        "https://localhost",
        "capacitor://localhost",
        "https://vadiv.vercel.app"
    ),
    [string]$AuthToken = ""
)

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class RawPrinterHelper {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public class DOCINFOA {
        [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
    }

    [DllImport("winspool.drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true)]
    public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);

    [DllImport("winspool.drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true)]
    public static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);

    [DllImport("winspool.drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true)]
    public static extern bool WritePrinter(IntPtr hPrinter, byte[] pBytes, int dwCount, out int dwWritten);

    public static bool SendBytesToPrinter(string printerName, byte[] bytes, string docName) {
        IntPtr hPrinter = IntPtr.Zero;
        DOCINFOA di = new DOCINFOA { pDocName = docName, pDataType = "RAW" };
        if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) return false;
        try {
            if (!StartDocPrinter(hPrinter, 1, di)) return false;
            try {
                if (!StartPagePrinter(hPrinter)) return false;
                try {
                    int written = 0;
                    return WritePrinter(hPrinter, bytes, bytes.Length, out written) && written == bytes.Length;
                } finally {
                    EndPagePrinter(hPrinter);
                }
            } finally {
                EndDocPrinter(hPrinter);
            }
        } finally {
            ClosePrinter(hPrinter);
        }
    }
}
"@

function Resolve-ThermalPrinter {
    param([string]$PreferredName = "")

    if ($PreferredName) { return $PreferredName }

    $virtualPattern = '^(Microsoft Print to PDF|Microsoft XPS Document Writer|OneNote|Fax|Send To OneNote|Adobe PDF|Foxit)'
    $posPattern = 'RP326|POS[-_ ]?(58|80)|THERMAL|RECEIPT|XPRINTER|TM[-_ ]?(T|M|U)|TVS|BIXOLON|STAR|58MM|80MM|ESC.?POS'

    try {
        $printers = @(Get-Printer -ErrorAction Stop)
        if ($printers.Count -gt 0) {
            # 1. Exact/partial POS or thermal printer name
            $match = $printers | Where-Object { $_.Name -match $posPattern } | Select-Object -First 1
            if ($match) { return $match.Name }

            # 2. Any USB-connected non-virtual printer
            $match = $printers | Where-Object { $_.PortName -match '^USB' -and $_.Name -notmatch $virtualPattern } | Select-Object -First 1
            if ($match) { return $match.Name }

            # 3. Any non-virtual printer
            $match = $printers | Where-Object { $_.Name -notmatch $virtualPattern } | Select-Object -First 1
            if ($match) { return $match.Name }

            return $printers[0].Name
        }
    } catch {
        # Fallback to .NET PrinterSettings if CIM/Get-Printer is unavailable
    }

    try {
        Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
        $names = @([System.Drawing.Printing.PrinterSettings]::InstalledPrinters)
        if ($names.Count -gt 0) {
            $match = $names | Where-Object { $_ -match $posPattern } | Select-Object -First 1
            if ($match) { return $match }

            $defaultSettings = New-Object System.Drawing.Printing.PrinterSettings
            if ($defaultSettings.IsValid -and $defaultSettings.PrinterName -notmatch $virtualPattern) {
                return $defaultSettings.PrinterName
            }

            $match = $names | Where-Object { $_ -notmatch $virtualPattern } | Select-Object -First 1
            if ($match) { return $match }

            return $names[0]
        }
    } catch {}

    return ""
}

$explicitPrinter = $PrinterName
$activePrinter = Resolve-ThermalPrinter -PreferredName $explicitPrinter

$prefix = "http://127.0.0.1:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()

if ($activePrinter) {
    Write-Host "Vadhiv POS Print Agent listening on ${prefix}print -> Auto-detected Printer: $activePrinter" -ForegroundColor Green
} else {
    Write-Host "Vadhiv POS Print Agent listening on ${prefix}print -> No printer detected yet (will auto-detect on print)" -ForegroundColor Yellow
}
Write-Host "Keep this window open while printing from Chrome/Edge. Press Ctrl+C to stop." -ForegroundColor DarkGray

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $req = $context.Request
        $res = $context.Response

        $origin = $req.Headers["Origin"]
        if ($origin -and ($AllowedOrigins -contains $origin)) {
            $res.Headers.Add("Access-Control-Allow-Origin", $origin)
            $res.Headers.Add("Vary", "Origin")
        }
        $res.Headers.Add("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type, X-Print-Token")
        $res.Headers.Add("Access-Control-Allow-Private-Network", "true")

        if ($req.HttpMethod -eq "OPTIONS") {
            if ($origin -and -not ($AllowedOrigins -contains $origin)) {
                $res.StatusCode = 403
            } else {
                $res.StatusCode = 204
            }
            $res.Close()
            continue
        }

        if ($origin -and -not ($AllowedOrigins -contains $origin)) {
            $body = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $false; error = "Origin not allowed" } | ConvertTo-Json -Compress))
            $res.ContentType = "application/json"
            $res.StatusCode = 403
            $res.OutputStream.Write($body, 0, $body.Length)
            $res.Close()
            continue
        }

        if ($AuthToken -and ($req.Headers["X-Print-Token"] -ne $AuthToken)) {
            $body = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $false; error = "Unauthorized" } | ConvertTo-Json -Compress))
            $res.ContentType = "application/json"
            $res.StatusCode = 401
            $res.OutputStream.Write($body, 0, $body.Length)
            $res.Close()
            continue
        }

        if ($req.HttpMethod -eq "GET" -and $req.Url.AbsolutePath -eq "/health") {
            $detected = Resolve-ThermalPrinter -PreferredName $explicitPrinter
            if ($detected) { $activePrinter = $detected }
            $body = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $true; printer = $activePrinter } | ConvertTo-Json -Compress))
            $res.ContentType = "application/json"
            $res.StatusCode = 200
            $res.OutputStream.Write($body, 0, $body.Length)
            $res.Close()
            continue
        }

        if ($req.HttpMethod -eq "POST" -and $req.Url.AbsolutePath -eq "/print") {
            try {
                $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
                $rawJson = $reader.ReadToEnd()
                $payload = $rawJson | ConvertFrom-Json
                $bytes = [Convert]::FromBase64String([string]$payload.rawBase64)
                $docName = if ($payload.type) { "VadhivPOS-$($payload.type)" } else { "VadhivPOS-Receipt" }

                $targetPrinter = Resolve-ThermalPrinter -PreferredName $explicitPrinter
                if (-not $targetPrinter) {
                    $msg = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $false; error = "No thermal printer detected. Connect the USB printer and try again." } | ConvertTo-Json -Compress))
                    $res.StatusCode = 503
                    $res.ContentType = "application/json"
                    $res.OutputStream.Write($msg, 0, $msg.Length)
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Print failed: no printer detected" -ForegroundColor Red
                    $res.Close()
                    continue
                }
                $activePrinter = $targetPrinter

                $ok = [RawPrinterHelper]::SendBytesToPrinter($targetPrinter, $bytes, $docName)
                if ($ok) {
                    $msg = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $true; printer = $targetPrinter } | ConvertTo-Json -Compress))
                    $res.StatusCode = 200
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Printed $docName to '$targetPrinter' ($($bytes.Length) bytes)" -ForegroundColor Cyan
                } else {
                    $errCode = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
                    $msg = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $false; printer = $targetPrinter; error = "Win32 error $errCode" } | ConvertTo-Json -Compress))
                    $res.StatusCode = 500
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Print failed on '$targetPrinter' (Win32 error $errCode)" -ForegroundColor Red
                }
                $res.ContentType = "application/json"
                $res.OutputStream.Write($msg, 0, $msg.Length)
            } catch {
                $err = $_.Exception.Message
                $msg = [System.Text.Encoding]::UTF8.GetBytes((@{ ok = $false; error = $err } | ConvertTo-Json -Compress))
                $res.ContentType = "application/json"
                $res.StatusCode = 400
                $res.OutputStream.Write($msg, 0, $msg.Length)
                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Error: $err" -ForegroundColor Red
            }
            $res.Close()
            continue
        }

        $res.StatusCode = 404
        $res.Close()
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
