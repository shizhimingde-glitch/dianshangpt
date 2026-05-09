@echo off
chcp 65001 >nul
title 电商监控系统 - 一键部署
color 0A

echo ╔══════════════════════════════════════════╗
echo ║     电商监控系统 - 一键部署程序           ║
echo ║     部署完成后只需一个窗口即可运行        ║
echo ╚══════════════════════════════════════════╝
echo.

:: 设置路径（脚本所在目录）
set "PROJECT_ROOT=%~dp0"
set "BACKEND_DIR=%PROJECT_ROOT%backend"
set "FRONTEND_DIR=%PROJECT_ROOT%frontend\ecommerce-monitor-web"

:: ====== 第0步：检查 Node.js 是否已安装 ======
echo [0/5] 检查环境...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo.
    echo ❌ 未检测到 Node.js！请先安装 Node.js。
    echo.
    echo    下载地址：https://nodejs.org/zh-cn
    echo    建议下载 LTS（长期支持）版本，安装时一路点"下一步"即可。
    echo    安装完成后重新运行此脚本。
    echo.
    pause
    exit /b 1
)
for /f "tokens=*" %%i in ('node -v') do set NODE_VER=%%i
echo    Node.js 版本: %NODE_VER% ✔
for /f "tokens=*" %%i in ('npm -v') do set NPM_VER=%%i
echo    npm 版本: %NPM_VER% ✔
echo.

:: ====== 第1步：安装后端依赖 ======
echo [1/5] 安装后端依赖（首次较慢，请耐心等待）...
cd /d "%BACKEND_DIR%"
if not exist "node_modules" (
    call npm install
    if %errorlevel% neq 0 (
        echo ❌ 后端依赖安装失败！
        echo    请检查网络连接后重试。
        pause
        exit /b 1
    )
) else (
    echo    后端依赖已存在，跳过安装。
)
echo    后端依赖安装完成 ✔
echo.

:: ====== 第2步：安装前端依赖 ======
echo [2/5] 安装前端依赖（首次较慢，请耐心等待）...
cd /d "%FRONTEND_DIR%"
if not exist "node_modules" (
    call npm install
    if %errorlevel% neq 0 (
        echo ❌ 前端依赖安装失败！
        echo    请检查网络连接后重试。
        pause
        exit /b 1
    )
) else (
    echo    前端依赖已存在，跳过安装。
)
echo    前端依赖安装完成 ✔
echo.

:: ====== 第3步：构建前端 ======
echo [3/5] 构建前端页面...
cd /d "%FRONTEND_DIR%"
call npx vite build
if %errorlevel% neq 0 (
    echo ❌ 前端构建失败！
    pause
    exit /b 1
)
echo    前端构建完成 ✔
echo.

:: ====== 第4步：编译后端 ======
echo [4/5] 编译后端代码...
cd /d "%BACKEND_DIR%"
call npx tsc
if %errorlevel% neq 0 (
    echo ❌ 后端编译失败！
    pause
    exit /b 1
)
echo    后端编译完成 ✔
echo.

:: ====== 第5步：将前端构建结果复制到后端 public 目录 ======
echo [5/5] 整合前后端...

:: 清理旧的 public 目录
if exist "%BACKEND_DIR%\public" rmdir /s /q "%BACKEND_DIR%\public"
mkdir "%BACKEND_DIR%\public"

:: 复制前端构建产物
xcopy "%FRONTEND_DIR%\dist" "%BACKEND_DIR%\public\" /E /I /Y /Q >nul
if %errorlevel% neq 0 (
    echo ❌ 复制前端文件失败！
    pause
    exit /b 1
)

:: 确保配置文件目录存在
if not exist "%BACKEND_DIR%\config" mkdir "%BACKEND_DIR%\config"

echo    前后端整合完成 ✔
echo.

:: ====== 完成 ======
echo ╔══════════════════════════════════════════╗
echo ║          ✔ 部署完成！                    ║
echo ║                                          ║
echo ║   方式1: 双击"一键启动.bat"启动系统       ║
echo ║   方式2: 进入electron目录运行管理控制台   ║
echo ║                                          ║
echo ║   启动后浏览器访问:                       ║
echo ║   http://localhost:3001                  ║
echo ║                                          ║
echo ║   默认账号: admin / admin123             ║
echo ║   前后端整合在一起，只需一个窗口！        ║
echo ╚══════════════════════════════════════════╝
echo.
pause
