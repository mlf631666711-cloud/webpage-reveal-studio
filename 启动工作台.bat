@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动网页展示动画工作台 (http://127.0.0.1:4188) ...
start "" http://127.0.0.1:4188
node server.mjs
pause
