# Zero-dependency Windows Local Print Agent for Vadhiv POS
# Receives POST http://127.0.0.1:9100/print with JSON { "type": "...", "rawBase64": "..." }
# and sends raw ESC/POS bytes (including Marathi/logo raster images) directly to RP326-POS80.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\scripts\windows-print-agent.ps1
#   (Optional) -PrinterName "RP326-POS80" -Port 9100

param(
    [string]$PrinterName = "RP326-POS80",
    [int]$Port = 9100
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

$prefix = "http://127.0.0.1:$Port/"
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "Vadhiv POS Print Agent listening on ${prefix}print -> Printer: $PrinterName" -ForegroundColor Green
Write-Host "Keep this window open while printing from Chrome/Edge. Press Ctrl+C to stop." -ForegroundColor DarkGray

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $req = $context.Request
        $res = $context.Response

        $res.Headers.Add("Access-Control-Allow-Origin", "*")
        $res.Headers.Add("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
        $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type")

        if ($req.HttpMethod -eq "OPTIONS") {
            $res.StatusCode = 204
            $res.Close()
            continue
        }

        if ($req.HttpMethod -eq "GET" -and $req.Url.AbsolutePath -eq "/health") {
            $body = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":true,`"printer`":`"$PrinterName`"}")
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

                $ok = [RawPrinterHelper]::SendBytesToPrinter($PrinterName, $bytes, $docName)
                if ($ok) {
                    $msg = [System.Text.Encoding]::UTF8.GetBytes('{"ok":true}')
                    $res.StatusCode = 200
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Printed $docName ($($bytes.Length) bytes)" -ForegroundColor Cyan
                } else {
                    $errCode = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
                    $msg = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":false,`"error`":`"Win32 error $errCode`"}")
                    $res.StatusCode = 500
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Print failed (Win32 error $errCode)" -ForegroundColor Red
                }
                $res.ContentType = "application/json"
                $res.OutputStream.Write($msg, 0, $msg.Length)
            } catch {
                $err = $_.Exception.Message.Replace('"', "'")
                $msg = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":false,`"error`":`"$err`"}")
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
