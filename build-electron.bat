@echo off
chcp 65001 >nul
echo ========================================
echo   电商监控平台 - Electron安装包构建
echo ========================================
echo.

set PROJECT_ROOT=%~dp0

:: 步骤1: 构建前端
echo [1/6] 构建前端...
cd /d "%PROJECT_ROOT%frontend\ecommerce-monitor-web"
call npm run build
if %errorlevel% neq 0 (
    echo 前端构建失败！
    pause
    exit /b 1
)
echo 前端构建完成!
echo.

:: 步骤1.5: 同步前端产物到后端public目录
echo [1.5/6] 同步前端产物到后端public...
cd /d "%PROJECT_ROOT%"
:: 清理旧的前端资源（保留sounds目录）
if exist "%PROJECT_ROOT%backend\public\assets" rmdir /s /q "%PROJECT_ROOT%backend\public\assets"
if exist "%PROJECT_ROOT%backend\public\index.html" del /q "%PROJECT_ROOT%backend\public\index.html"
:: 复制最新前端构建产物
xcopy "%PROJECT_ROOT%frontend\ecommerce-monitor-web\dist\*" "%PROJECT_ROOT%backend\public\" /E /Y /Q
echo 前端产物同步完成!
echo.

:: 步骤2: 安装后端全部依赖（含@types等开发依赖，供tsc编译使用）
echo [2/6] 安装后端全部依赖...
cd /d "%PROJECT_ROOT%backend"
call npm install
if %errorlevel% neq 0 (
    echo 后端依赖安装失败！
    pause
    exit /b 1
)
echo 后端全部依赖安装完成!
echo.

:: 步骤3: 编译后端TypeScript
echo [3/6] 编译后端TypeScript...
cd /d "%PROJECT_ROOT%backend"
call npx tsc
if %errorlevel% neq 0 (
    echo 后端编译失败！
    pause
    exit /b 1
)
echo 后端编译完成!
echo.

:: 步骤3: 安装后端生产依赖
echo [4/6] 安装后端生产依赖...
cd /d "%PROJECT_ROOT%backend"
call npm install --omit=dev
if %errorlevel% neq 0 (
    echo 依赖安装失败！
    pause
    exit /b 1
)
echo 生产依赖安装完成!
echo.

:: 步骤4: 打包Electron安装包
echo [5/6] 打包Electron安装包...
cd /d "%PROJECT_ROOT%electron"
call npm run build
if %errorlevel% neq 0 (
    echo Electron打包失败！
    pause
    exit /b 1
)
echo.
echo ========================================
echo   打包完成! 安装包在 electron\dist-electron 目录
echo ========================================
pause
