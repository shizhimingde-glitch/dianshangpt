@echo off
chcp 65001 >nul
title 电商监控系统 - 开发模式
color 0E

echo ╔══════════════════════════════════════════╗
echo ║     电商监控系统 - 开发模式启动           ║
echo ║     （支持代码修改后自动刷新）            ║
echo ╚══════════════════════════════════════════╝
echo.

set "PROJECT_ROOT=%~dp0"
set "BACKEND_DIR=%PROJECT_ROOT%backend"
set "FRONTEND_DIR=%PROJECT_ROOT%frontend\ecommerce-monitor-web"

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo ❌ 未检测到 Node.js！
    pause
    exit /b 1
)

:: 先停旧进程
taskkill /f /im node.exe >nul 2>nul
timeout /t 1 /nobreak >nul

echo 正在启动后端服务（端口3001）...
cd /d "%BACKEND_DIR%"
start "后端服务" cmd /k "chcp 65001 >nul & title 后端服务-3001 & color 0A & npm run dev"

echo 正在启动前端服务（端口8888）...
cd /d "%FRONTEND_DIR%"
start "前端服务" cmd /k "chcp 65001 >nul & title 前端服务-8888 & color 0B & npx vite --host"

echo.
echo ══════════════════════════════════════════
echo   开发模式已启动！
echo.
echo   前端地址: http://localhost:8888
echo   后端地址: http://localhost:3001
echo.
echo   开发时请用前端地址(8888)访问
echo   修改代码后页面会自动刷新
echo ══════════════════════════════════════════
echo.
echo 按任意键关闭此提示窗口（服务不会停止）
pause >nul
