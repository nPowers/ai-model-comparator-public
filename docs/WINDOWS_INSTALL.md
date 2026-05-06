# Windows 11 Installation Guide

This guide will help you set up the AI Model Comparator on Windows 11 Pro for local development and debugging.

## Prerequisites

Before starting, ensure you have:
- Windows 11 Pro
- Administrator access
- Internet connection
- At least 4GB free disk space

## Required Software

### 1. Node.js (v22.x)
Download and install from: https://nodejs.org/

```powershell
# Verify installation
node --version  # Should show v22.x.x
npm --version
```

### 2. Python (3.11+)
Download and install from: https://www.python.org/downloads/

**Important:** Check "Add Python to PATH" during installation

```powershell
# Verify installation
python --version  # Should show 3.11 or higher
pip --version
```

### 3. Git
Download and install from: https://git-scm.com/download/win

```powershell
# Verify installation
git --version
```

### 4. Visual Studio Code
Download and install from: https://code.visualstudio.com/

**Recommended Extensions:**
- ESLint
- Prettier
- TypeScript and JavaScript Language Features
- MySQL (for database management)

### 5. MySQL/TiDB Database

**Option A: MySQL (Recommended for local development)**
Download and install MySQL Community Server: https://dev.mysql.com/downloads/mysql/

**Option B: TiDB Cloud (Recommended for production)**
Sign up at: https://tidbcloud.com/

## Automated Installation

We provide PowerShell scripts to automate the setup process.

### Step 1: Clone the Repository

```powershell
# Open PowerShell as Administrator
cd C:\Projects  # Or your preferred directory
git clone https://github.com/YOUR_USERNAME/ai-model-comparator.git
cd ai-model-comparator
```

### Step 2: Run the Installation Script

```powershell
# Allow script execution (run once)
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser

# Run the installation script
.\scripts\install-windows.ps1
```

The script will:
1. Check for required software
2. Install pnpm (Node.js package manager)
3. Install project dependencies
4. Set up the database
5. Create environment configuration
6. Seed initial data

### Step 3: Configure Environment Variables

The script creates a `.env` file. Edit it with your API keys:

```env
# Database
DATABASE_URL=mysql://username:password@localhost:3306/ai_comparator

# JWT Secret (generate a random string)
JWT_SECRET=your-super-secret-jwt-key-change-this

# OAuth (your platform - optional for local dev)
OAUTH_SERVER_URL=https://your-oauth-server.example.com
VITE_OAUTH_PORTAL_URL=https://your-oauth-portal.example.com

# AI Provider API Keys (add your own)
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=...
XAI_API_KEY=...

# System Configuration
OWNER_OPEN_ID=your-open-id
OWNER_NAME=Your Name
```

### Step 4: Initialize the Database

```powershell
# Create database schema
pnpm db:push

# Seed initial data (AI models, presets)
node scripts/seed-data.mjs
```

### Step 5: Start the Development Server

```powershell
pnpm dev
```

The application will be available at: `http://localhost:3000`

## Manual Installation

If you prefer manual setup or the automated script fails:

### 1. Install pnpm

```powershell
npm install -g pnpm
```

### 2. Install Dependencies

```powershell
cd ai-model-comparator
pnpm install
```

### 3. Set Up Database

Create a MySQL database:

```sql
CREATE DATABASE ai_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ai_user'@'localhost' IDENTIFIED BY 'your_password';
GRANT ALL PRIVILEGES ON ai_comparator.* TO 'ai_user'@'localhost';
FLUSH PRIVILEGES;
```

### 4. Configure Environment

Copy `.env.example` to `.env` and fill in your values:

```powershell
copy .env.example .env
notepad .env
```

### 5. Run Database Migrations

```powershell
pnpm db:push
```

### 6. Seed Initial Data

```powershell
node scripts/seed-data.mjs
```

### 7. Start Development Server

```powershell
pnpm dev
```

## Debugging in VS Code

### 1. Install VS Code Extensions

- Debugger for Chrome
- Node.js Extension Pack

### 2. Create Launch Configuration

