@echo off
chcp 65001 >nul
title 电商监控系统 - 运行中
color 0B

echo ╔══════════════════════════════════════════╗
echo ║     电商监控系统 - 一键启动               ║
echo ╚══════════════════════════════════════════╝
echo.

:: 设置路径
set "PROJECT_ROOT=%~dp0"
set "BACKEND_DIR=%PROJECT_ROOT%backend"

:: 检查 Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ❌ 未检测到 Node.js！请先安装 Node.js 并运行"一键部署.bat"。
    pause
    exit /b 1
)

:: 检查是否已部署
if not exist "%BACKEND_DIR%\dist\app.js" (
    echo ❌ 尚未部署！请先双击"一键部署.bat"进行部署。
    pause
    exit /b 1
)

:: 检查 public 目录（前端是否已整合）
if not exist "%BACKEND_DIR%\public\index.html" (
    echo ⚠ 前端页面未整合，可能需要重新运行"一键部署.bat"。
    echo   继续启动后端服务...
    echo.
)

:: 先停掉可能残留的旧进程
echo 正在清理旧进程...
taskkill /f /im node.exe >nul 2>nul
timeout /t 2 /nobreak >nul

:: 启动服务
echo.
echo ══════════════════════════════════════════
echo   系统启动中...
echo   前后端整合服务，只需本窗口！
echo.
echo   访问地址: http://localhost:3001
echo   按 Ctrl+C 可停止服务
echo ══════════════════════════════════════════
echo.

cd /d "%BACKEND_DIR%"
node dist/app.js

:: 如果 node 退出了
echo.
echo 服务已停止。
pause
