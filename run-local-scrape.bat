@echo off
REM ─────────────────────────────────────────────────────────────────────────────
REM  run-local-scrape.bat
REM  Runs the full scraper (career portals + LinkedIn) on your local machine.
REM  Schedule this with Windows Task Scheduler for daily automated scraping.
REM  Because CI is NOT set, all companies will be attempted (API + browser).
REM ─────────────────────────────────────────────────────────────────────────────

SET PROJECT_DIR=D:\Job_Auto_Apply

REM Create logs directory if it doesn't exist
if not exist "%PROJECT_DIR%\logs" mkdir "%PROJECT_DIR%\logs"

cd /d "%PROJECT_DIR%"

echo Starting scrape... >> "%PROJECT_DIR%\logs\scrape.log"

REM Initialize database
node index.js --mode=setup >> "%PROJECT_DIR%\logs\scrape.log" 2>&1

REM Run career page scraper (API + browser, all companies)
echo Running career scraper... >> "%PROJECT_DIR%\logs\scrape.log"
node index.js --mode=scrape --source=career >> "%PROJECT_DIR%\logs\scrape.log" 2>&1

REM Run LinkedIn scraper
echo Running LinkedIn scraper... >> "%PROJECT_DIR%\logs\scrape.log"
node index.js --mode=scrape --source=linkedin >> "%PROJECT_DIR%\logs\scrape.log" 2>&1

echo All scraping complete. >> "%PROJECT_DIR%\logs\scrape.log"
