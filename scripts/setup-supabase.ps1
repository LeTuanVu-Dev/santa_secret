<#
.SYNOPSIS
  Links this repo to your Supabase project, applies the database migration, deploys the
  reveal-match Edge Function, and (optionally) configures GitHub Pages build variables.

.EXAMPLE
  npx supabase login                      # once, opens the browser
  .\scripts\setup-supabase.ps1 -ProjectRef abcdefghijklmnopqrst `
      -PublishableKey sb_publishable_xxx  # key from Dashboard -> Project Settings -> API Keys

  Nothing secret is written to disk or to the repository. The service-role key is never
  needed here: Edge Functions receive it automatically from Supabase.
#>
param(
  [Parameter(Mandatory = $true)][string]$ProjectRef,
  [string]$PublishableKey,
  [string]$Repo = 'LeTuanVu-Dev/santa_secret',
  [switch]$SkipGitHub,
  [switch]$PushAuthConfig
)

$ErrorActionPreference = 'Stop'
function Invoke-Step($title, [scriptblock]$block) {
  Write-Host "`n==> $title" -ForegroundColor Yellow
  & $block
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "Step failed: $title" }
}

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Invoke-Step 'Linking Supabase project' { npx supabase link --project-ref $ProjectRef }
Invoke-Step 'Applying database migrations' { npx supabase db push }

$salt = -join ((1..48) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
Invoke-Step 'Setting Edge Function secrets' {
  npx supabase secrets set "REVEAL_IP_SALT=$salt" "ALLOWED_ORIGINS=https://letuanvu-dev.github.io,http://localhost:5173,http://127.0.0.1:5173"
}
Invoke-Step 'Deploying reveal-match Edge Function' { npx supabase functions deploy reveal-match --no-verify-jwt }

if ($PushAuthConfig) {
  # Applies supabase/config.toml auth settings (disables public sign-ups, sets site URL).
  Invoke-Step 'Pushing auth configuration' { npx supabase config push }
}

$url = "https://$ProjectRef.supabase.co"
if (-not $SkipGitHub -and $PublishableKey) {
  Invoke-Step 'Setting GitHub Actions variables' {
    gh variable set VITE_SUPABASE_URL --repo $Repo --body $url
    gh variable set VITE_SUPABASE_PUBLISHABLE_KEY --repo $Repo --body $PublishableKey
  }
  Invoke-Step 'Re-running the Pages deployment' { gh workflow run deploy.yml --repo $Repo --ref main }
}

if ($PublishableKey) {
  "VITE_SUPABASE_URL=$url`nVITE_SUPABASE_PUBLISHABLE_KEY=$PublishableKey" | Out-File -Encoding utf8 -FilePath (Join-Path $root '.env.local')
  Write-Host "Wrote .env.local for local development (git-ignored)."
}

Write-Host "`nDone. Next: create your admin user and add it to public.admin_users (see supabase/bootstrap-admin.sql)." -ForegroundColor Green
