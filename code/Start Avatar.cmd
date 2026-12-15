@echo off
rem Double-click to open the avatar editor. Runs only on this computer; close this window to stop.
cd /d "%~dp0"
node serve.mjs --open
