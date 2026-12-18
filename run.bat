@echo off
title ShadowTube Server (http://127.0.0.1:8765)
cd /d "%~dp0"

powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 8765); $c.Close(); exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
    start "" "http://127.0.0.1:8765"
    exit /b 0
)

echo Dang khoi dong ShadowTube tai http://127.0.0.1:8765 (ho tro mo tren iPad cung Wi-Fi)...
start "" /b powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 1; if($r.StatusCode -eq 200){Start-Process 'http://127.0.0.1:8765'; break}}catch{}; Start-Sleep -Milliseconds 350}"
".venv\Scripts\python.exe" -m uvicorn backend.main:app --host 0.0.0.0 --port 8765
