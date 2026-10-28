# MV_OXYGEN

Local development on Windows / Laragon:

1. Open a terminal in this project directory. This project's Composer dependencies
   need PHP 8.2 or newer. If `php -v` shows WAMP's PHP 8.0, use the
   included command wrapper to run PHP, Composer, or Artisan with the installed
   PHP 8.3:

   ```bat
   .\with-php83.cmd php -v
   ```

   The wrapper works in CMD and PowerShell. To make `php` and `composer` use
   PHP 8.3 directly for the current PowerShell session, run:

   ```powershell
   $env:Path = "C:\laragon\bin\php\php-8.3.33-Win32-vs16-x64;$env:Path"
   php -v
   ```

2. Install the locked dependencies after downloading or cloning the project:

   ```bat
   .\with-php83.cmd composer install
   npm.cmd ci
   ```

   Composer needs PHP's ZIP extension enabled, or an available unzip/7z tool.
   `npm.cmd` also works in PowerShell when its execution policy blocks `npm.ps1`.

3. Configure your local database in `.env`, then start development:

   ```bat
   .\with-php83.cmd composer run dev
   ```

   Open `http://127.0.0.1:8000`. Vite serves development assets on port 5173.
   Database-backed sessions, cache, and queues require the configured database
   to be running and its schema to be ready.

For Vite alone, run `npm.cmd run dev`. To check the production asset build, run
`npm.cmd run build`.

If Vite is not recognized, install the Node dependencies with `npm.cmd ci`.
If Artisan reports a missing `vendor/autoload.php`, run `composer install`
using a compatible PHP version.
