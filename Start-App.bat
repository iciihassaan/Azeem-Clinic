@echo off
cd /d "%~dp0"
title Ultrasound Report Station
echo Starting... keep this window open while using the app.
start "" http://localhost:3000
node server.js
pause
