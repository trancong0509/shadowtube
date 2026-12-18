@echo off
echo Dang mo cong tuong lua Windows (TCP 8765) cho phep iPad / dien thoai cung Wi-Fi truy cap ShadowTube...
powershell -NoProfile -Command "Start-Process netsh -ArgumentList 'advfirewall firewall add rule name=\"ShadowTube (iPad LAN)\" dir=in action=allow protocol=TCP localport=8765 profile=private,domain' -Verb RunAs -Wait"
echo.
echo Hoan tat! Bay gio ban co the mo ShadowTube tren iPad bang ma QR hoac dia chi LAN.
pause
