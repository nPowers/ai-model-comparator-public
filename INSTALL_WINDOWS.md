# AI Model Comparator - Windows 11 Pro Installation Guide

This guide provides step-by-step instructions for installing and running the AI Model Comparator on Windows 11 Pro.

## Prerequisites

Before starting, ensure you have:
- Windows 11 Pro with administrator privileges
- Internet connection
- At least 2GB of free disk space
- API keys for AI providers (OpenAI, Anthropic, etc.) - optional for initial setup

## Step 1: Install System Dependencies

### Install Node.js 22.x

1. Download Node.js installer:
   - Visit: https://nodejs.org/
   - Download the **LTS version 22.x** (Windows Installer .msi)
   - Choose 64-bit for most systems

2. Run the installer:
   - Double-click the downloaded `.msi` file
   - Click "Next" through the wizard
   - Accept the license agreement
   - Keep default installation path: `C:\Program Files\nodejs\`
   - **Important**: Check "Automatically install the necessary tools" option
   - Click "Install"
   - Click "Finish"

3. Verify installation:
   - Open PowerShell or Command Prompt as Administrator
   - Run:
   ```powershell
   node --version  # Should show v22.x.x
   npm --version   # Should show 10.x.x or higher
   ```

### Install pnpm

Open PowerShell as Administrator and run:
```powershell
npm install -g pnpm
pnpm --version  # Should show 9.x.x or higher
```

### Install MySQL

1. Download MySQL Installer:
   - Visit: https://dev.mysql.com/downloads/installer/
   - Download "Windows (x86, 32-bit), MSI Installer" (larger file ~400MB)

2. Run MySQL Installer:
   - Double-click the downloaded `.msi` file
   - Choose "Custom" installation type
   - Select these products:
     - MySQL Server 8.0.x (latest)
     - MySQL Workbench 8.0.x (optional, for GUI management)
   - Click "Next" and "Execute" to install

3. Configure MySQL Server:
   - Choose "Standalone MySQL Server"
   - Type and Networking: Keep defaults (Port 3306)
   - Authentication Method: Use Strong Password Encryption
   - Set root password: **Remember this password!**
   - Windows Service: Keep "Configure MySQL Server as a Windows Service" checked
   - Service Name: `MySQL80`
   - Start at System Startup: Checked
   - Click "Execute" to apply configuration

4. Verify MySQL is running:
   ```powershell
   # Check service status
   Get-Service MySQL80
   
   # Should show "Running"
   ```

### Install Git for Windows

1. Download Git:
   - Visit: https://git-scm.com/download/win
   - Download the 64-bit installer

2. Run installer:
   - Accept defaults for most options
   - **Important selections**:
     - Default editor: Choose your preferred editor (VS Code recommended)
     - PATH environment: "Git from the command line and also from 3rd-party software"
     - Line ending conversions: "Checkout Windows-style, commit Unix-style line endings"
   - Complete installation

3. Verify:
   ```powershell
   git --version
   ```

## Step 2: Clone the Repository

Open PowerShell and run:

```powershell
# Navigate to your projects directory (create if needed)
cd C:\Users\YourUsername\Documents
mkdir Projects
cd Projects

# Clone from GitHub
git clone https://github.com/your-github-username/LLMCompare.git
cd LLMCompare

