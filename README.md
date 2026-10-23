# MV_OXYGEN

Local development on Windows / Laragon:

1. Open Laragon's terminal and switch to this project directory. Run `php -v`
   and use PHP 8.3 or newer for the locked development dependencies. If your CMD
   terminal still selects WAMP's PHP 8.0, select your installed Laragon PHP for
   that terminal first (adjust the folder if your version differs):

   ```bat
   set "PATH=C:\laragon\bin\php\php-8.3.33-Win32-vs16-x64;%PATH%"
   ```

2. Install the locked dependencies after downloading or cloning the project:

   ```bat
   composer install
   npm.cmd ci
   ```

   Composer needs PHP's ZIP extension enabled, or an available unzip/7z tool.
   `npm.cmd` also works in PowerShell when its execution policy blocks `npm.ps1`.

3. Configure your local database in `.env`, then start development:

   ```bat
   composer run dev
   ```

   Open `http://127.0.0.1:8000`. Vite serves development assets on port 5173.
   Database-backed sessions, cache, and queues require the configured database
   to be running and its schema to be ready.

For Vite alone, run `npm.cmd run dev`. To check the production asset build, run
`npm.cmd run build`.

If Vite is not recognized, install the Node dependencies with `npm.cmd ci`.
If Artisan reports a missing `vendor/autoload.php`, run `composer install`
using a compatible PHP version.
