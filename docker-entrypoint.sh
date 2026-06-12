#!/usr/bin/env bash
set -e

php artisan storage:link
php artisan config:cache
php artisan migrate --force
php artisan db:seed --class=AdminSeeder --force
php artisan db:seed --class=SupplierSeeder --force

php artisan serve --host=0.0.0.0 --port=$PORT
