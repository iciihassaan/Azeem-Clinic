@echo off
cd /d "%~dp0"
echo Stop the app first (close its window).
node restore-backup.js
set /p F=Type the backup file name to restore: 
node restore-backup.js "%F%"
pause
