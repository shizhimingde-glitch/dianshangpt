@echo off
chcp 65001 >nul
echo ========================================
echo   电商监控系统 - 一键构建部署包
echo ========================================
echo.

:: 设置路径
set PROJECT_ROOT=%~dp0
set BACKEND_DIR=%PROJECT_ROOT%backend
set FRONTEND_DIR=%PROJECT_ROOT%frontend\ecommerce-monitor-web
set OUTPUT_DIR=%PROJECT_ROOT%deploy-package

:: 清理旧的部署包
echo [1/6] 清理旧部署包...
if exist "%OUTPUT_DIR%" rmdir /s /q "%OUTPUT_DIR%"
mkdir "%OUTPUT_DIR%"

:: 构建前端
echo [2/6] 构建前端...
cd /d "%FRONTEND_DIR%"
call npm run build
if %errorlevel% neq 0 (
    echo 前端构建失败！
    pause
    exit /b 1
)
echo 前端构建完成。

:: 构建后端
echo [3/6] 构建后端...
cd /d "%BACKEND_DIR%"
call npx tsc
if %errorlevel% neq 0 (
    echo 后端构建失败！
    pause
    exit /b 1
)
echo 后端构建完成。

:: 组装部署包
echo [4/6] 组装部署包...

:: 复制后端编译产物
xcopy "%BACKEND_DIR%\dist" "%OUTPUT_DIR%\dist\" /E /I /Y /Q
:: 复制后端依赖描述
copy "%BACKEND_DIR%\package.json" "%OUTPUT_DIR%\package.json"
:: 复制配置文件
if not exist "%OUTPUT_DIR%\config" mkdir "%OUTPUT_DIR%\config"
copy "%BACKEND_DIR%\config\alert-config.json" "%OUTPUT_DIR%\config\alert-config.json" 2>nul
copy "%BACKEND_DIR%\config\image-paths.json" "%OUTPUT_DIR%\config\image-paths.json" 2>nul
copy "%BACKEND_DIR%\config\wx-push-config.json" "%OUTPUT_DIR%\config\wx-push-config.json" 2>nul
copy "%BACKEND_DIR%\config\publisher-config.json" "%OUTPUT_DIR%\config\publisher-config.json" 2>nul
:: 复制数据库配置
copy "%BACKEND_DIR%\config.json" "%OUTPUT_DIR%\config.json"
:: 复制生产环境变量
copy "%BACKEND_DIR%\.env.production" "%OUTPUT_DIR%\.env"

:: 复制前端构建产物到 public 目录
xcopy "%FRONTEND_DIR%\dist" "%OUTPUT_DIR%\public\" /E /I /Y /Q

echo [5/6] 安装生产依赖...
cd /d "%OUTPUT_DIR%"
call npm install --omit=dev
if %errorlevel% neq 0 (
    echo 依赖安装失败！
    pause
    exit /b 1
)

:: 创建启动脚本
echo [6/6] 创建启动脚本...

(
echo @echo off
echo chcp 65001 ^>nul
echo echo 正在启动电商监控系统...
echo cd /d "%%~dp0"
echo node dist/app.js
echo pause
) > "%OUTPUT_DIR%\start.bat"

(
echo @echo off
echo chcp 65001 ^>nul
echo echo 正在后台启动电商监控系统（使用PM2）...
echo cd /d "%%~dp0"
echo pm2 start dist/app.js --name pdd-monitor
echo pm2 save
echo echo 启动完成！
echo pause
) > "%OUTPUT_DIR%\start-pm2.bat"

(
echo @echo off
echo chcp 65001 ^>nul
echo pm2 stop pdd-monitor
echo pm2 delete pdd-monitor
echo echo 已停止。
echo pause
) > "%OUTPUT_DIR%\stop-pm2.bat"

echo.
echo ========================================
echo   构建完成！
echo   部署包位置: %OUTPUT_DIR%
echo ========================================
echo.
echo 将 deploy-package 整个文件夹复制到服务器即可。
echo.
pause
