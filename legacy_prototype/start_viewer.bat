@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在更新素材索引（无需常驻后台进程）...
python parser.py
if errorlevel 1 (
    echo 更新失败，请检查 Python 环境。
    pause
    exit /b 1
)
echo 打开离线网页查看器...
start "" "%~dp0index.html"
