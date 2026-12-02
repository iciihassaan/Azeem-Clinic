@echo off
cd /d "%~dp0"
echo Stop the app first (close its window).
set /p U=Username (admin): 
set /p P=New password (min 6 characters): 
node reset-password.js %U% "%P%"
pause
