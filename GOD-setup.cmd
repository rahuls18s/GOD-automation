@echo off
setlocal EnableExtensions EnableDelayedExpansion
rem ===========================================================================
rem  GOD-setup.cmd : ONE command that sets up and starts GOD automations
rem  (the LinkedIn Job Finder: finds LinkedIn jobs in India that accept your
rem  years of experience, and saves them to an Excel report).
rem ===========================================================================
rem
rem  HI! READ THIS FIRST (you can open this file in Notepad to read it)
rem  ------------------------------------------------------------------
rem  You need: a Windows 10 or 11 PC, internet, and a LinkedIn account.
rem  Node.js and Google Chrome are needed too: this file checks for them and
rem  offers to install them for you (it asks first, you can say No).
rem
rem  STEP 1  Get the folder
rem          Unzip the folder you were sent, OR in PowerShell run:
rem            git clone https://github.com/rahuls18s/GOD-automation.git
rem
rem  STEP 2  Run the setup (the ONE command)
rem          Double-click GOD-setup.cmd
rem          or open PowerShell in this folder and type:   .\GOD-setup.cmd
rem          It takes 1-3 minutes the first time. It shows 6 steps:
rem            1/6 Node.js   2/6 Chrome   3/6 packages   4/6 Excel library
rem            5/6 tests     6/6 starts the tool
rem          If it says "CLOSE this window and run GOD-setup.cmd again"
rem          (after installing Node.js), do exactly that.
rem
rem  STEP 3  Set it up for YOU (first time only)
rem          The page http://127.0.0.1:3210 opens in your browser.
rem          In "Search settings" (right side):
rem            - Search queries: write the job searches YOU want,
rem              e.g. Java developer, or "React" AND "Node". Switch off ones you don't need.
rem            - Your experience (years): your years, e.g. 1 or 3.5
rem            - Date posted: Past 24 hours, Past 2 days, Past week or Past month
rem            - Pages per search: 5 is fine (25 jobs per page)
rem          Click "Save settings".
rem
rem  STEP 4  Run a search
rem          a. Click "Start Automation". A Chrome window opens LinkedIn.
rem          b. Log in to LinkedIn YOURSELF in that Chrome window
rem             (and solve any LinkedIn check yourself).
rem          c. Back on the tool page, click "I'm logged in - start searching".
rem          d. Watch the ring and the bars. Matches appear in "Results".
rem             If it pauses (amber), fix it in Chrome, then click "Resume".
rem          e. When it finishes, click "Open Excel report". Old runs: "Reports".
rem          f. Open the jobs you like and APPLY YOURSELF. The tool only reads
rem             jobs: it never applies and never types your password.
rem
rem  STEP 5  Stop and come back later
rem          Stop the tool: click in the black setup window and press Ctrl+C
rem          (or just close that window).
rem          Next time: run GOD-setup.cmd again. It is quick after the first
rem          time and keeps your settings, reports and LinkedIn login.
rem
rem  OPTIONS  .\GOD-setup.cmd --no-start   set up and test, don't start
rem           .\GOD-setup.cmd --no-tests   skip the tests (step 5/6)
rem           .\GOD-setup.cmd --help       show these steps on screen
rem
rem  IF SOMETHING GOES WRONG
rem   - "Node.js is too old" or "not installed": say Y to install, or get the
rem     LTS version from https://nodejs.org, then run this file again.
rem   - "Chrome was not found": install Chrome from https://www.google.com/chrome/
rem   - Installing packages failed: check your internet and run this file again.
rem   - The page doesn't open: open http://127.0.0.1:3210 yourself.
rem   - Never run "npm audit fix --force" in this folder: it breaks the Excel report.
rem   - Your LinkedIn login is saved only on YOUR PC (linkedin-job-finder\browser-profile).
rem     Never share that folder with anyone.
rem
rem  Safe to run again any time. It never logs in for you, never applies to
rem  jobs, and never deletes your settings, reports or LinkedIn login.
rem ===========================================================================

title GOD automations setup
cd /d "%~dp0"
set "APP=%~dp0linkedin-job-finder"
set "START=1"
set "TESTS=1"

:args
if "%~1"=="" goto args_done
if /i "%~1"=="--no-start" (set "START=0" & shift & goto args)
if /i "%~1"=="--no-tests" (set "TESTS=0" & shift & goto args)
if /i "%~1"=="--help" goto help
if /i "%~1"=="-h" goto help
echo Unknown option: %~1   [use --help]
exit /b 2
:args_done

echo.
echo  GOD automations setup
echo  Folder: %~dp0
if not exist "%APP%\package.json" (
  echo.
  echo  [x] linkedin-job-finder\package.json not found.
  echo      Keep GOD-setup.cmd in the main folder, next to the linkedin-job-finder folder.
  goto fail
)

