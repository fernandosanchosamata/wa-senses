# Run from the repository root. Only configuration and active offers are read.
$ErrorActionPreference = 'Stop'
$target = 'eval-results/settings.local.json'
git check-ignore --quiet -- $target
if ($LASTEXITCODE -ne 0) { throw 'Snapshot destination must be ignored by Git' }
$sql = @"
SELECT key,value FROM settings WHERE key IN (
  'business_context','custom_instructions','business_name','bot_name','business_timezone',
  'tone','disabled_tools','business_hours_v1','max_chunks','model_override','escalation_keywords',
  'commercial_payment_instructions','commercial_payment_recipient'
);
SELECT * FROM commercial_offers WHERE active=1 ORDER BY id
"@
$raw = pnpm exec wrangler d1 execute senses_bot_db --remote --json --command ($sql -replace '\r?\n',' ')
if ($LASTEXITCODE -ne 0) { throw 'Could not read pilot settings' }
$result = $raw | ConvertFrom-Json
if ($result.Count -ne 2 -or !$result[1].results.Count) { throw 'Incomplete snapshot' }
$settings = @{}
foreach ($row in $result[0].results) { $settings[$row.key] = $row.value }
$recipient = $settings.commercial_payment_recipient
if (!$recipient) { throw 'Missing recipient for redaction' }
$alias = 'Senses Psic' + [char]0x00F3 + 'logos'
foreach ($key in 'commercial_payment_instructions','business_context','custom_instructions') {
  $settings[$key] = $settings[$key].Replace($recipient,$alias) -replace '\d[\d .()-]{5,}\d','900 000 000' -replace '[\w.+-]+@[\w.-]+','test@example.invalid'
}
$settings.commercial_payment_instructions = $settings.commercial_payment_instructions -replace '(?im)^Titular[^:\r\n]*:[^\r\n]*',('Titular: ' + $alias)
$settings.commercial_payment_recipient = $alias
New-Item -ItemType Directory -Path eval-results -Force | Out-Null
@{settings=$settings;offers=$result[1].results} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $target -Encoding utf8