# Switch to DEV branch
git checkout DEV
```

## Step 3: Database Setup

### Create Database and User

1. Open PowerShell as Administrator

2. Log into MySQL:
   ```powershell
   mysql -u root -p
   ```
   Enter the root password you set during MySQL installation

3. Run these SQL commands:
   ```sql
   CREATE DATABASE ai_model_comparator CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'llmcompare'@'localhost' IDENTIFIED BY 'your_secure_password_here';
   GRANT ALL PRIVILEGES ON ai_model_comparator.* TO 'llmcompare'@'localhost';
   FLUSH PRIVILEGES;
   EXIT;
   ```

### Configure Database Connection

1. In the LLMCompare directory, copy the example environment file:
   ```powershell
   Copy-Item .env.example .env
   ```

2. Edit `.env` file with Notepad or your preferred editor:
   ```powershell
   notepad .env
   ```

3. Add the following configuration:
   ```env
   # Database Configuration
   DATABASE_URL=mysql://llmcompare:your_secure_password_here@localhost:3306/ai_model_comparator

   # JWT Secret (generate a random string)
   JWT_SECRET=your_random_jwt_secret_here_min_32_chars

   # OAuth Configuration (provided by your platform)
   VITE_APP_ID=your_app_id
   OAUTH_SERVER_URL=https://your-oauth-server.example.com
   VITE_OAUTH_PORTAL_URL=https://your-oauth-portal.example.com

   # Owner Information
   OWNER_OPEN_ID=your_open_id
   OWNER_NAME=Your Name

   # Manus Built-in APIs
   BUILT_IN_FORGE_API_URL=https://your-forge-api.example.com
   BUILT_IN_FORGE_API_KEY=your_forge_api_key
   VITE_FRONTEND_FORGE_API_KEY=your_frontend_forge_key
   VITE_FRONTEND_FORGE_API_URL=https://your-forge-api.example.com

   # Analytics (optional)
   VITE_ANALYTICS_ENDPOINT=https://your-analytics.example.com
   VITE_ANALYTICS_WEBSITE_ID=your_website_id

   # App Configuration
   VITE_APP_TITLE=AI Model Comparator
   VITE_APP_LOGO=/logo.png
   ```

4. Save and close the file

## Step 4: Install Dependencies

In PowerShell, navigate to the project directory and run:

```powershell
cd C:\Users\YourUsername\Documents\Projects\LLMCompare

# Install all project dependencies
pnpm install
```

This will install:
- React 19 and related frontend libraries
- Express 4 for the backend server
- tRPC 11 for type-safe API calls
- Drizzle ORM for database operations
- Tailwind CSS 4 for styling
- And all other required packages

**Note**: Installation may take 5-10 minutes depending on your internet speed.

## Step 5: Initialize Database Schema

```powershell
# Push database schema to MySQL
pnpm db:push
```

This command will:
- Create all required tables (users, queries, responses, API keys, etc.)
- Set up indexes and relationships
- Initialize the database structure

You should see output confirming table creation.

## Step 6: Start the Development Server

```powershell
# Start the dev server
pnpm dev
```

The application will start on `http://localhost:3000`

You should see output like:
```
[HH:MM:SS] Server running on http://localhost:3000/
[HH:MM:SS] [OAuth] Initialized with baseURL: https://your-oauth-server.example.com
```

**Keep this PowerShell window open** - closing it will stop the server.

## Step 7: Access the Application

Open your web browser (Chrome, Edge, or Firefox) and navigate to:
```
http://localhost:3000
```

You should see the AI Model Comparator homepage.

## Step 8: Initial Configuration

### 1. Login
- Click "Login" in the top right
- Authenticate with your platform account

### 2. Add API Keys (Settings Page)
- Navigate to Settings → Model API Keys
- Add your OpenAI API key: `sk-proj-...`
- Add your Anthropic API key: `sk-ant-api03-...`
- Add other provider keys as needed

### 3. Test the System
- Go to Compare page
- Select 2-3 models
- Enter a test prompt
- Click "Submit Query"
- Verify responses appear correctly

## Production Deployment (Windows Server)

### Option 1: Using PM2

1. Install PM2 globally:
   ```powershell
   npm install -g pm2
   npm install -g pm2-windows-startup
   ```

2. Configure PM2 to start on boot:
   ```powershell
   pm2-startup install
   ```

3. Build and start the application:
   ```powershell
   pnpm build
   pm2 start ecosystem.config.js
   pm2 save
   ```

### Option 2: Using Windows Service

1. Install node-windows:
   ```powershell
   npm install -g node-windows
   ```

2. Create a service installation script `install-service.js`:
   ```javascript
   const Service = require('node-windows').Service;

   const svc = new Service({
     name: 'AI Model Comparator',
     description: 'AI Model Comparison Platform',
     script: 'C:\\path\\to\\LLMCompare\\server\\_core\\index.js',
     env: {
       name: 'NODE_ENV',
       value: 'production'
     }
   });

   svc.on('install', function() {
     svc.start();
   });

   svc.install();
   ```

3. Run the installation script as Administrator:
   ```powershell
   node install-service.js
   ```

### Using IIS as Reverse Proxy

