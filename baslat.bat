@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo NewsLingo A2 gelistirme sunucusu baslatiliyor...
echo Tarayicinizda http://localhost:3000 adresini acabilirsiniz.
"C:\Program Files\nodejs\npm.cmd" run dev
pause
