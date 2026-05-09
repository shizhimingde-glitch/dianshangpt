@echo off
chcp 65001 >nul
title 电商监控系统 - 停止服务
color 0C

echo ╔══════════════════════════════════════════╗
echo ║     电商监控系统 - 一键停止               ║
echo ╚══════════════════════════════════════════╝
echo.

echo 正在停止所有 Node.js 服务...
taskkill /f /im node.exe >nul 2>nul

if %errorlevel% equ 0 (
    echo ✔ 服务已停止。
) else (
    echo ℹ 没有正在运行的服务。
)

echo.
pause
