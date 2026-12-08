@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Halo Stage 动效工作台

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo ================================================================
  echo   未检测到 Node.js 环境，无法启动本地服务 (127.0.0.1:4188)
  echo ================================================================
  echo   1. 如需使用「网址在线采集」与「4K/1080P 视频渲染」：
  echo      请安装 Node.js 22 LTS：https://nodejs.org/
  echo.
  echo   2. 如仅需制作「图片转动画 / 公众号回复模板」并导出 HTML：
  echo      无需任何环境，正在为您直接打开离线版 index.html ...
  echo ================================================================
  echo.
  if exist "%~dp0index.html" start "" "%~dp0index.html"
  pause
  exit /b 1
)

echo 正在启动 Halo Stage 本地工作台，端口就绪后将自动打开浏览器 ...
echo （提示：请保持此窗口运行，不要关闭；如开启了系统代理请确保放行 127.0.0.1）
echo.
node server.mjs --open
pause
