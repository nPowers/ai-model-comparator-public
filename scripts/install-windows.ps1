# AI Model Comparator - Windows 11 Installation Script
# Run this script in PowerShell as Administrator

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "AI Model Comparator Installation Script" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check if running as Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "WARNING: Not running as Administrator. Some operations may fail." -ForegroundColor Yellow
    Write-Host "Consider running PowerShell as Administrator for best results." -ForegroundColor Yellow
    Write-Host ""
}

# Function to check if a command exists
function Test-CommandExists {
    param($command)
    $null = Get-Command $command -ErrorAction SilentlyContinue
    return $?
}

# Check prerequisites
Write-Host "Checking prerequisites..." -ForegroundColor Green

# Check Node.js
if (Test-CommandExists node) {
    $nodeVersion = node --version
    Write-Host "✓ Node.js found: $nodeVersion" -ForegroundColor Green
} else {
    Write-Host "✗ Node.js not found. Please install from https://nodejs.org/" -ForegroundColor Red
    exit 1
}

# Check Python
if (Test-CommandExists python) {
    $pythonVersion = python --version
    Write-Host "✓ Python found: $pythonVersion" -ForegroundColor Green
} else {
    Write-Host "✗ Python not found. Please install from https://www.python.org/" -ForegroundColor Red
    exit 1
}

# Check Git
if (Test-CommandExists git) {
    $gitVersion = git --version
    Write-Host "✓ Git found: $gitVersion" -ForegroundColor Green
} else {
    Write-Host "✗ Git not found. Please install from https://git-scm.com/" -ForegroundColor Red
    exit 1
}

Write-Host ""

# Install pnpm if not present
Write-Host "Installing pnpm package manager..." -ForegroundColor Green
if (-not (Test-CommandExists pnpm)) {
    npm install -g pnpm
    if ($LASTEXITCODE -ne 0) {
        Write-Host "✗ Failed to install pnpm" -ForegroundColor Red
        exit 1
    }
    Write-Host "✓ pnpm installed successfully" -ForegroundColor Green
} else {
    Write-Host "✓ pnpm already installed" -ForegroundColor Green
}

Write-Host ""

# Install project dependencies
Write-Host "Installing project dependencies..." -ForegroundColor Green
pnpm install
if ($LASTEXITCODE -ne 0) {
    Write-Host "✗ Failed to install dependencies" -ForegroundColor Red
    exit 1
}
Write-Host "✓ Dependencies installed successfully" -ForegroundColor Green

Write-Host ""

# Create .env file if it doesn't exist
if (-not (Test-Path ".env")) {
    Write-Host "Creating .env configuration file..." -ForegroundColor Green
    
    $envContent = @"
# Database Configuration
DATABASE_URL=mysql://ai_user:your_password@localhost:3306/ai_comparator

# JWT Secret (change this to a random string)
JWT_SECRET=change-this-to-a-random-secret-key-$(Get-Random)

# OAuth Configuration (Manus platform)
OAUTH_SERVER_URL=https://your-oauth-server.example.com
VITE_OAUTH_PORTAL_URL=https://your-oauth-portal.example.com

# AI Provider API Keys (add your own)
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GOOGLE_API_KEY=
XAI_API_KEY=

# System Configuration
OWNER_OPEN_ID=local-admin
OWNER_NAME=Local Admin
VITE_APP_TITLE=AI Model Comparator
VITE_APP_LOGO=/logo.svg

# Built-in Services (for local development)
BUILT_IN_FORGE_API_URL=https://your-oauth-server.example.com
BUILT_IN_FORGE_API_KEY=
VITE_FRONTEND_FORGE_API_KEY=
VITE_FRONTEND_FORGE_API_URL=https://your-oauth-server.example.com

# Analytics (optional)
VITE_ANALYTICS_ENDPOINT=
VITE_ANALYTICS_WEBSITE_ID=
"@

    $envContent | Out-File -FilePath ".env" -Encoding UTF8
    Write-Host "✓ .env file created" -ForegroundColor Green
    Write-Host ""
    Write-Host "IMPORTANT: Edit .env file and add your API keys!" -ForegroundColor Yellow
    Write-Host "Required keys: DATABASE_URL, OPENAI_API_KEY, ANTHROPIC_API_KEY, GOOGLE_API_KEY, XAI_API_KEY" -ForegroundColor Yellow
} else {
    Write-Host "✓ .env file already exists" -ForegroundColor Green
}

Write-Host ""

# Check if MySQL is running
Write-Host "Checking database connection..." -ForegroundColor Green
$mysqlService = Get-Service -Name "MySQL*" -ErrorAction SilentlyContinue
if ($mysqlService) {
    if ($mysqlService.Status -eq "Running") {
        Write-Host "✓ MySQL service is running" -ForegroundColor Green
    } else {
        Write-Host "! MySQL service found but not running. Starting..." -ForegroundColor Yellow
        Start-Service $mysqlService.Name
        Write-Host "✓ MySQL service started" -ForegroundColor Green
    }
} else {
    Write-Host "! MySQL service not found. Please ensure MySQL is installed and running." -ForegroundColor Yellow
    Write-Host "  You can install MySQL from: https://dev.mysql.com/downloads/mysql/" -ForegroundColor Yellow
}

Write-Host ""

# Prompt for database setup
Write-Host "Database Setup" -ForegroundColor Cyan
Write-Host "Do you want to set up the database now? (Y/N)" -ForegroundColor Yellow
$setupDb = Read-Host
if ($setupDb -eq "Y" -or $setupDb -eq "y") {
    Write-Host "Running database migrations..." -ForegroundColor Green
    pnpm db:push
    if ($LASTEXITCODE -eq 0) {
        Write-Host "✓ Database schema created successfully" -ForegroundColor Green
        
        Write-Host ""
        Write-Host "Seeding initial data..." -ForegroundColor Green
        if (Test-Path "scripts/seed-data.mjs") {
            node scripts/seed-data.mjs
            if ($LASTEXITCODE -eq 0) {
                Write-Host "✓ Initial data seeded successfully" -ForegroundColor Green
            } else {
                Write-Host "! Failed to seed data. You can run 'node scripts/seed-data.mjs' manually later." -ForegroundColor Yellow
            }
        } else {
            Write-Host "! Seed script not found. Skipping data seeding." -ForegroundColor Yellow
        }
    } else {
        Write-Host "✗ Database migration failed. Check your DATABASE_URL in .env" -ForegroundColor Red
        Write-Host "  Make sure MySQL is running and credentials are correct." -ForegroundColor Yellow
    }
} else {
    Write-Host "Skipping database setup. Run 'pnpm db:push' manually when ready." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Installation Complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Edit .env file and add your AI provider API keys" -ForegroundColor White
Write-Host "2. Ensure MySQL database is running" -ForegroundColor White
Write-Host "3. Run 'pnpm db:push' to create database schema (if not done)" -ForegroundColor White
Write-Host "4. Run 'pnpm dev' to start the development server" -ForegroundColor White
Write-Host "5. Open http://localhost:3000 in your browser" -ForegroundColor White
Write-Host ""
Write-Host "For detailed instructions, see docs/WINDOWS_INSTALL.md" -ForegroundColor Cyan
Write-Host ""
Write-Host "Happy coding! 🚀" -ForegroundColor Green
