@echo off
setlocal

set "PHP_DIR=C:\laragon\bin\php\php-8.3.33-Win32-vs16-x64"
if not exist "%PHP_DIR%\php.exe" set "PHP_DIR=C:\wamp64\bin\php\php8.3.28"
if not exist "%PHP_DIR%\php.exe" (
    echo PHP 8.3 was not found. Update PHP_DIR in with-php83.cmd to your PHP 8.3 installation. 1>&2
    exit /b 1
)

set "PATH=%PHP_DIR%;%PATH%"
if "%~1"=="" goto show_version

call %*
exit /b %errorlevel%

:show_version
php -v
exit /b %errorlevel%
