<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Recognises security scanners such as OWASP ZAP (Admin → Security).
 *
 * Three signs, from strongest to weakest:
 *  - a scanner tool's name in the user agent — blocked on the first request;
 *  - a "trap" path no customer ever opens (/.env, /wp-admin, /.git…);
 *  - an attack payload in the address or form data (' OR 1=1, <script>,
 *    ../../, ${jndi:…}).
 * The last two are strikes; VisitorGuard blocks after a few.
 *
 * The payloads cannot break in — queries are bound, output is escaped and
 * forms need a CSRF token — but a scan sends thousands of them, and each one
 * costs the database work. This lets the gatekeeper answer them cheaply.
 */
class AttackScan
{
    private const SCANNER_AGENTS = '/(zaproxy|owasp|\bzap\b|sqlmap|nikto|nuclei|burp\s?suite|burpcollaborator|acunetix|wpscan|dirbuster|'
        . 'gobuster|feroxbuster|ffuf|wfuzz|masscan|nmap|zgrab|nessus|openvas|w3af|arachni|skipfish|whatweb|xsstrike|commix|jaeles|netsparker|appscan)/i';

    private const TRAP_PATHS = '#(^|/)(\.env(\.|$)|\.git(/|$)|\.svn(/|$)|\.hg(/|$)|\.aws(/|$)|\.ds_store$|\.htaccess$|\.htpasswd$|web\.config$|'
        . 'wp-admin|wp-login\.php|wp-content|wp-includes|xmlrpc\.php|phpmyadmin|pma(/|$)|adminer(\.php)?$|cgi-bin|server-status|server-info|'
        . 'actuator(/|$)|vendor/phpunit|phpinfo\.php|config\.php$|backup\.(zip|sql|tar|gz)$|dump\.sql$|\.bak$)#i';

    private const PAYLOADS = [
        'SQL injection' => '/([\'"`]|\d)\s*\)?\s*(or|and)\s+[\'"`]?\w+[\'"`]?\s*(=|like)\s*[\'"`]?\w+|union(\s|\/\*.*?\*\/|\+)+(all(\s|\+)+)?select\b|'
            . '\bsleep\s*\(\s*\d+\s*\)|\bbenchmark\s*\(|waitfor\s+delay|information_schema|\bpg_sleep\s*\(|[\'"]\s*;\s*(drop|delete|insert|update|select)\s/i',
        'cross-site scripting' => '/<\s*script\b|javascript\s*:|<\s*(img|svg|iframe|body|details|video|audio)\b[^>]*\bon[a-z]+\s*=|\bon(error|load|mouseover|focus|toggle)\s*=\s*\S|'
            . 'document\.cookie|\balert\s*\(\s*[\'"\d]/i',
        'path traversal' => '/(\.\.[\/\\\\]){2,}|\/etc\/(passwd|shadow|hosts)\b|\bwin\.ini\b|\bboot\.ini\b|\/proc\/self\//i',
        'code injection' => '/\$\{\s*jndi\s*:|\{\{\s*\d+\s*\*\s*\d+\s*\}\}|\$\{\s*\d+\s*\*\s*\d+\s*\}|<\?php|;\s*(cat|ls|id|whoami|uname)\b|\|\s*(cat|id|whoami|uname)\b|`\s*(id|whoami)\s*`/i',
    ];

    /** Form fields never inspected: a password may legitimately look like anything. */
    private const SKIP_FIELDS = '/password|token|recaptcha|turnstile|secret|_token|signature/i';

    /** The scanner tool named in the user agent, or null. */
    public function scannerTool(?string $userAgent): ?string
    {
        return preg_match(self::SCANNER_AGENTS, (string) $userAgent, $m) ? strtolower($m[1]) : null;
    }

    /**
     * What gives this request away as part of an attack scan, e.g.
     * "trap path /.env" or "SQL injection in q", or null.
     */
    public function strike(Request $request): ?string
    {
        $path = '/' . ltrim(rawurldecode($request->path()), '/');
        if (preg_match(self::TRAP_PATHS, $path)) {
            return 'trap path ' . Str::limit($path, 60);
        }

        foreach ($this->inputs($request) as $field => $value) {
            foreach (self::PAYLOADS as $kind => $pattern) {
                if (preg_match($pattern, $value)) {
                    return "{$kind} in " . Str::limit($field, 30);
                }
            }
        }

        return null;
    }

    /**
     * The address and form values as a scanner would send them, decoded the
     * way the app would read them. Capped, so a huge body costs nothing.
     *
     * @return array<string, string>
     */
    private function inputs(Request $request): array
    {
        $values = ['path' => rawurldecode(rawurldecode($request->getPathInfo()))];
        $budget = 8000;

        $walk = function (array $data, string $prefix) use (&$walk, &$values, &$budget) {
            foreach ($data as $key => $value) {
                $name = $prefix === '' ? (string) $key : "{$prefix}.{$key}";
                if ($budget <= 0 || preg_match(self::SKIP_FIELDS, (string) $key)) {
                    continue;
                }
                if (is_array($value)) {
                    $walk($value, $name);
                } elseif (is_scalar($value)) {
                    $text = substr(rawurldecode((string) $value), 0, 2000);
                    $budget -= strlen($text);
                    $values[$name] = $text;
                }
            }
        };
        $walk($request->query->all(), '');
        if (! $request->isMethod('GET')) {
            // Inertia and fetch() send JSON; plain forms send form fields.
            $walk($request->isJson() ? (array) $request->json()->all() : $request->request->all(), '');
        }

        return $values;
    }
}