Create `.vscode/launch.json`:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "Debug Server",
      "skipFiles": ["<node_internals>/**"],
      "program": "${workspaceFolder}/server/_core/index.ts",
      "runtimeArgs": ["-r", "tsx/cjs"],
      "env": {
        "NODE_ENV": "development"
      },
      "console": "integratedTerminal"
    },
    {
      "type": "chrome",
      "request": "launch",
      "name": "Debug Client",
      "url": "http://localhost:3000",
      "webRoot": "${workspaceFolder}/client"
    }
  ],
  "compounds": [
    {
      "name": "Debug Full Stack",
      "configurations": ["Debug Server", "Debug Client"]
    }
  ]
}
```

### 3. Set Breakpoints

- Click in the gutter next to line numbers to set breakpoints
- Press F5 to start debugging
- Use the Debug Console to inspect variables

## Testing

### Run All Tests

```powershell
pnpm test
```

### Run Tests in Watch Mode

```powershell
pnpm test --watch
```

### Run Specific Test File

```powershell
pnpm test server/analysis.test.ts
```

## Building for Production

### 1. Build the Application

```powershell
pnpm build
```

### 2. Start Production Server

```powershell
pnpm start
```

## Common Issues and Solutions

### Issue: "pnpm: command not found"

**Solution:**
```powershell
npm install -g pnpm
# Restart PowerShell
```

### Issue: Database connection fails

**Solution:**
1. Verify MySQL is running: `Get-Service MySQL80`
2. Check DATABASE_URL in `.env`
3. Test connection: `mysql -u ai_user -p`

### Issue: Port 3000 already in use

**Solution:**
```powershell
# Find process using port 3000
netstat -ano | findstr :3000

# Kill the process (replace PID with actual process ID)
taskkill /PID <PID> /F
```

### Issue: TypeScript errors

**Solution:**
```powershell
# Clear cache and reinstall
Remove-Item -Recurse -Force node_modules
Remove-Item pnpm-lock.yaml
pnpm install
```

### Issue: Permission denied errors

**Solution:**
Run PowerShell as Administrator

## Database Management

### Using MySQL Workbench

1. Download from: https://dev.mysql.com/downloads/workbench/
2. Connect to `localhost:3306`
3. Browse tables, run queries, and manage data

### Using VS Code Extension

1. Install "MySQL" extension by Jun Han
2. Add connection in VS Code
3. Browse database directly in the editor

### Command Line Access

```powershell
# Connect to database
mysql -u ai_user -p ai_comparator

# Show tables
SHOW TABLES;

# Query users
SELECT * FROM users;

# Query AI models
SELECT * FROM ai_models;
```

## Project Structure

```
ai-model-comparator/
├── client/                 # React frontend
│   ├── src/
│   │   ├── pages/         # Page components
│   │   ├── components/    # Reusable components
│   │   └── lib/           # Utilities
│   └── public/            # Static assets
├── server/                # Express backend
│   ├── _core/            # Core server logic
│   ├── routers.ts        # tRPC API routes
│   ├── db.ts             # Database queries
│   └── *.test.ts         # Test files
├── drizzle/              # Database schema
│   └── schema.ts         # Table definitions
├── scripts/              # Automation scripts
│   ├── install-windows.ps1
│   └── seed-data.mjs
├── docs/                 # Documentation
└── package.json          # Dependencies
```

## Next Steps

1. **Add Your API Keys**: Edit `.env` with your AI provider API keys
2. **Configure System Prompts**: Visit `/admin/config` to set default prompts
3. **Test the Platform**: Go to `/compare` and run a test query
4. **Explore Features**: Check out templates, cost tracking, and diff view
5. **Read the API Docs**: See `docs/API.md` for API integration

## Getting Help

- **Documentation**: See `docs/README.md` and `docs/API.md`
- **Issues**: Check GitHub Issues for known problems
- **Community**: Join our Discord/Slack for support

## Security Notes

- Never commit `.env` files to version control
- Use strong passwords for database access
- Keep API keys secure and rotate them regularly
- Run security audits: `pnpm audit`

## Performance Tips

- Use SSD for faster database access
- Allocate at least 8GB RAM for smooth development
- Close unnecessary applications when debugging
- Use Windows Terminal for better PowerShell experience

## Updates and Maintenance

### Update Dependencies

```powershell
pnpm update
```

### Check for Security Vulnerabilities

```powershell
pnpm audit
pnpm audit fix
```

### Pull Latest Changes

```powershell
git pull origin main
pnpm install
pnpm db:push
```

---

**Happy Coding!** 🚀

For more information, visit the [main documentation](README.md) or check the [API documentation](API.md).