1. Install IIS:
   - Open "Turn Windows features on or off"
   - Enable "Internet Information Services"
   - Enable "Web Management Tools" → "IIS Management Console"

2. Install URL Rewrite and ARR modules:
   - Download from: https://www.iis.net/downloads/microsoft/url-rewrite
   - Download from: https://www.iis.net/downloads/microsoft/application-request-routing

3. Configure reverse proxy in IIS Manager:
   - Create new website
   - Set binding to port 80
   - Add URL Rewrite rule to proxy to `http://localhost:3000`

## Firewall Configuration

If you want to access the application from other computers on your network:

1. Open Windows Defender Firewall
2. Click "Advanced settings"
3. Click "Inbound Rules" → "New Rule"
4. Rule Type: Port
5. Protocol: TCP, Specific local ports: 3000
6. Action: Allow the connection
7. Profile: Check all (Domain, Private, Public)
8. Name: "AI Model Comparator"

## Troubleshooting

### Port 3000 Already in Use

```powershell
# Find process using port 3000
netstat -ano | findstr :3000

# Kill the process (replace <PID> with actual process ID)
taskkill /PID <PID> /F
```

### Database Connection Errors

```powershell
# Check MySQL service is running
Get-Service MySQL80

# If stopped, start it
Start-Service MySQL80

# Test connection
mysql -u llmcompare -p -h localhost ai_model_comparator
```

### Permission Errors

Run PowerShell as Administrator:
```powershell
# Right-click PowerShell icon
# Select "Run as Administrator"
```

### Node Module Issues

```powershell
# Clear cache and reinstall
Remove-Item -Recurse -Force node_modules
Remove-Item pnpm-lock.yaml
pnpm install
```

### MySQL Not Starting

1. Open Services (Win + R, type `services.msc`)
2. Find "MySQL80"
3. Right-click → Properties
4. Startup type: Automatic
5. Click "Start"

### Git Line Ending Issues

```powershell
# Configure git to handle line endings
git config --global core.autocrlf true
```

## Development Tools (Optional but Recommended)

### Visual Studio Code
- Download: https://code.microsoft.com/
- Extensions:
  - ESLint
  - Prettier
  - TypeScript and JavaScript Language Features
  - Tailwind CSS IntelliSense

### MySQL Workbench
- Included with MySQL Installer
- Provides GUI for database management
- Useful for viewing tables and running queries

### Windows Terminal
- Download from Microsoft Store
- Better terminal experience than default PowerShell
- Supports multiple tabs and customization

## Maintenance

### Update the Application

```powershell
cd C:\Users\YourUsername\Documents\Projects\LLMCompare
git pull origin DEV
pnpm install
pnpm db:push  # Apply any schema changes
pm2 restart all  # or restart the Windows service
```

### Backup Database

```powershell
# Using mysqldump
mysqldump -u llmcompare -p ai_model_comparator > backup_%date:~-4,4%%date:~-10,2%%date:~-7,2%.sql
```

### View Logs

```powershell
# PM2 logs
pm2 logs

# Windows Event Viewer (for Windows Service)
# Win + R, type: eventvwr.msc
# Navigate to Windows Logs → Application
```

## Performance Tips

1. **Disable Windows Search Indexing** for the project folder:
   - Right-click project folder → Properties
   - Uncheck "Allow files in this folder to have contents indexed"

2. **Add Antivirus Exclusion**:
   - Add `node_modules` folder to Windows Defender exclusions
   - Speeds up `pnpm install` significantly

3. **Use SSD** for better performance:
   - Install project on SSD drive if available

4. **Increase Node.js Memory** (for large projects):
   ```powershell
   $env:NODE_OPTIONS="--max-old-space-size=4096"
   ```

## Support

For issues or questions:
- GitHub Issues: https://github.com/your-github-username/LLMCompare/issues
- Documentation: See README.md in the repository
- Database Setup: See DATABASE_SETUP.md for detailed schema information

## Common Windows-Specific Issues

### PowerShell Execution Policy

If you get "cannot be loaded because running scripts is disabled":
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

### Path Too Long Errors

Enable long paths in Windows:
```powershell
# Run as Administrator
New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force
```

### ENOENT or File Not Found Errors

- Ensure you're in the correct directory
- Use `cd` to navigate to the project folder
- Check file paths use backslashes `\` or forward slashes `/` consistently
