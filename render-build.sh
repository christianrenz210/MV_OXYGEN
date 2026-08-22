#!/usr/bin/env bash
set -e

# Install PHP dependencies
composer install --no-dev --optimize-autoloader

# Install Node dependencies and build assets
npm ci
npm run build

# Set up storage link
php artisan storage:link

# Cache routes and views (do NOT cache config: it bakes build-time env and ignores Render runtime vars)
php artisan route:cache
php artisan view:cache

# Run migrations
php artisan migrate --force
