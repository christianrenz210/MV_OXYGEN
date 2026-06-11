#!/usr/bin/env bash
set -e

php artisan storage:link
php artisan config:cache
php artisan route:cache
php artisan view:cache
php artisan migrate --force || php artisan migrate:fresh --force

php artisan serve --host=0.0.0.0 --port=$PORT