rem ---------------------------------------------------------------- 1. Node.js
echo.
echo ==^> 1/6  Checking Node.js
where node >nul 2>nul
if errorlevel 1 (
  echo  [!] Node.js is not installed.
  call :offer_install "Node.js LTS" OpenJS.NodeJS.LTS https://nodejs.org
  echo.
  echo  When Node.js is installed, CLOSE this window and run GOD-setup.cmd again.
  goto fail
)
set "NODE_VERSION="
for /f "delims=" %%v in ('node -p "process.versions.node"') do set "NODE_VERSION=%%v"
for /f "tokens=1 delims=." %%m in ("!NODE_VERSION!") do set "NODE_MAJOR=%%m"
if !NODE_MAJOR! LSS 20 (
  echo  [!] Node.js !NODE_VERSION! is too old. Version 20 or newer is needed.
  call :offer_install "Node.js LTS" OpenJS.NodeJS.LTS https://nodejs.org
  echo.
  echo  When Node.js is updated, CLOSE this window and run GOD-setup.cmd again.
  goto fail
)
for /f "delims=" %%v in ('npm --version') do set "NPM_VERSION=%%v"
echo  [ok] Node.js !NODE_VERSION!, npm !NPM_VERSION!

rem ---------------------------------------------------------------- 2. Chrome
echo.
echo ==^> 2/6  Checking Google Chrome
set "CHROME="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if defined CHROME (
  echo  [ok] Chrome found: !CHROME!
) else (
  echo  [!] Google Chrome was not found. The tool opens LinkedIn in Chrome.
  call :offer_install "Google Chrome" Google.Chrome https://www.google.com/chrome/
)

rem ---------------------------------------------------------------- 3. Packages
echo.
echo ==^> 3/6  Installing packages
pushd "%APP%"
if exist "node_modules\" (
  call npm install --no-audit --no-fund
) else (
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    echo  [!] npm ci failed, trying npm install instead...
    call npm install --no-audit --no-fund
  )
)
if errorlevel 1 (
  echo  [x] Installing the packages failed. Check your internet connection and run GOD-setup.cmd again.
  popd
  goto fail
)
echo  [ok] Packages installed. Ignore any npm "allow-scripts" or "audit" notes.
echo       Never run "npm audit fix --force" here: it breaks the Excel report.

rem ---------------------------------------------------------------- 4. exceljs
echo.
echo ==^> 4/6  Checking the Excel library
set "EXCELJS="
for /f "delims=" %%v in ('node -p "require('exceljs/package.json').version" 2^>nul') do set "EXCELJS=%%v"
if "!EXCELJS!"=="4.4.0" (
  echo  [ok] exceljs 4.4.0
) else (
  echo  [!] exceljs is "!EXCELJS!", expected 4.4.0. Fixing...
  call npm install exceljs@4.4.0 --save-exact --no-audit --no-fund
  if errorlevel 1 (
    popd
    goto fail
  )
  echo  [ok] exceljs 4.4.0 installed
)

rem ---------------------------------------------------------------- 5. Checks
echo.
if "%TESTS%"=="1" (
  echo ==^> 5/6  Type check and unit tests
  call npm run --silent typecheck
  if errorlevel 1 (
    echo  [x] The type check failed.
    popd
    goto fail
  )
  call npx playwright test --reporter=dot
  if errorlevel 1 (
    echo  [x] Some tests failed. See the list above.
    popd
    goto fail
  )
  if exist "test-results\" rmdir /s /q "test-results"
  echo  [ok] No type errors, all tests passed
) else (
  echo ==^> 5/6  Type check and tests skipped [--no-tests]
)

rem ---------------------------------------------------------------- 6. Start
echo.
echo ==^> 6/6  Setup finished
if not exist "settings.json" (
  echo  First time? In the page, open Search settings and change the search queries,
  echo  Date posted and Your experience to fit YOU, then click Save settings.
)
if "%START%"=="0" (
  echo.
  echo  Start the tool later with:  .\GOD-setup.cmd    or, in linkedin-job-finder:  npm start
  popd
  goto done
)
netstat -ano | findstr /r /c:":3210 .*LISTENING" >nul
if not errorlevel 1 (
  echo  The tool is already running. Opening http://127.0.0.1:3210 ...
  start "" "http://127.0.0.1:3210"
  popd
  goto done
)
echo.
echo  Starting the tool. The page http://127.0.0.1:3210 opens by itself.
echo  Then: click Start Automation, log in to LinkedIn YOURSELF in the Chrome window,
echo  and click "I'm logged in". The tool only reads jobs - you apply yourself.
echo  Keep this window open while you use it. Press Ctrl+C here to stop the tool.
echo.
call npm start
popd
goto done

rem ---------------------------------------------------------------- helpers
:offer_install
rem %1 = name, %2 = winget id, %3 = download page
where winget >nul 2>nul
if errorlevel 1 (
  echo      Install %~1 from %~3 and run GOD-setup.cmd again.
  exit /b 0
)
choice /c YN /m "     Install %~1 now with winget"
if errorlevel 2 (
  echo      Skipped. Install %~1 from %~3 when you are ready.
  exit /b 0
)
winget install --id %~2 -e
exit /b 0

:help
rem Prints the guide at the top of this file: its lines start with "rem" and two spaces.
setlocal DisableDelayedExpansion
for /f "delims=" %%L in ('findstr /b /c:"rem  " "%~f0"') do (
  set "LINE=%%L"
  setlocal EnableDelayedExpansion
  echo(!LINE:~4!
  endlocal
)
exit /b 0

:fail
echo.
echo  Setup stopped. Fix the problem above, then run GOD-setup.cmd again.
if not defined GOD_SETUP_NO_PAUSE pause
exit /b 1

:done
if not defined GOD_SETUP_NO_PAUSE if "%START%"=="0" pause
exit /b 0
