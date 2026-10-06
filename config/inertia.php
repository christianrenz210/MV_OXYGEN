<?php

/*
| Only what differs from the package defaults (inertiajs/inertia-laravel's
| config/inertia.php). The pages live in resources/js/pages — lower case —
| and the default js/Pages only matches on a case-insensitive disk (Windows,
| macOS), so on Linux CI every assertInertia component check failed.
*/

return [

    'page_paths' => [
        resource_path('js/pages'),
    ],

    'testing' => [
        'ensure_pages_exist' => true,
        'page_paths' => [
            resource_path('js/pages'),
        ],
        'page_extensions' => ['js', 'jsx', 'svelte', 'ts', 'tsx', 'vue'],
    ],

];
