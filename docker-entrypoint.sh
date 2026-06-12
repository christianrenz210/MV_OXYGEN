#!/usr/bin/env bash
set -e

# Remove .env file to ensure only Render environment variables are used
rm -f .env .env.* 2>/dev/null || true

php artisan storage:link
php artisan config:cache
php artisan migrate --force
php artisan db:seed --class=AdminSeeder --force
php artisan db:seed --class=SupplierSeeder --force

php artisan serve --host=0.0.0.0 --port=$PORT
