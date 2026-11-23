# Read-only by default; explicit switch scopes the verified Senses webhook.
param([switch]$ApplySandboxFilter)

# Never saves the API key or webhook secrets.
$ErrorActionPreference = 'Stop'
$reportPath = Join-Path (Split-Path $PSScriptRoot -Parent) '.wrangler/zernio-routing.json'
$secureKey = Read-Host 'ZERNIO_API_KEY (entrada oculta)' -AsSecureString
$keyPointer = [IntPtr]::Zero
$headers = $null
try {
    $keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
    $apiKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
    $headers = @{ Authorization = "Bearer $apiKey" }
    $accounts = Invoke-RestMethod -Uri 'https://zernio.com/api/v1/accounts?includeSandbox=true&platform=whatsapp' -Headers $headers -Method Get -TimeoutSec 30
    $hooks = Invoke-RestMethod -Uri 'https://zernio.com/api/v1/webhooks/settings' -Headers $headers -Method Get -TimeoutSec 30
    if ($ApplySandboxFilter) {
        $sandboxId = '6a180a034c7f364ffded3c9c'
        $webhookId = '6afe2a8affc437819093187e'
        $expectedUrl = 'https://wa-sensespsicologos.fernandosanchosamata.workers.dev/webhooks/zernio'
        $sandbox = @($accounts.accounts | Where-Object { $_._id -eq $sandboxId -and ($_.username -replace '\D', '') -eq '12029087457' })
        $target = @($hooks.webhooks | Where-Object { $_._id -eq $webhookId -and $_.url -eq $expectedUrl })
        if ($sandbox.Count -ne 1 -or $target.Count -ne 1) { throw 'El destino no coincide con el sandbox y webhook verificados.' }
        if (@($target[0].profileIds | Where-Object { $null -ne $_ }).Count -gt 0) { throw 'El webhook tiene un filtro de perfil; revisar antes de actualizar.' }
        $currentIds = @($target[0].accountIds | Where-Object { $null -ne $_ })
        if ($currentIds.Count -ne 1 -or $currentIds[0] -ne $sandboxId) {
            $body = @{ webhookId = $webhookId; accountIds = @($sandboxId) } | ConvertTo-Json -Depth 4
            $null = Invoke-RestMethod -Uri 'https://zernio.com/api/v1/webhooks/settings' -Headers $headers -Method Put -ContentType 'application/json' -Body $body -TimeoutSec 30
        }
        $hooks = Invoke-RestMethod -Uri 'https://zernio.com/api/v1/webhooks/settings' -Headers $headers -Method Get -TimeoutSec 30
        $verified = @($hooks.webhooks | Where-Object { $_._id -eq $webhookId -and $_.url -eq $expectedUrl })
        if ($verified.Count -ne 1) { throw 'No se pudo verificar el webhook despues de la actualizacion.' }
        $verifiedIds = @($verified[0].accountIds | Where-Object { $null -ne $_ })
        if ($verifiedIds.Count -ne 1 -or $verifiedIds[0] -ne $sandboxId) { throw 'El filtro guardado no coincide con el sandbox.' }
        Write-Host 'VERIFICADO: Senses recibe solo la cuenta del sandbox.' -ForegroundColor Green
    }
    $safeAccounts = @($accounts.accounts | ForEach-Object {
        [ordered]@{ id = $_._id; accountId = $_.accountId; platform = $_.platform; username = $_.username; isSandbox = $_.isSandbox }
    })
    $safeHooks = @($hooks.webhooks | ForEach-Object {
        $uri = [Uri]$_.url
        $safeUrl = '{0}://{1}{2}' -f $uri.Scheme, $uri.Authority, $uri.AbsolutePath
        $accountIds = @($_.accountIds | Where-Object { $null -ne $_ })
        $profileIds = @($_.profileIds | Where-Object { $null -ne $_ })
        [ordered]@{
            id = $_._id; name = $_.name; url = $safeUrl; active = $_.isActive
            events = @($_.events); accountIds = $accountIds; profileIds = $profileIds
            unrestricted = ($accountIds.Count -eq 0 -and $profileIds.Count -eq 0)
        }
    })
    $report = [ordered]@{ checkedAt = [DateTime]::UtcNow.ToString('o'); accounts = $safeAccounts; webhooks = $safeHooks }
    New-Item -ItemType Directory -Path (Split-Path $reportPath -Parent) -Force | Out-Null
    $report | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $reportPath -Encoding UTF8
    $safeHooks | ForEach-Object {
        $state = if ($_.unrestricted) { 'SIN FILTRO' } else { 'CON FILTRO' }
        Write-Host "$state | $($_.name) | $($_.url) | activo=$($_.active)"
    }
    Write-Host "Reporte guardado: $reportPath"
} catch {
    $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'no disponible' }
    Write-Error "No se pudo completar la operacion (HTTP $status). Comprueba clave, permisos y conexion. Si usaste -ApplySandboxFilter, consulta primero sin ese switch para verificar el estado antes de reintentar."
} finally {
    if ($keyPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer) }
    $apiKey = $null
    if ($headers) { $headers.Clear() }
    $secureKey.Dispose()
}
